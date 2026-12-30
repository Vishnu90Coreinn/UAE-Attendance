namespace HrPayroll.Api.Data.Entities;

public static class WorkerDocumentTypes
{
    public const string Passport = "Passport";
    public const string Visa = "Visa";
    public const string EmiratesId = "EmiratesId";
    public const string LabourCard = "LabourCard";

    public static readonly string[] All = [Passport, Visa, EmiratesId, LabourCard];
}

/// <summary>A copy of one of a worker's identity documents. The file itself is in the receipts folder, so backups include it.</summary>
public class WorkerDocumentFile
{
    public int Id { get; set; }
    public int WorkerId { get; set; }
    public Worker? Worker { get; set; }
    public string Type { get; set; } = WorkerDocumentTypes.Passport;
    public string StoredName { get; set; } = "";
    public string FileName { get; set; } = "";
    public string ContentType { get; set; } = "";
    public int Size { get; set; }
    public DateTime UploadedUtc { get; set; }
    public string UploadedBy { get; set; } = "";
    /// <summary>When a newer copy took its place; null while it is the current one.</summary>
    public DateTime? ReplacedUtc { get; set; }
}
