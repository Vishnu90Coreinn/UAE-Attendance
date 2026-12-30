using System.Globalization;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services.Finance;

public sealed record BankStatementAccount(int Id, string Name, string? BankName, DateOnly OpeningDate, bool IsActive);
public sealed record BankStatementFile(int Id, int? Month, string FileName, int Size, DateTime UploadedUtc, string UploadedBy);
/// <summary>The bank accounts, and the chosen one's statements for a year. <c>Today</c> says which months have ended.</summary>
public sealed record BankStatementYear(List<BankStatementAccount> Accounts, int? AccountId, int Year, DateOnly Today,
    List<BankStatementFile> Current, List<BankStatementFile> Replaced);

public sealed class BankStatementService(AppDbContext db, IReceiptStore store, IAuditLogger audit, IHttpContextAccessor http, TimeProvider time)
{
    public const int MaxBytes = 10 * 1024 * 1024;

    public async Task<BankStatementYear> GetAsync(int? accountId, int? year, CancellationToken ct)
    {
        var today = FinanceRules.Today(time);
        var accounts = await db.FinAccounts.AsNoTracking().Where(a => a.Kind == FinAccountKinds.Bank)
            .OrderByDescending(a => a.IsActive).ThenBy(a => a.SortOrder).ThenBy(a => a.Name)
            .Select(a => new BankStatementAccount(a.Id, a.Name, a.BankName, a.OpeningDate, a.IsActive)).ToListAsync(ct);
        var account = accounts.FirstOrDefault(a => a.Id == accountId) ?? accounts.FirstOrDefault();
        var shown = year ?? today.Year;
        var rows = account is null ? [] : await db.FinBankStatements.AsNoTracking()
            .Where(s => s.AccountId == account.Id && s.Year == shown).OrderByDescending(s => s.Id).ToListAsync(ct);
        List<BankStatementFile> Of(bool current) => rows.Where(s => s.ReplacedUtc is null == current)
            .Select(s => new BankStatementFile(s.Id, s.Month, s.FileName, s.Size, DateTime.SpecifyKind(s.UploadedUtc, DateTimeKind.Utc), s.UploadedBy)).ToList();
        return new(accounts, account?.Id, shown, today, Of(true), Of(false));
    }

    /// <summary>Errors by field, or null when the statement was saved.</summary>
    public async Task<Dictionary<string, string>?> UploadAsync(int accountId, int year, int? month, IFormFile? file, CancellationToken ct)
    {
        var errors = new Dictionary<string, string>();
        var today = FinanceRules.Today(time);
        if (!await db.FinAccounts.AnyAsync(a => a.Id == accountId && a.Kind == FinAccountKinds.Bank, ct)) errors["accountId"] = "Choose a bank account.";
        if (year < 2000 || year > today.Year) errors["year"] = "Choose a year that has started.";
        if (month is < 1 or > 12) errors["month"] = "Choose a month.";
        else if (year == today.Year && month > today.Month) errors["month"] = "That month has not started.";

        byte[] content = [];
        if (file is null || file.Length == 0) errors["file"] = "Choose the PDF statement.";
        else if (file.Length > MaxBytes) errors["file"] = "The file must be at most 10 MB.";
        else
        {
            using var copy = new MemoryStream();
            await file.CopyToAsync(copy, ct);
            content = copy.ToArray();
            if (ReceiptFile.Detect(content) is not { Extension: ".pdf" }) errors["file"] = "Only PDF files are accepted.";
        }
        if (errors.Count > 0) return errors;

        var now = time.GetUtcNow().UtcDateTime;
        var name = ReceiptFile.CleanName(file!.FileName, ".pdf");
        var stored = await store.SaveAsync(content, ".pdf", ct);
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            // The old one is marked first: only one current statement may exist for a period.
            await db.FinBankStatements.Where(s => s.AccountId == accountId && s.Year == year && s.Month == month && s.ReplacedUtc == null)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.ReplacedUtc, now), ct);
            db.FinBankStatements.Add(new()
            {
                AccountId = accountId, Year = year, Month = month, StoredName = stored, FileName = name, Size = content.Length,
                UploadedUtc = now, UploadedBy = http.HttpContext?.User.Identity?.Name ?? "",
            });
            audit.Write("FinBankStatementUploaded", entityType: nameof(FinAccount), entityId: accountId.ToString(CultureInfo.InvariantCulture),
                details: new { year, month, fileName = name });
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
        }
        catch
        {
            store.Delete(stored);
            throw;
        }
        return null;
    }

    public async Task<(Stream Content, string FileName)?> OpenAsync(int id, CancellationToken ct)
    {
        var row = await db.FinBankStatements.AsNoTracking().SingleOrDefaultAsync(s => s.Id == id, ct);
        return row is null || store.Open(row.StoredName) is not { } content ? null : (content, row.FileName);
    }

    public async Task<bool> DeleteAsync(int id, CancellationToken ct)
    {
        var row = await db.FinBankStatements.SingleOrDefaultAsync(s => s.Id == id, ct);
        if (row is null) return false;
        db.FinBankStatements.Remove(row);
        audit.Write("FinBankStatementDeleted", entityType: nameof(FinAccount), entityId: row.AccountId.ToString(CultureInfo.InvariantCulture),
            details: new { year = row.Year, month = row.Month, fileName = row.FileName });
        await db.SaveChangesAsync(ct);
        store.Delete(row.StoredName);
        return true;
    }
}
