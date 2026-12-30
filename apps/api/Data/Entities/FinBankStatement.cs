namespace HrPayroll.Api.Data.Entities;

/// <summary>A bank's PDF statement for one account: a month of it, or a whole year. The file is in the receipts folder, so backups include it.</summary>
public sealed class FinBankStatement
{
    public int Id { get; set; }
    public int AccountId { get; set; }
    public FinAccount Account { get; set; } = null!;
    public int Year { get; set; }
    /// <summary>1 to 12; null for a yearly statement.</summary>
    public int? Month { get; set; }
    public string StoredName { get; set; } = "";
    public string FileName { get; set; } = "";
    public int Size { get; set; }
    public DateTime UploadedUtc { get; set; }
    public string UploadedBy { get; set; } = "";
    /// <summary>When a newer file took its place; null while it is the current one.</summary>
    public DateTime? ReplacedUtc { get; set; }
}
