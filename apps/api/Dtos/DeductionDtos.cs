namespace HrPayroll.Api.Dtos;

public sealed record DeductionTypeResponse(int Id, string Name, bool IsActive);

/// <summary>Create uses only <c>Name</c>; update uses both. Missing fields are answered with field messages.</summary>
public sealed class DeductionTypeRequest
{
    public string? Name { get; init; }
    public bool? IsActive { get; init; }
}

public sealed record DeductionEntry(int DeductionTypeId, decimal? Amount, string? Note);

public sealed record MonthDeductionWorker(int WorkerId, string WorkerCode, string FullName, bool IsActive,
    IReadOnlyList<DeductionEntry> Entries, string Category = "Worker", bool IsSelf = false, bool FromAdvances = false, bool Locked = false);

public sealed record MonthDeductionsResponse(string Month, bool IsFinalised, IReadOnlyList<DeductionTypeResponse> Types,
    IReadOnlyList<MonthDeductionWorker> Workers);

public sealed class MonthDeductionWorkerRequest
{
    public int WorkerId { get; init; }
    public List<DeductionEntry>? Entries { get; init; }
}

public sealed class MonthDeductionsSaveRequest
{
    public List<MonthDeductionWorkerRequest?>? Workers { get; init; }
}

/// <summary>One type, an amount for each person: each amount is added to what they already have of that type.</summary>
public sealed class DeductionAddRequest
{
    public int? DeductionTypeId { get; init; }
    public List<DeductionAddRow?>? Rows { get; init; }
}

public sealed class DeductionAddRow
{
    public int WorkerId { get; init; }
    public decimal? Amount { get; init; }
    public string? Note { get; init; }
}

/// <summary><paramref name="Applied"/> rows counted at once; <paramref name="Pending"/> rows wait for a manager.</summary>
public sealed record DeductionAddResult(int Applied, int Pending, MonthDeductionsResponse Month);

/// <summary>A deduction or advance waiting for approval, or decided. <paramref name="Mine"/>: the signed-in user asked for it.</summary>
public sealed record DeductionRequestResponse(
    int Id, string Kind, int WorkerId, string WorkerCode, string WorkerName, string TypeName, decimal Amount, string Note,
    string? Date, string? AccountName, string Status, string RequestedBy, DateTime RequestedUtc,
    string? DecidedBy, DateTime? DecidedUtc, string? DecisionNote, int? EntryId, bool Mine, bool CanDecide);

public sealed class DeductionRequestDecision
{
    public string? Reason { get; init; }
}
