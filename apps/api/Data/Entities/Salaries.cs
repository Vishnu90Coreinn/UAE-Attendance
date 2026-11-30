namespace HrPayroll.Api.Data.Entities;

/// <summary>The office employees' payroll summary as it stood when the month was finalised. Site workers have <see cref="PayrollPeriod"/>.</summary>
public sealed class StaffPayrollPeriod
{
    public int Id { get; set; }
    public int Year { get; set; }
    public int Month { get; set; }

    /// <summary>The whole summary, as JSON: later changes to attendance, salaries or rules do not move it.</summary>
    public string SummaryJson { get; set; } = "";
    public string FinalisedBy { get; set; } = "";
    public DateTime FinalisedUtc { get; set; }
}

/// <summary>One person's salary for one finalised month, paid. A person is paid in full, once; a wrong payment is voided, not edited.</summary>
public sealed class SalaryPayment
{
    public int Id { get; set; }
    public int Year { get; set; }
    public int Month { get; set; }
    public int WorkerId { get; set; }
    public Worker Worker { get; set; } = null!;

    /// <summary>"Worker" (site payroll) or "Employee" (office payroll), as the month was paid.</summary>
    public string Category { get; set; } = "";
    public decimal NetPaid { get; set; }

    /// <summary>Salary advances (given with a voucher) taken back from this pay; the books move them from "owed back" to salary cost.</summary>
    public decimal AdvanceRecovered { get; set; }

    /// <summary>"Bank", "Cash", or "None" when advances and deductions used up the whole salary.</summary>
    public string Method { get; set; } = "";

    /// <summary>The expense that paid it: shared by everyone paid by bank in one run, one each for cash. Null when nothing was left to pay.</summary>
    public int? FinEntryId { get; set; }
    public DateOnly PaidDate { get; set; }
    public string CreatedBy { get; set; } = "";
    public DateTime CreatedUtc { get; set; }
    public string? VoidedBy { get; set; }
    public DateTime? VoidedUtc { get; set; }
    public string? VoidReason { get; set; }
}
