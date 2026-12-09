namespace HrPayroll.Api.Dtos;

/// <summary>Advances given on one day, to one person or to many. All are saved or none is.</summary>
public sealed class SalaryAdvanceRequest
{
    public string? Date { get; set; }
    public string? Note { get; set; }
    public List<SalaryAdvanceLine>? Rows { get; set; }
}

public sealed class SalaryAdvanceLine
{
    public int? WorkerId { get; set; }
    public decimal? Amount { get; set; }
    public int? AccountId { get; set; }
}

public sealed class SalaryAdvanceVoidRequest
{
    public string? Reason { get; set; }
}

public sealed record SalaryAdvanceCreated(int EntryId, string EntryNo, int WorkerId = 0);

/// <summary>Entries given now; <paramref name="Pending"/> counts the lines sent to a manager for approval instead.</summary>
public sealed record SalaryAdvanceBatch(IReadOnlyList<SalaryAdvanceCreated> Entries, int Pending = 0);

public sealed record SalaryAdvanceResponse(
    int EntryId, string EntryNo, int WorkerId, string WorkerCode, string WorkerName, string Date, decimal Amount, string AccountName, string? Purpose,
    string Status, string? VoidReason, string? VoucherCode, int? VoucherId, IReadOnlyList<FinAttachmentResponse> Attachments, bool IsSelf);

public sealed record SalaryAdvanceWorker(int WorkerId, string WorkerCode, string FullName, string Category, decimal MonthlySalary, bool IsSelf);

public sealed record SalaryAdvanceMonthResponse(string Month, bool IsFinalised, IReadOnlyList<SalaryAdvanceResponse> Advances, IReadOnlyList<SalaryAdvanceWorker> Workers);
