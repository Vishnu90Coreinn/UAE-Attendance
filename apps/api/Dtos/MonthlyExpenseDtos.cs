namespace HrPayroll.Api.Dtos;

public sealed record MonthlyExpenseItemData(string? Name, string? Reference, decimal Amount);

public sealed record MonthlyExpenseLineData(string? Name, string? Note, decimal Amount, List<MonthlyExpenseItemData>? Items);

public sealed record MonthlyExpenseRequest(List<MonthlyExpenseLineData>? Lines);

/// <summary>The month's net salaries from payroll, site and office together; a suggestion for the salary line.</summary>
public sealed record MonthlyExpenseSalary(decimal Amount, bool Finalised);

/// <param name="Saved">False while this is only a starting point copied from <paramref name="CopiedFrom"/> or the standard headings.</param>
/// <param name="PreviousTotal">The total of the last saved month before this one.</param>
public sealed record MonthlyExpenseResponse(
    string Month, string Label, bool Saved, string? CopiedFrom, string? UpdatedBy, DateTime? UpdatedUtc,
    List<MonthlyExpenseLineData> Lines, decimal Total, string? PreviousMonth, decimal? PreviousTotal, MonthlyExpenseSalary? Salary);
