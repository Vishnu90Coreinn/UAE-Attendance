namespace HrPayroll.Api.Data.Entities;

/// <summary>A deduction the company uses (for example "Advance / Loan"). Managers add, rename or retire them in Settings.</summary>
public sealed class DeductionType
{
    /// <summary>The seeded "Advance / Loan" type (it may be renamed). Salary advances fill it in.</summary>
    public const int AdvanceId = 1;

    public int Id { get; set; }
    public string Name { get; set; } = "";
    public bool IsActive { get; set; } = true;
}

/// <summary>What one worker has deducted for one month, per deduction type. Editable until the month is finalised.</summary>
public sealed class WorkerDeduction
{
    public int Id { get; set; }
    public int WorkerId { get; set; }
    public Worker Worker { get; set; } = null!;
    public int Year { get; set; }
    public int Month { get; set; }
    public int DeductionTypeId { get; set; }
    public DeductionType DeductionType { get; set; } = null!;
    public decimal Amount { get; set; }
    public string Note { get; set; } = "";
    public string UpdatedBy { get; set; } = "";
    public DateTime UpdatedUtc { get; set; }
}

/// <summary>A deduction frozen into a finalised month's snapshot, so the payslip and report never change later.</summary>
public sealed class PayrollDeductionLine
{
    public int Id { get; set; }
    public int PayrollDetailId { get; set; }
    public PayrollDetail Detail { get; set; } = null!;
    public string DeductionTypeName { get; set; } = "";
    public decimal Amount { get; set; }
    public string Note { get; set; } = "";
}

/// <summary>
/// A deduction or salary advance added by someone without the approve key. It counts for nothing until a manager approves
/// it: an approved deduction is added to the month's figure, an approved advance is then given (expense, voucher, deduction).
/// </summary>
public sealed class DeductionRequest
{
    public const string KindDeduction = "Deduction";
    public const string KindAdvance = "Advance";
    public const string Pending = "Pending";
    public const string Approved = "Approved";
    public const string Rejected = "Rejected";
    public const string Withdrawn = "Withdrawn";

    public int Id { get; set; }
    public string Kind { get; set; } = KindDeduction;
    public int WorkerId { get; set; }
    public Worker Worker { get; set; } = null!;
    public int Year { get; set; }
    public int Month { get; set; }
    /// <summary>The deduction type; for an advance, Advance / Loan.</summary>
    public int DeductionTypeId { get; set; }
    public DeductionType DeductionType { get; set; } = null!;
    public decimal Amount { get; set; }
    public string Note { get; set; } = "";
    /// <summary>An advance's date and the account it is paid from.</summary>
    public DateOnly? AdvanceDate { get; set; }
    public int? AccountId { get; set; }
    public string Status { get; set; } = Pending;
    public int RequestedByUserId { get; set; }
    public string RequestedBy { get; set; } = "";
    public DateTime RequestedUtc { get; set; }
    public string? DecidedBy { get; set; }
    public DateTime? DecidedUtc { get; set; }
    public string? DecisionNote { get; set; }
    /// <summary>The advance's expense once approved.</summary>
    public int? EntryId { get; set; }
}
