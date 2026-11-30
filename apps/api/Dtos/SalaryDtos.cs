namespace HrPayroll.Api.Dtos;

public sealed class SalaryPayRequest
{
    /// <summary>yyyy-MM, the finalised payroll month being paid.</summary>
    public string? Month { get; set; }

    /// <summary>"Worker" (site) or "Employee" (office).</summary>
    public string? Category { get; set; }
    public string? Date { get; set; }
    public int? BankAccountId { get; set; }
    public int? CashAccountId { get; set; }
    public List<SalaryPayLine>? Rows { get; set; }
}

public sealed class SalaryPayLine
{
    public int? WorkerId { get; set; }

    /// <summary>"Bank" or "Cash".</summary>
    public string? Method { get; set; }
}

public sealed record SalaryPaid(int PaymentId, string Method, string PaidDate, decimal Amount, int? EntryId, string? EntryNo, string? VoucherCode, int? VoucherId,
    IReadOnlyList<FinAttachmentResponse> Attachments);

public sealed record SalaryLine(int WorkerId, string WorkerCode, string Name, decimal NetPay, decimal AdvanceRecovered, string DefaultMethod, SalaryPaid? Paid);

public sealed record SalaryMonthResponse(string Month, string Category, bool IsFinalised, IReadOnlyList<SalaryLine> Lines);

public sealed record SalaryRunResult(int People, decimal Total, IReadOnlyList<int> EntryIds);
