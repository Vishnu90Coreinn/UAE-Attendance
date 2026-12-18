using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services.Finance;

/// <summary>What the agreement PDF prints: the year, its figures and where each partner stands.</summary>
public sealed record FinYearAgreement(int Year, DateOnly ClosingDate, DateOnly IssuedOn, string CompanyName, decimal? Revenue, decimal? Expenses, string State, DateTime? RequestedUtc, IReadOnlyList<FinYearApprovalPartner> Partners,
    string TradeLicense = "", IReadOnlyDictionary<int, string>? PartnerIds = null,
    string SignerName = "", string SignerTitle = "", byte[]? Seal = null, byte[]? Signature = null,
    IReadOnlyDictionary<int, byte[]>? PartnerSignatures = null);

/// <summary>
/// The partners approve a finished year before it can be closed. A Manager sends the year for approval; each partner approves it with
/// their own password (or a Manager records the approval from the signed paper). The request remembers a fingerprint of the books: if
/// anything dated in the year changes afterwards the approvals stop counting and the year has to be sent again.
/// </summary>
public sealed class FinanceYearApprovalService(
    AppDbContext db, FinanceLedgerService ledger, IAuditLogger audit, IHttpContextAccessor http, TimeProvider time, IReceiptStore store, IPasswordHasher<User> hasher)
{
    private const int MaxNote = 200;

    private static bool IsOver(int year, DateOnly today) => new DateOnly(year, 12, 31) < today;

    private async Task<FinYearApprovalRequest?> OpenRequestAsync(int year, CancellationToken ct) =>
        await db.FinYearApprovalRequests.Include(r => r.Approvals).Where(r => r.Year == year && r.Status == FinYearApprovalStatuses.Open)
            .OrderByDescending(r => r.Id).FirstOrDefaultAsync(ct);

    private async Task<bool> IsClosedAsync(int year, CancellationToken ct) =>
        (await ledger.YearsAsync(ct)).Any(y => y.Year == year && y.Status == "Closed");

    public async Task<FinResult<FinYearApprovalResponse>> GetAsync(int year, CancellationToken ct)
    {
        if (year < 2000 || year > 2100) return FinResult<FinYearApprovalResponse>.NotFound("That year has no books yet.");
        await ledger.SyncAsync(ct);
        return FinResult<FinYearApprovalResponse>.Ok(await BuildAsync(year, ct));
    }

    private async Task<FinYearApprovalResponse> BuildAsync(int year, CancellationToken ct)
    {
        var today = FinanceRules.Today(time);
        var partners = await db.FinPartners.AsNoTracking().Where(p => p.IsActive).OrderBy(p => p.SortOrder).ThenBy(p => p.Name).ToListAsync(ct);
        var closed = await IsClosedAsync(year, ct);
        var request = await OpenRequestAsync(year, ct);
        var changed = request is not null && (await ledger.YearFingerprintAsync(year, ct)).Fingerprint != request.Fingerprint;
        var uid = FinanceRules.UserId(http);

        var rows = partners.Select(p =>
        {
            var given = request is null || changed ? null : request.Approvals.SingleOrDefault(a => a.PartnerId == p.Id);
            return new FinYearApprovalPartner(p.Id, p.Name, p.UserId, p.UserId != null, given is null ? "Waiting" : "Approved", given?.Method, given?.ApprovedUtc,
                given?.RecordedBy, given?.Note, given?.Id, given?.StoredName != null);
        }).ToList();

        var state = partners.Count == 0 ? "NotRequired" : request is null ? "None" : changed ? "Changed" : rows.All(r => r.Status == "Approved") ? "Approved" : "Waiting";
        var mine = uid is { } id ? partners.SingleOrDefault(p => p.UserId == id) : null;
        var canApprove = state == "Waiting" && !closed && mine is not null && rows.Single(r => r.PartnerId == mine.Id).Status == "Waiting";
        string? message = state switch
        {
            "Changed" => $"The books for {year} changed after approval was requested, so the approvals no longer count. Send it again.",
            "None" when partners.Count > 0 && !IsOver(year, today) => $"{year} is not over yet. It can be sent for approval from 1 January {year + 1}.",
            _ => null,
        };
        return new FinYearApprovalResponse(year, state, partners.Count > 0, IsOver(year, today), closed, request?.RequestedUtc, request?.RequestedBy,
            request?.Revenue, request?.Expenses, request is null ? null : request.Revenue - request.Expenses, rows, canApprove, message);
    }

    /// <summary>Asks every active partner to approve the year. A request that is already open is replaced, so approvals start again.</summary>
    public async Task<FinResult<FinYearApprovalResponse>> RequestAsync(int year, CancellationToken ct)
    {
        await ledger.SyncAsync(ct);
        var today = FinanceRules.Today(time);
        if (!IsOver(year, today)) return FinResult<FinYearApprovalResponse>.Conflict($"{year} is not over yet. It can be sent for approval from 1 January {year + 1}.");
        var info = (await ledger.YearsAsync(ct)).SingleOrDefault(y => y.Year == year);
        if (info is null) return FinResult<FinYearApprovalResponse>.NotFound("That year has no books yet.");
        if (info.Status == "Closed") return FinResult<FinYearApprovalResponse>.Conflict($"{year} is already closed.");
        if (!await db.FinPartners.AnyAsync(p => p.IsActive, ct)) return FinResult<FinYearApprovalResponse>.Conflict("There are no active partners to approve the year.");

        var (revenue, expenses, fingerprint) = await ledger.YearFingerprintAsync(year, ct);
        await db.FinYearApprovalRequests.Where(r => r.Year == year && r.Status == FinYearApprovalStatuses.Open)
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, FinYearApprovalStatuses.Superseded), ct);
        db.FinYearApprovalRequests.Add(new FinYearApprovalRequest
        {
            Year = year, Revenue = revenue, Expenses = expenses, Fingerprint = fingerprint, RequestedBy = FinanceRules.Actor(http), RequestedUtc = DateTime.UtcNow,
        });
        audit.Write("FinYearApprovalRequested", entityType: nameof(FinYearApprovalRequest), entityId: year.ToString(), details: new { year, revenue, expenses });
        await db.SaveChangesAsync(ct);
        return FinResult<FinYearApprovalResponse>.Ok(await BuildAsync(year, ct));
    }

    private const int MaxSignatureBytes = 200_000;
    private static readonly byte[] PngHeader = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    /// <summary>The drawn signature must be a PNG of reasonable size, sent as base64 (with or without the data-URL prefix).</summary>
    private static bool TryReadSignature(string? text, out byte[] png, out string error)
    {
        png = [];
        error = "Sign in the box to approve.";
        if (string.IsNullOrWhiteSpace(text)) return false;
        var raw = text.Trim();
        var comma = raw.IndexOf(',');
        if (raw.StartsWith("data:", StringComparison.OrdinalIgnoreCase) && comma > 0) raw = raw[(comma + 1)..];
        try { png = Convert.FromBase64String(raw); }
        catch (FormatException) { error = "The signature could not be read. Sign again."; return false; }
        if (png.Length > MaxSignatureBytes) { error = "The signature is too large. Sign again, smaller."; return false; }
        if (png.Length < PngHeader.Length || !png.AsSpan(0, PngHeader.Length).SequenceEqual(PngHeader)) { error = "The signature could not be read. Sign again."; return false; }
        return true;
    }

    /// <summary>The signed-in partner approves the year, confirming with their own password and signing on screen.</summary>
    public async Task<FinResult<FinYearApprovalResponse>> ApproveAsync(int year, string? password, string? signature, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(password)) return FinResult<FinYearApprovalResponse>.Invalid("password", "Enter your password to approve.");
        if (!TryReadSignature(signature, out var drawn, out var signatureError)) return FinResult<FinYearApprovalResponse>.Invalid("signature", signatureError);
        var uid = FinanceRules.UserId(http);
        var user = uid is { } id ? await db.Users.SingleOrDefaultAsync(u => u.Id == id, ct) : null;
        if (user is null) return new FinResult<FinYearApprovalResponse>(403, Title: "Sign in to approve.");
        var partner = await db.FinPartners.SingleOrDefaultAsync(p => p.UserId == user.Id && p.IsActive, ct);
        if (partner is null) return new FinResult<FinYearApprovalResponse>(403, Title: "Only a partner can approve the year-end. Your login is not linked to a partner.");
        if (hasher.VerifyHashedPassword(user, user.PasswordHash, password) == PasswordVerificationResult.Failed)
            return FinResult<FinYearApprovalResponse>.Invalid("password", "That password is not right.");

        await ledger.SyncAsync(ct);
        if (await IsClosedAsync(year, ct)) return FinResult<FinYearApprovalResponse>.Conflict($"{year} is already closed.");
        var request = await OpenRequestAsync(year, ct);
        if (request is null) return FinResult<FinYearApprovalResponse>.Conflict($"{year} has not been sent for approval.");
        if ((await ledger.YearFingerprintAsync(year, ct)).Fingerprint != request.Fingerprint)
            return FinResult<FinYearApprovalResponse>.Conflict($"The books for {year} changed after approval was requested. Ask for it to be sent again, then review the figures.");
        if (request.Approvals.Any(a => a.PartnerId == partner.Id)) return FinResult<FinYearApprovalResponse>.Conflict($"You have already approved {year}.");

        request.Approvals.Add(new FinYearApproval
        {
            PartnerId = partner.Id, PartnerName = partner.Name, Method = FinYearApprovalMethods.App, ApprovedUtc = DateTime.UtcNow, RecordedBy = user.Username, Signature = drawn,
        });
        audit.Write("FinYearApproved", entityType: nameof(FinYearApprovalRequest), entityId: year.ToString(), details: new { year, partner = partner.Name, method = "App" });
        await db.SaveChangesAsync(ct);
        return FinResult<FinYearApprovalResponse>.Ok(await BuildAsync(year, ct));
    }

    /// <summary>A Manager records that a partner signed the agreement on paper, optionally keeping the scan.</summary>
    public async Task<FinResult<FinYearApprovalResponse>> RecordPaperAsync(int year, FinYearPaperForm form, CancellationToken ct)
    {
        var errors = new Dictionary<string, string[]>();
        var note = FinanceRules.Clean(form.Note);
        if (form.PartnerId is null) errors["partnerId"] = ["Choose the partner."];
        if (note is null && form.File is null) errors["note"] = ["Add a note, or attach the signed paper."];
        if (note is { Length: > MaxNote }) errors["note"] = [$"Use {MaxNote} characters or fewer."];
        if (errors.Count > 0) return FinResult<FinYearApprovalResponse>.Invalid(errors);

        await ledger.SyncAsync(ct);
        if (await IsClosedAsync(year, ct)) return FinResult<FinYearApprovalResponse>.Conflict($"{year} is already closed.");
        var partner = await db.FinPartners.SingleOrDefaultAsync(p => p.Id == form.PartnerId && p.IsActive, ct);
        if (partner is null) return FinResult<FinYearApprovalResponse>.NotFound("The partner was not found.");
        var request = await OpenRequestAsync(year, ct);
        if (request is null) return FinResult<FinYearApprovalResponse>.Conflict($"{year} has not been sent for approval.");
        if ((await ledger.YearFingerprintAsync(year, ct)).Fingerprint != request.Fingerprint)
            return FinResult<FinYearApprovalResponse>.Conflict($"The books for {year} changed after approval was requested. Send it again first.");
        if (request.Approvals.Any(a => a.PartnerId == partner.Id)) return FinResult<FinYearApprovalResponse>.Conflict($"{partner.Name} has already approved {year}.");

        var approval = new FinYearApproval
        {
            PartnerId = partner.Id, PartnerName = partner.Name, Method = FinYearApprovalMethods.Paper, ApprovedUtc = DateTime.UtcNow, RecordedBy = FinanceRules.Actor(http), Note = note,
        };
        string? stored = null;
        try
        {
            if (form.File is { } file)
            {
                if (file.Length == 0 || file.Length > ReceiptFile.MaxBytes) return FinResult<FinYearApprovalResponse>.Invalid("file", "The file must be larger than 0 and at most 5 MB.");
                await using var stream = file.OpenReadStream();
                var bytes = new byte[file.Length];
                await stream.ReadExactlyAsync(bytes, ct);
                if (ReceiptFile.Detect(bytes) is not { } kind) return FinResult<FinYearApprovalResponse>.Invalid("file", "Attach a PDF, JPEG or PNG file.");
                stored = await store.SaveAsync(bytes, kind.Extension, ct);
                approval.StoredName = stored;
                approval.FileName = ReceiptFile.CleanName(file.FileName, kind.Extension);
                approval.ContentType = kind.ContentType;
            }

            request.Approvals.Add(approval);
            audit.Write("FinYearApproved", entityType: nameof(FinYearApprovalRequest), entityId: year.ToString(), details: new { year, partner = partner.Name, method = "Paper" });
            await db.SaveChangesAsync(ct);
        }
        catch
        {
            if (stored is not null) store.Delete(stored);
            throw;
        }

        return FinResult<FinYearApprovalResponse>.Ok(await BuildAsync(year, ct));
    }

    public async Task<(FinYearApproval File, Stream Content)?> OpenFileAsync(int approvalId, CancellationToken ct)
    {
        var approval = await db.FinYearApprovals.AsNoTracking().SingleOrDefaultAsync(a => a.Id == approvalId && a.StoredName != null, ct);
        if (approval is null) return null;
        var stream = store.Open(approval.StoredName!);
        return stream is null ? null : (approval, stream);
    }

    /// <summary>What the agreement PDF prints for a year.</summary>
    public async Task<FinResult<FinYearAgreement>> AgreementAsync(int year, CancellationToken ct)
    {
        var state = await GetAsync(year, ct);
        if (state.Value is not { } s) return new FinResult<FinYearAgreement>(state.Status, Title: state.Title, Errors: state.Errors);
        if (!s.Required) return FinResult<FinYearAgreement>.Conflict("There are no active partners, so there is no agreement to print.");
        var company = await db.DocumentSettings.AsNoTracking().Where(d => d.Id == DocumentSettings.SingletonId).Select(d => new { d.CompanyName, d.TradeLicense, d.SignerName, d.SignerTitle, d.Seal, d.Signature }).SingleOrDefaultAsync(ct);
        var ids = await db.FinPartners.AsNoTracking().Where(p => p.IdNumber != null).ToDictionaryAsync(p => p.Id, p => p.IdNumber!, ct);
        var open = await OpenRequestAsync(year, ct);
        var drawn = s.State is "Waiting" or "Approved" && open is not null
            ? open.Approvals.Where(a => a.Signature is { Length: > 0 }).ToDictionary(a => a.PartnerId, a => a.Signature!)
            : [];
        return FinResult<FinYearAgreement>.Ok(new FinYearAgreement(year, new DateOnly(year, 12, 31), FinanceRules.Today(time), company?.CompanyName ?? "", s.Revenue, s.Expenses, s.State, s.RequestedUtc, s.Partners,
            company?.TradeLicense ?? "", ids, company?.SignerName ?? "", company?.SignerTitle ?? "", company?.Seal, company?.Signature, drawn));
    }
}
