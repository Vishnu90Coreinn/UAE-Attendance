using System.Data;
using System.Globalization;
using System.Text.Json;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services.Finance;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services;

/// <summary>
/// Paying a finalised payroll. Everyone paid by bank goes into Finance as one expense (the WPS transfer); each cash payment is its
/// own expense so it gets its own voucher. The advances already given for the month are marked recovered, and the books follow.
/// </summary>
public sealed class SalaryPaymentService(AppDbContext db, IAuditLogger audit, IHttpContextAccessor http, TimeProvider time, FinanceEntryService entries)
{
    public const string Bank = "Bank";
    public const string Cash = "Cash";
    public const string None = "None";

    private sealed record Net(int WorkerId, string Code, string Name, decimal Pay);

    private static string MonthName(DateOnly month) => month.ToString("MMMM yyyy", CultureInfo.InvariantCulture);

    private static bool IsCategory(string? category) => category is WorkerCategories.Worker or WorkerCategories.Employee;

    /// <summary>What each person is due for a finalised month, from the frozen payroll; null while the month is still a draft.</summary>
    private async Task<List<Net>?> NetsAsync(DateOnly month, string category, CancellationToken ct)
    {
        if (category == WorkerCategories.Worker)
        {
            var period = await db.PayrollPeriods.AsNoTracking().Include(p => p.Details).SingleOrDefaultAsync(p => p.Year == month.Year && p.Month == month.Month, ct);
            return period?.Details.OrderBy(d => d.WorkerCode, StringComparer.Ordinal).Select(d => new Net(d.WorkerId, d.WorkerCode, d.WorkerName, d.TotalPay - d.TotalDeductions)).ToList();
        }

        var json = await db.StaffPayrollPeriods.AsNoTracking().Where(p => p.Year == month.Year && p.Month == month.Month).Select(p => p.SummaryJson).SingleOrDefaultAsync(ct);
        return json is null ? null : JsonSerializer.Deserialize<StaffPayrollSummary>(json)!.Rows.Select(r => new Net(r.WorkerId, r.Code, r.Name, r.NetSalary)).ToList();
    }

    private async Task<Dictionary<int, decimal>> AdvancesAsync(DateOnly month, CancellationToken ct)
    {
        var next = month.AddMonths(1);
        return (await db.FinEntries.AsNoTracking()
                .Where(e => e.AdvanceWorkerId != null && e.Status == FinStatuses.Active && e.EntryDate >= month && e.EntryDate < next)
                .Select(e => new { Worker = e.AdvanceWorkerId!.Value, e.Amount }).ToListAsync(ct))
            .GroupBy(a => a.Worker).ToDictionary(g => g.Key, g => g.Sum(a => a.Amount));
    }

    private Task<List<SalaryPayment>> LiveAsync(DateOnly month, string category, CancellationToken ct) =>
        db.SalaryPayments.AsNoTracking().Where(p => p.Year == month.Year && p.Month == month.Month && p.Category == category && p.VoidedUtc == null).ToListAsync(ct);

    public async Task<FinResult<SalaryMonthResponse>> MonthAsync(DateOnly month, string? category, CancellationToken ct)
    {
        if (!IsCategory(category)) return FinResult<SalaryMonthResponse>.Invalid("category", "Choose Worker or Employee.");
        var nets = await NetsAsync(month, category!, ct);
        if (nets is null) return FinResult<SalaryMonthResponse>.Ok(new(DeductionService.Label(month), category!, false, []));

        var paid = (await LiveAsync(month, category!, ct)).ToDictionary(p => p.WorkerId);
        var entryIds = paid.Values.Where(p => p.FinEntryId != null).Select(p => p.FinEntryId!.Value).Distinct().ToList();
        var numbers = await db.FinEntries.AsNoTracking().Where(e => entryIds.Contains(e.Id)).ToDictionaryAsync(e => e.Id, e => e.EntryNo, ct);
        var vouchers = (await db.FinVouchers.AsNoTracking().Where(v => v.EntryId != null && entryIds.Contains(v.EntryId.Value) && v.VoidedUtc == null).ToListAsync(ct)).ToDictionary(v => v.EntryId!.Value);
        var files = (await db.FinAttachments.AsNoTracking().Where(a => entryIds.Contains(a.EntryId)).OrderBy(a => a.Id).ToListAsync(ct)).ToLookup(a => a.EntryId);
        var wps = (await db.Workers.AsNoTracking().Where(w => w.WpsRegistered).Select(w => w.Id).ToListAsync(ct)).ToHashSet();
        var advances = await AdvancesAsync(month, ct);

        var lines = nets.Select(n =>
        {
            SalaryPaid? done = null;
            if (paid.TryGetValue(n.WorkerId, out var p))
            {
                var entry = p.FinEntryId;
                var voucher = entry is { } id ? vouchers.GetValueOrDefault(id) : null;
                done = new SalaryPaid(p.Id, p.Method, FinanceRules.Format(p.PaidDate), p.NetPaid, entry, entry is { } e ? numbers.GetValueOrDefault(e) : null,
                    voucher is null ? null : FinanceVoucherService.Code(voucher.Type, voucher.Number), voucher?.Id,
                    entry is { } f ? files[f].Select(x => new FinAttachmentResponse(x.Id, x.FileName, x.ContentType, x.SizeBytes)).ToList() : []);
            }

            return new SalaryLine(n.WorkerId, n.Code, n.Name, n.Pay, advances.GetValueOrDefault(n.WorkerId), wps.Contains(n.WorkerId) ? Bank : Cash, done);
        }).ToList();
        return FinResult<SalaryMonthResponse>.Ok(new(DeductionService.Label(month), category!, true, lines));
    }

    /// <summary>Pays the chosen people in full, all of them or none.</summary>
    public async Task<FinResult<SalaryRunResult>> PayAsync(SalaryPayRequest request, CancellationToken ct)
    {
        var errors = new Dictionary<string, string[]>();
        if (!PayrollService.TryMonth(request.Month, out var month)) errors["month"] = ["Choose a month in YYYY-MM format."];
        if (!IsCategory(request.Category)) errors["category"] = ["Choose Worker or Employee."];
        if (!FinanceRules.TryParseDate(request.Date, out var date)) errors["date"] = ["Enter the date the salary was paid."];
        else if (date > FinanceRules.Today(time)) errors["date"] = ["The date cannot be in the future."];
        var lines = request.Rows ?? [];
        if (lines.Count == 0) errors["rows"] = ["Choose at least one person to pay."];
        else if (lines.Any(l => l.WorkerId is null || l.Method is not (Bank or Cash))) errors["rows"] = ["Choose Bank or Cash for everyone."];
        else if (lines.Select(l => l.WorkerId).Distinct().Count() != lines.Count) errors["rows"] = ["Each person may appear only once."];
        if (errors.Count > 0) return FinResult<SalaryRunResult>.Invalid(errors);

        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await PayrollPeriodLock.AcquireAsync(db, month, true, ct);
        var nets = await NetsAsync(month, request.Category!, ct);
        if (nets is null) return FinResult<SalaryRunResult>.Conflict($"{MonthName(month)} payroll is not finalised. Finalise it before paying.");

        var due = nets.ToDictionary(n => n.WorkerId);
        var already = (await LiveAsync(month, request.Category!, ct)).Select(p => p.WorkerId).ToHashSet();
        foreach (var l in lines)
        {
            if (!due.TryGetValue(l.WorkerId!.Value, out var n)) return FinResult<SalaryRunResult>.Invalid("rows", "Someone chosen is not on this payroll. Reload and try again.");
            if (already.Contains(n.WorkerId)) return FinResult<SalaryRunResult>.Conflict($"{n.Name} is already paid for {MonthName(month)}.");
        }

        var needsBank = lines.Any(l => l.Method == Bank && due[l.WorkerId!.Value].Pay > 0);
        var needsCash = lines.Any(l => l.Method == Cash && due[l.WorkerId!.Value].Pay > 0);
        if (needsBank && !await db.FinAccounts.AnyAsync(a => a.Id == request.BankAccountId && a.IsActive && a.Kind == FinAccountKinds.Bank, ct))
            return FinResult<SalaryRunResult>.Invalid("bankAccountId", "Choose the bank account the salaries went from.");
        if (needsCash && !await db.FinAccounts.AnyAsync(a => a.Id == request.CashAccountId && a.IsActive && a.Kind != FinAccountKinds.Bank, ct))
            return FinResult<SalaryRunResult>.Invalid("cashAccountId", "Choose the cash account the salaries were paid from.");

        var advances = await AdvancesAsync(month, ct);
        var label = $"Salary for {MonthName(month)}";
        var entryIds = new List<int>();
        FinResult<SalaryRunResult>? refused = null;

        async Task<int?> ExpenseAsync(string party, decimal amount, int accountId, string notes)
        {
            var saved = await entries.CreateSalaryAsync(new FinExpenseForm
            {
                EntryDate = request.Date, Party = party, Amount = amount, AccountId = accountId,
                CategoryId = FinanceRules.MonthlySalaryCategoryId, TaxTypeId = 0, Notes = notes,
            }, ct);
            if (saved.Status != 201)
            {
                // Anything refused undoes the whole run: the transaction is not committed.
                refused = saved.Errors is { } problems
                    ? FinResult<SalaryRunResult>.Invalid(problems.ToDictionary(p => p.Key == "entryDate" ? "date" : p.Key, p => p.Value))
                    : FinResult<SalaryRunResult>.Conflict(saved.Title ?? "The salary could not be saved.");
                return null;
            }

            entryIds.Add(saved.Value!.Id);
            return saved.Value.Id;
        }

        var bankPeople = lines.Where(l => l.Method == Bank && due[l.WorkerId!.Value].Pay > 0).ToList();
        int? bankEntry = null;
        if (bankPeople.Count > 0)
        {
            bankEntry = await ExpenseAsync("Salaries by bank (WPS)", bankPeople.Sum(l => due[l.WorkerId!.Value].Pay), request.BankAccountId!.Value,
                $"{label}: {bankPeople.Count} {(bankPeople.Count == 1 ? "person" : "people")}");
            if (bankEntry is null) return refused!;
        }

        var actor = FinanceRules.Actor(http);
        var sum = 0m;
        foreach (var l in lines)
        {
            var n = due[l.WorkerId!.Value];
            var method = n.Pay > 0 ? l.Method! : None;
            var entry = method == Bank ? bankEntry : null;
            if (method == Cash)
            {
                entry = await ExpenseAsync(n.Name, n.Pay, request.CashAccountId!.Value, label);
                if (entry is null) return refused!;
            }

            sum += Math.Max(n.Pay, 0m);
            db.SalaryPayments.Add(new SalaryPayment
            {
                Year = month.Year, Month = month.Month, WorkerId = n.WorkerId, Category = request.Category!, NetPaid = Math.Max(n.Pay, 0m),
                AdvanceRecovered = advances.GetValueOrDefault(n.WorkerId), Method = method, FinEntryId = entry, PaidDate = date,
                CreatedBy = actor, CreatedUtc = DateTime.UtcNow,
            });
        }

        audit.Write("SalariesPaid", entityType: nameof(SalaryPayment), entityId: DeductionService.Label(month),
            details: new { category = request.Category, people = lines.Count, total = sum, date = FinanceRules.Format(date) });
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return FinResult<SalaryRunResult>.Created(new(lines.Count, sum, entryIds));
    }

    /// <summary>Takes a payment back. A bank run is one transfer, so everyone paid by it becomes unpaid together.</summary>
    public async Task<FinResult<SalaryRunResult>> VoidAsync(int paymentId, string? reason, CancellationToken ct)
    {
        var text = FinanceRules.Clean(reason);
        if (text is null) return FinResult<SalaryRunResult>.Invalid("reason", "Enter the reason for voiding this payment.");
        if (text.Length > 300) return FinResult<SalaryRunResult>.Invalid("reason", "Use 300 characters or fewer.");
        var payment = await db.SalaryPayments.AsNoTracking().SingleOrDefaultAsync(p => p.Id == paymentId && p.VoidedUtc == null, ct);
        if (payment is null) return FinResult<SalaryRunResult>.NotFound("The payment was not found.");

        var month = new DateOnly(payment.Year, payment.Month, 1);
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await PayrollPeriodLock.AcquireAsync(db, month, true, ct);
        if (payment.FinEntryId is { } entryId)
        {
            var voided = await entries.VoidSalaryAsync(entryId, text, ct);
            if (voided.Status != 200) return FinResult<SalaryRunResult>.Conflict(voided.Title ?? "The payment could not be voided.");
        }

        var rows = await db.SalaryPayments.Where(p => p.VoidedUtc == null && (p.Id == paymentId || (payment.FinEntryId != null && p.FinEntryId == payment.FinEntryId))).ToListAsync(ct);
        foreach (var row in rows)
        {
            row.VoidedBy = FinanceRules.Actor(http);
            row.VoidedUtc = DateTime.UtcNow;
            row.VoidReason = text;
        }

        audit.Write("SalaryPaymentVoided", entityType: nameof(SalaryPayment), entityId: paymentId.ToString(CultureInfo.InvariantCulture),
            details: new { month = DeductionService.Label(month), people = rows.Count, total = rows.Sum(r => r.NetPaid), reason = text });
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return FinResult<SalaryRunResult>.Ok(new(rows.Count, rows.Sum(r => r.NetPaid), payment.FinEntryId is { } id ? [id] : []));
    }

    /// <summary>The WPS report or a signed voucher, added after paying.</summary>
    public async Task<FinResult<SalaryRunResult>> AddFilesAsync(int paymentId, IReadOnlyList<IFormFile> files, CancellationToken ct)
    {
        var payment = await db.SalaryPayments.AsNoTracking().SingleOrDefaultAsync(p => p.Id == paymentId && p.VoidedUtc == null, ct);
        if (payment?.FinEntryId is not { } entryId) return FinResult<SalaryRunResult>.NotFound("The payment was not found.");
        var added = await entries.AddFilesAsync(entryId, files, ct);
        if (added.Status != 200)
            return added.Errors is { } problems ? FinResult<SalaryRunResult>.Invalid(problems) : FinResult<SalaryRunResult>.Conflict(added.Title ?? "The file could not be attached.");
        return FinResult<SalaryRunResult>.Ok(new(1, payment.NetPaid, [entryId]));
    }
}
