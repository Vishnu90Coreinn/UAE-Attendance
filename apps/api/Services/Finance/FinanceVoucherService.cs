using System.Data;
using System.Globalization;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services.Finance;

public sealed record FinVoucherFilter(string? Type, string? From, string? To, int? EntryId, int? ChequeId, string? Search, string? Category = null);

/// <summary>
/// Receipt and payment vouchers. They are never typed in: <see cref="SyncAsync"/> issues one for every payment or cheque recorded
/// since vouchers started, and marks it void or bounced when the money behind it is undone. There is no approval step.
/// </summary>
public sealed class FinanceVoucherService(AppDbContext db, IAuditLogger audit, DocumentSettingsService documents)
{
    private const int ListCap = 500;
    private const int MaxPurpose = 300;
    private static readonly SemaphoreSlim Gate = new(1, 1);

    /// <summary>One piece of money that changed hands: an entry (with the cheque that paid it, when there is one) or a cheque on its own.</summary>
    private sealed record Money(string Type, FinEntry? Entry, FinCheque? Cheque, decimal Amount, DateTime RecordedUtc);

    public static string Code(string type, int number) => (type == FinVoucherTypes.Receipt ? "RV-" : "PV-") + number.ToString("0000", CultureInfo.InvariantCulture);

    private static string TypeFor(FinEntry entry) => entry.Kind is FinEntryKinds.Income or FinEntryKinds.Capital ? FinVoucherTypes.Receipt : FinVoucherTypes.Payment;

    private static string TypeFor(FinCheque cheque) => cheque.Direction == FinChequeDirections.Received ? FinVoucherTypes.Receipt : FinVoucherTypes.Payment;

    private static bool IsDead(FinCheque cheque) => cheque.Status is FinChequeStatuses.Bounced or FinChequeStatuses.Cancelled;

    private static string Fit(string text, int max) => text.Length <= max ? text : text[..max];

    private async Task<FinVoucherSettings> SettingsRowAsync(CancellationToken ct)
    {
        var settings = await db.FinVoucherSettings.SingleOrDefaultAsync(s => s.Id == 1, ct);
        if (settings is not null) return settings;
        settings = new FinVoucherSettings { Id = 1, StartsUtc = DateTime.UtcNow };
        db.FinVoucherSettings.Add(settings);
        await db.SaveChangesAsync(ct);
        return settings;
    }

    // ---- issuing -------------------------------------------------------------------------------------------------

    /// <summary>Makes the vouchers match the entries and cheques. Safe to run any time, from any request.</summary>
    public async Task SyncAsync(CancellationToken ct)
    {
        await Gate.WaitAsync(ct);
        try
        {
            db.ChangeTracker.Clear();
            // Serializable: the next number is read and used in one transaction, so a failure leaves no gap and two runs cannot share a number.
            await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
            var settings = await SettingsRowAsync(ct);
            var live = await db.FinVouchers.Where(v => v.VoidedUtc == null).OrderBy(v => v.Id).ToListAsync(ct);

            var since = settings.StartsUtc;
            var entries = await db.FinEntries.AsNoTracking().Include(e => e.Account).Include(e => e.Category).Include(e => e.Lines).ThenInclude(l => l.Category)
                .Where(e => e.Status == FinStatuses.Active && e.CreatedUtc >= since && e.ExternalSource == null)
                .AsSplitQuery().ToListAsync(ct);
            var cheques = await db.FinCheques.AsNoTracking().Include(c => c.Account).ToListAsync(ct);
            var byEntry = cheques.Where(c => c.EntryId != null).ToLookup(c => c.EntryId!.Value);

            var money = new List<Money>();
            foreach (var entry in entries)
            {
                var linked = byEntry[entry.Id].ToList();
                var cheque = linked.FirstOrDefault(c => !IsDead(c));
                if (cheque is null && linked.Count > 0) continue;   // its cheque bounced or was cancelled: no money moved
                money.Add(new Money(TypeFor(entry), entry, cheque, entry.Amount, entry.CreatedUtc));
            }

            var covered = money.Where(m => m.Cheque != null).Select(m => m.Cheque!.Id).ToHashSet();
            money.AddRange(cheques.Where(c => !IsDead(c) && c.CreatedUtc >= since && !covered.Contains(c.Id))
                .Select(c => new Money(TypeFor(c), null, c, c.Amount, c.CreatedUtc)));

            var unclaimed = live.ToList();
            var voids = new List<(FinVoucher Voucher, Money? Replacement, string? Reason)>();
            var kept = new List<(FinVoucher Voucher, Money Money)>();
            var fresh = new List<Money>();

            // Entries first: after a cheque is unlinked, the voucher stays with the entry that carried it.
            foreach (var m in money.OrderBy(m => m.Entry is null).ThenBy(m => m.RecordedUtc))
            {
                var candidates = unclaimed.Where(v => v.Type == m.Type
                    && ((m.Entry != null && v.EntryId == m.Entry.Id) || (m.Cheque != null && v.ChequeId == m.Cheque.Id))).ToList();
                var keeper = candidates.FirstOrDefault(v => StillTrue(v, m));
                foreach (var other in candidates)
                {
                    unclaimed.Remove(other);
                    if (other == keeper) continue;
                    voids.Add((other, m, keeper is null ? "The cheque or amount was changed." : $"Same payment as {Code(keeper.Type, keeper.Number)}."));
                }
                if (keeper is null) fresh.Add(m);
                else kept.Add((keeper, m));
            }

            var now = DateTime.UtcNow;
            foreach (var (voucher, _, reason) in voids) Void(voucher, FinVoucherVoidKinds.Voided, reason!, now);
            foreach (var voucher in unclaimed) await VoidForSourceAsync(voucher, cheques, now, ct);
            // Voids are saved first: until they are, they still occupy the one-live-voucher-per-payment indexes.
            await db.SaveChangesAsync(ct);

            var entryIds = money.Where(m => m.Entry?.InvoiceId != null).Select(m => m.Entry!.Id).ToList();
            var invoiceMethods = (await db.InvoicePayments.AsNoTracking().Where(p => p.FinEntryId != null && entryIds.Contains(p.FinEntryId.Value)).ToListAsync(ct))
                .ToDictionary(p => p.FinEntryId!.Value);

            foreach (var (voucher, m) in kept)
            {
                var chequeId = m.Cheque?.Id;
                if (voucher.ChequeId != chequeId)
                {
                    voucher.ChequeId = chequeId;
                    ApplyPayment(voucher, m, invoiceMethods);
                }
                else if (m.Cheque is { } c && voucher.BankName is null) voucher.BankName = BankFor(c);
                voucher.EntryId = m.Entry?.Id;
            }
            await db.SaveChangesAsync(ct);

            var issued = new List<FinVoucher>();
            foreach (var m in fresh.OrderBy(m => m.RecordedUtc))
            {
                var voucher = new FinVoucher
                {
                    Type = m.Type,
                    Number = m.Type == FinVoucherTypes.Receipt ? settings.NextReceiptNo++ : settings.NextPaymentNo++,
                    Date = m.Entry?.EntryDate ?? m.Cheque!.IssueDate,
                    Party = m.Entry?.Party ?? m.Cheque!.PartyName,
                    Amount = m.Amount,
                    Purpose = Fit(PurposeFor(m), MaxPurpose),
                    EntryId = m.Entry?.Id,
                    ChequeId = m.Cheque?.Id,
                    CreatedBy = m.Entry?.CreatedBy ?? m.Cheque!.CreatedBy,
                    CreatedUtc = now,
                };
                ApplyPayment(voucher, m, invoiceMethods);
                db.FinVouchers.Add(voucher);
                issued.Add(voucher);
            }
            await db.SaveChangesAsync(ct);

            foreach (var v in issued)
                audit.Write("FinVoucherIssued", entityType: nameof(FinVoucher), entityId: v.Id.ToString(), details: new { number = Code(v.Type, v.Number), v.Amount, v.Party });
            foreach (var v in voids.Select(x => x.Voucher).Concat(unclaimed))
                audit.Write("FinVoucherVoided", entityType: nameof(FinVoucher), entityId: v.Id.ToString(), details: new { number = Code(v.Type, v.Number), reason = v.VoidReason });
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
        }
        finally
        {
            Gate.Release();
        }
    }

    /// <summary>Whether what the voucher says about the money still holds. A change of amount or of cheque needs a new voucher.</summary>
    private static bool StillTrue(FinVoucher v, Money m)
    {
        if (v.Amount != m.Amount) return false;
        if (m.Cheque is not { } cheque || v.ChequeId != cheque.Id) return true;
        if (v.ChequeNo != cheque.Serial || v.ChequeDate != cheque.DueDate) return false;
        return m.Entry != null || v.EntryId != null || v.Party == cheque.PartyName;
    }

    private static void Void(FinVoucher voucher, string kind, string reason, DateTime now)
    {
        voucher.VoidKind = kind;
        voucher.VoidReason = Fit(reason, 400);
        voucher.VoidedUtc = now;
    }

    private async Task VoidForSourceAsync(FinVoucher voucher, List<FinCheque> cheques, DateTime now, CancellationToken ct)
    {
        var cheque = cheques.SingleOrDefault(c => c.Id == voucher.ChequeId);
        if (cheque is { Status: FinChequeStatuses.Bounced })
        {
            Void(voucher, FinVoucherVoidKinds.Bounced, $"Cheque {cheque.Serial} bounced: {cheque.StatusNote}", now);
            return;
        }
        var reason = cheque is { Status: FinChequeStatuses.Cancelled } ? $"Cheque {cheque.Serial} was cancelled: {cheque.StatusNote}" : null;
        reason ??= await db.FinEntries.AsNoTracking().Where(e => e.Id == voucher.EntryId).Select(e => e.VoidReason).SingleOrDefaultAsync(ct);
        Void(voucher, FinVoucherVoidKinds.Voided, reason ?? "The payment behind it was removed.", now);
    }

    private static string PurposeFor(Money m)
    {
        if (m.Entry is not { } entry) return m.Cheque!.Notes ?? $"Cheque {m.Cheque.Serial}";
        if (entry.Notes is { } notes) return notes;
        if (FinEntryKinds.IsCapital(entry.Kind)) return entry.Category.Name;
        var names = entry.Lines.Select(l => l.Category.Name).Distinct().ToList();
        return names.Count > 0 ? string.Join(", ", names) : entry.Category.Name;
    }

    private static string? BankFor(FinCheque cheque) =>
        cheque.Direction == FinChequeDirections.Received ? cheque.DrawerBank : cheque.Account.BankName ?? cheque.Account.Name;

    /// <summary>How the money moved: by the linked cheque, in cash, or through the bank.</summary>
    private static void ApplyPayment(FinVoucher voucher, Money m, Dictionary<int, InvoicePayment> invoiceMethods)
    {
        voucher.ChequeNo = null;
        voucher.ChequeDate = null;
        voucher.BankName = null;
        if (m.Cheque is { } cheque)
        {
            voucher.Method = FinVoucherMethods.Cheque;
            voucher.ChequeNo = cheque.Serial;
            voucher.ChequeDate = cheque.DueDate;
            voucher.BankName = BankFor(cheque);
            return;
        }
        var entry = m.Entry!;
        if (entry.Account.Kind != FinAccountKinds.Bank)
        {
            voucher.Method = FinVoucherMethods.Cash;
            return;
        }
        voucher.Method = FinVoucherMethods.BankTransfer;
        if (invoiceMethods.TryGetValue(entry.Id, out var payment) && FinVoucherMethods.All.Contains(payment.Method))
        {
            voucher.Method = payment.Method;
            if (payment.Method == FinVoucherMethods.Cheque && payment.Reference.Length > 0) voucher.ChequeNo = payment.Reference;
        }
        if (voucher.Type == FinVoucherTypes.Payment && voucher.Method != FinVoucherMethods.Cash) voucher.BankName = entry.Account.BankName ?? entry.Account.Name;
    }

    // ---- reading and the few things that may be filled in --------------------------------------------------------

    private static string? SalaryKind(int? categoryId) => categoryId switch
    {
        FinanceRules.MonthlySalaryCategoryId => "Salary",
        FinanceRules.SalaryAdvanceCategoryId => "Advance",
        _ => null,
    };

    private async Task<List<FinVoucherResponse>> ToResponsesAsync(List<FinVoucher> rows, CancellationToken ct)
    {
        var entryIds = rows.Where(v => v.EntryId != null).Select(v => v.EntryId!.Value).ToList();
        var entries = await db.FinEntries.AsNoTracking().Where(e => entryIds.Contains(e.Id)).ToDictionaryAsync(e => e.Id, e => new { e.EntryNo, e.CategoryId }, ct);
        return rows.Select(v => new FinVoucherResponse(
            v.Id, v.Type, v.Number, Code(v.Type, v.Number), FinanceRules.Format(v.Date), v.Party, v.Amount, AmountInWords.Aed(v.Amount), v.Purpose,
            v.Method, v.BankName, v.ChequeNo, v.ChequeDate is { } d ? FinanceRules.Format(d) : null,
            v.EntryId, v.EntryId is { } e ? entries.GetValueOrDefault(e)?.EntryNo : null, v.ChequeId, v.VoidKind, v.VoidReason, v.CreatedBy, v.CreatedUtc,
            v.EntryId is { } id ? SalaryKind(entries.GetValueOrDefault(id)?.CategoryId) : null)).ToList();
    }

    public async Task<FinVoucherList> ListAsync(FinVoucherFilter f, CancellationToken ct)
    {
        var query = db.FinVouchers.AsNoTracking().AsQueryable();
        if (FinanceRules.TryParseDate(f.From, out var from)) query = query.Where(v => v.Date >= from);
        if (FinanceRules.TryParseDate(f.To, out var to)) query = query.Where(v => v.Date <= to);
        if (f.EntryId is { } entry) query = query.Where(v => v.EntryId == entry);
        if (f.ChequeId is { } cheque) query = query.Where(v => v.ChequeId == cheque);
        if (FinanceRules.Clean(f.Search) is { } q)
        {
            // "PV-0151", "0151" and "151" all find voucher 151.
            var digits = q.StartsWith("PV-", StringComparison.OrdinalIgnoreCase) || q.StartsWith("RV-", StringComparison.OrdinalIgnoreCase) ? q[3..] : q;
            var number = int.TryParse(digits, NumberStyles.None, CultureInfo.InvariantCulture, out var n) ? n : -1;
            query = query.Where(v => v.Number == number || v.Party.Contains(q) || v.Purpose.Contains(q) || (v.ChequeNo != null && v.ChequeNo.Contains(q)));
        }
        // What the money was for is read from the entry, so vouchers issued earlier are sorted too. A cheque with no entry is "Other".
        if (f.Category is "Salary" or "Advance")
        {
            var wanted = f.Category == "Salary" ? FinanceRules.MonthlySalaryCategoryId : FinanceRules.SalaryAdvanceCategoryId;
            query = query.Where(v => db.FinEntries.Any(e => e.Id == v.EntryId && e.CategoryId == wanted));
        }
        else if (f.Category == "Other")
            query = query.Where(v => !db.FinEntries.Any(e => e.Id == v.EntryId
                && (e.CategoryId == FinanceRules.MonthlySalaryCategoryId || e.CategoryId == FinanceRules.SalaryAdvanceCategoryId)));
        var totals = await query.Where(v => v.VoidedUtc == null).GroupBy(v => v.Type)
            .Select(g => new { Type = g.Key, Total = g.Sum(v => v.Amount), Count = g.Count() }).ToListAsync(ct);
        var receipts = totals.SingleOrDefault(t => t.Type == FinVoucherTypes.Receipt);
        var payments = totals.SingleOrDefault(t => t.Type == FinVoucherTypes.Payment);
        if (f.Type is not null && FinVoucherTypes.All.Contains(f.Type)) query = query.Where(v => v.Type == f.Type);
        var count = await query.CountAsync(ct);
        var rows = await query.OrderByDescending(v => v.Id).Take(ListCap).ToListAsync(ct);
        return new(await ToResponsesAsync(rows, ct), count, count > rows.Count, receipts?.Total ?? 0m, receipts?.Count ?? 0, payments?.Total ?? 0m, payments?.Count ?? 0);
    }

    public async Task<FinResult<FinVoucherDocument>> GetAsync(int id, CancellationToken ct)
    {
        var voucher = await db.FinVouchers.AsNoTracking().SingleOrDefaultAsync(v => v.Id == id, ct);
        if (voucher is null) return FinResult<FinVoucherDocument>.NotFound("The voucher was not found.");
        var s = await documents.GetAsync(ct);
        var company = new InvoiceCompany(s.CompanyName, s.CompanySubtitle, s.CompanyNameAr, s.FinanceMobile.Length > 0 ? s.FinanceMobile : s.Mobile, s.Address1, s.Address2,
            s.FinanceEmail.Length > 0 ? s.FinanceEmail : s.Email, s.Trn, s.BankName, s.AccountName, s.AccountNumber, s.Iban, s.HasLogo, s.HasSeal, FinanceContacts: true);
        return FinResult<FinVoucherDocument>.Ok(new((await ToResponsesAsync([voucher], ct))[0], company));
    }

    /// <summary>
    /// Completes how the money moved and what it was for. The amount, party and number never change here, and a voucher tied to a cheque
    /// in the register keeps that cheque's number and date.
    /// </summary>
    public async Task<FinResult<FinVoucherDocument>> UpdateAsync(int id, FinVoucherRequest request, CancellationToken ct)
    {
        var voucher = await db.FinVouchers.SingleOrDefaultAsync(v => v.Id == id, ct);
        if (voucher is null) return FinResult<FinVoucherDocument>.NotFound("The voucher was not found.");
        if (voucher.VoidedUtc != null) return FinResult<FinVoucherDocument>.Conflict($"{Code(voucher.Type, voucher.Number)} is void and can no longer be changed.");

        var errors = new Dictionary<string, string[]>();
        var purpose = FinanceRules.Clean(request.Purpose);
        var bank = FinanceRules.Clean(request.BankName);
        var chequeNo = FinanceRules.Clean(request.ChequeNo);
        var method = voucher.ChequeId != null ? FinVoucherMethods.Cheque : request.Method;
        DateOnly? chequeDate = null;
        if (purpose is null) errors["purpose"] = ["Enter what the money was for."];
        else if (purpose.Length > MaxPurpose) errors["purpose"] = [$"Use {MaxPurpose} characters or fewer."];
        if (method is null || !FinVoucherMethods.All.Contains(method)) errors["method"] = ["Choose how it was paid."];
        if (bank?.Length > 80) errors["bankName"] = ["Use 80 characters or fewer."];
        if (chequeNo?.Length > 60) errors["chequeNo"] = ["Use 60 characters or fewer."];
        if (!string.IsNullOrWhiteSpace(request.ChequeDate))
        {
            if (FinanceRules.TryParseDate(request.ChequeDate, out var parsed)) chequeDate = parsed;
            else errors["chequeDate"] = ["Use the date form yyyy-MM-dd."];
        }
        if (errors.Count > 0) return FinResult<FinVoucherDocument>.Invalid(errors);

        var before = new { voucher.Purpose, voucher.Method, voucher.BankName, voucher.ChequeNo };
        voucher.Purpose = purpose!;
        voucher.Method = method!;
        voucher.BankName = bank;
        if (voucher.ChequeId == null)
        {
            voucher.ChequeNo = method == FinVoucherMethods.Cheque ? chequeNo : null;
            voucher.ChequeDate = method == FinVoucherMethods.Cheque ? chequeDate : null;
        }
        audit.Write("FinVoucherUpdated", entityType: nameof(FinVoucher), entityId: id.ToString(),
            details: new { number = Code(voucher.Type, voucher.Number), before, after = new { voucher.Purpose, voucher.Method, voucher.BankName, voucher.ChequeNo } });
        await db.SaveChangesAsync(ct);
        return await GetAsync(id, ct);
    }

    // ---- numbering -------------------------------------------------------------------------------------------------

    public async Task<FinVoucherSettingsResponse> SettingsAsync(CancellationToken ct)
    {
        var s = await SettingsRowAsync(ct);
        return new(s.NextReceiptNo, s.NextPaymentNo);
    }

    /// <summary>Sets where each run continues, so it can carry on from the paper books. A number already used cannot be given again.</summary>
    public async Task<FinResult<FinVoucherSettingsResponse>> SaveSettingsAsync(FinVoucherSettingsRequest request, CancellationToken ct)
    {
        await Gate.WaitAsync(ct);
        try
        {
            var settings = await SettingsRowAsync(ct);
            var errors = new Dictionary<string, string[]>();

            async Task CheckAsync(string field, string type, int? next)
            {
                var highest = await db.FinVouchers.Where(v => v.Type == type).MaxAsync(v => (int?)v.Number, ct) ?? 0;
                if (next is null or < 1 or > 99_999_999) errors[field] = ["Enter a number from 1 to 99999999."];
                else if (next <= highest) errors[field] = [$"{Code(type, highest)} is already used. Enter {highest + 1} or higher."];
            }

            await CheckAsync("nextReceiptNo", FinVoucherTypes.Receipt, request.NextReceiptNo);
            await CheckAsync("nextPaymentNo", FinVoucherTypes.Payment, request.NextPaymentNo);
            if (errors.Count > 0) return FinResult<FinVoucherSettingsResponse>.Invalid(errors);

            var before = new { settings.NextReceiptNo, settings.NextPaymentNo };
            settings.NextReceiptNo = request.NextReceiptNo!.Value;
            settings.NextPaymentNo = request.NextPaymentNo!.Value;
            audit.Write("FinVoucherNumberingChanged", entityType: nameof(FinVoucherSettings), entityId: "1", details: new { before, after = new { settings.NextReceiptNo, settings.NextPaymentNo } });
            await db.SaveChangesAsync(ct);
            return FinResult<FinVoucherSettingsResponse>.Ok(new(settings.NextReceiptNo, settings.NextPaymentNo));
        }
        finally
        {
            Gate.Release();
        }
    }
}
