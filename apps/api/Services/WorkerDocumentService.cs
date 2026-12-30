using System.Globalization;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Services.Finance;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services;

public sealed record WorkerDocumentFileInfo(int Id, string FileName, string ContentType, int Size, DateTime UploadedUtc, string UploadedBy);

public sealed record WorkerDocumentInfo(string Type, string? Number, DateOnly? IssueDate, DateOnly? ExpiryDate,
    List<WorkerDocumentFileInfo> Files, List<WorkerDocumentFileInfo> Previous);

/// <summary>Null documents and no errors means there is no such worker.</summary>
public sealed record WorkerDocumentsResult(List<WorkerDocumentInfo>? Documents, Dictionary<string, string>? Errors = null);

/// <summary>A worker's passport, visa, Emirates ID and labour card: numbers, dates and copies, updated together.</summary>
public sealed class WorkerDocumentService(AppDbContext db, IReceiptStore store, IAuditLogger audit, IHttpContextAccessor http, TimeProvider time)
{
    public const int MaxFiles = 4;

    public async Task<WorkerDocumentsResult> GetAsync(int workerId, CancellationToken ct)
    {
        var worker = await db.Workers.AsNoTracking().SingleOrDefaultAsync(w => w.Id == workerId, ct);
        if (worker is null) return new(null);
        var files = await db.WorkerDocumentFiles.AsNoTracking().Where(f => f.WorkerId == workerId).OrderBy(f => f.Id).ToListAsync(ct);
        return new(WorkerDocumentTypes.All.Select(type =>
        {
            var (number, issue, expiry) = Details(worker, type);
            List<WorkerDocumentFileInfo> Of(bool current) => files.Where(f => f.Type == type && f.ReplacedUtc is null == current)
                .Select(f => new WorkerDocumentFileInfo(f.Id, f.FileName, f.ContentType, f.Size, DateTime.SpecifyKind(f.UploadedUtc, DateTimeKind.Utc), f.UploadedBy)).ToList();
            return new WorkerDocumentInfo(type, number, issue, expiry, Of(true), Of(false));
        }).ToList());
    }

    /// <summary>Sets the number and dates, and when files are given makes them the current copy, keeping the old one.</summary>
    public async Task<WorkerDocumentsResult> SaveAsync(int workerId, string type, string? number, string? issueDate, string? expiryDate,
        IReadOnlyList<IFormFile> files, CancellationToken ct)
    {
        var worker = await db.Workers.SingleOrDefaultAsync(w => w.Id == workerId, ct);
        if (worker is null || !WorkerDocumentTypes.All.Contains(type)) return new(null);

        var errors = new Dictionary<string, string>();
        number = string.IsNullOrWhiteSpace(number) ? null : number.Trim();
        var most = type == WorkerDocumentTypes.Passport ? 20 : 25;
        if (number?.Length > most) errors["number"] = $"The number can be at most {most} characters.";
        var issue = Date(issueDate, "issueDate", errors);
        var expiry = Date(expiryDate, "expiryDate", errors);
        if (expiry <= issue) errors["expiryDate"] = "The expiry date must be after the issue date.";

        if (files.Count > MaxFiles) errors["files"] = $"Add at most {MaxFiles} files.";
        var accepted = new List<(byte[] Content, string Type, string Extension, string Name)>();
        foreach (var file in files.Take(MaxFiles))
        {
            if (file.Length == 0 || file.Length > ReceiptFile.MaxBytes) { errors["files"] = $"{file.FileName}: each file must be larger than 0 and at most 5 MB."; break; }
            using var copy = new MemoryStream();
            await file.CopyToAsync(copy, ct);
            var content = copy.ToArray();
            if (ReceiptFile.Detect(content) is not var (contentType, extension)) { errors["files"] = $"{file.FileName}: only PDF, JPG and PNG files are accepted."; break; }
            accepted.Add((content, contentType, extension, ReceiptFile.CleanName(file.FileName, extension)));
        }
        if (errors.Count > 0) return new(null, errors);

        var before = Details(worker, type);
        Apply(worker, type, number, issue, expiry);
        var now = time.GetUtcNow().UtcDateTime;
        var written = new List<string>();
        try
        {
            if (accepted.Count > 0)
            {
                foreach (var old in await db.WorkerDocumentFiles.Where(f => f.WorkerId == workerId && f.Type == type && f.ReplacedUtc == null).ToListAsync(ct))
                    old.ReplacedUtc = now;
                foreach (var file in accepted)
                {
                    var stored = await store.SaveAsync(file.Content, file.Extension, ct);
                    written.Add(stored);
                    db.WorkerDocumentFiles.Add(new()
                    {
                        WorkerId = workerId, Type = type, StoredName = stored, FileName = file.Name, ContentType = file.Type,
                        Size = file.Content.Length, UploadedUtc = now, UploadedBy = http.HttpContext?.User.Identity?.Name ?? "",
                    });
                }
            }
            var after = Details(worker, type);
            audit.Write("WorkerDocumentSaved", entityType: nameof(Worker), entityId: workerId.ToString(CultureInfo.InvariantCulture),
                details: new { document = type, before = Text(before), after = Text(after), filesAdded = accepted.Count });
            await db.SaveChangesAsync(ct);
        }
        catch
        {
            written.ForEach(store.Delete);
            throw;
        }
        return await GetAsync(workerId, ct);
    }

    public async Task<(Stream Content, string ContentType, string FileName)?> OpenAsync(int workerId, int fileId, CancellationToken ct)
    {
        var file = await db.WorkerDocumentFiles.AsNoTracking().SingleOrDefaultAsync(f => f.Id == fileId && f.WorkerId == workerId, ct);
        return file is null || store.Open(file.StoredName) is not { } content ? null : (content, file.ContentType, file.FileName);
    }

    /// <summary>For a copy uploaded by mistake: removed for good, not kept as an old copy.</summary>
    public async Task<bool> DeleteFileAsync(int workerId, int fileId, CancellationToken ct)
    {
        var file = await db.WorkerDocumentFiles.SingleOrDefaultAsync(f => f.Id == fileId && f.WorkerId == workerId, ct);
        if (file is null) return false;
        db.WorkerDocumentFiles.Remove(file);
        audit.Write("WorkerDocumentFileDeleted", entityType: nameof(Worker), entityId: workerId.ToString(CultureInfo.InvariantCulture),
            details: new { document = file.Type, fileName = file.FileName });
        await db.SaveChangesAsync(ct);
        store.Delete(file.StoredName);
        return true;
    }

    private static object Text((string? Number, DateOnly? Issue, DateOnly? Expiry) d) =>
        new { number = d.Number, issueDate = d.Issue?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), expiryDate = d.Expiry?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) };

    /// <summary>A date typed wrongly (year 0027) would silently never remind anyone.</summary>
    private static DateOnly? Date(string? value, string key, Dictionary<string, string> errors)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        if (!DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date) || date.Year is < 1950 or > 2100)
        {
            errors[key] = "Check the date.";
            return null;
        }
        return date;
    }

    private static (string? Number, DateOnly? Issue, DateOnly? Expiry) Details(Worker w, string type) => type switch
    {
        WorkerDocumentTypes.Passport => (w.PassportNumber, null, w.PassportExpiry),
        WorkerDocumentTypes.Visa => (null, w.VisaIssue, w.VisaExpiry),
        WorkerDocumentTypes.EmiratesId => (w.EmiratesId, w.EmiratesIdIssue, w.EmiratesIdExpiry),
        _ => (w.LabourCardNumber, null, w.LabourCardExpiry),
    };

    private static void Apply(Worker w, string type, string? number, DateOnly? issue, DateOnly? expiry)
    {
        switch (type)
        {
            case WorkerDocumentTypes.Passport: (w.PassportNumber, w.PassportExpiry) = (number, expiry); break;
            case WorkerDocumentTypes.Visa: (w.VisaIssue, w.VisaExpiry) = (issue, expiry); break;
            case WorkerDocumentTypes.EmiratesId: (w.EmiratesId, w.EmiratesIdIssue, w.EmiratesIdExpiry) = (number, issue, expiry); break;
            default: (w.LabourCardNumber, w.LabourCardExpiry) = (number, expiry); break;
        }
    }
}
