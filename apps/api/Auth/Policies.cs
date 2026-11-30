namespace HrPayroll.Api.Auth;

/// <summary>Authorization policy names. The policies themselves are registered in Program.cs.</summary>
public static class Policies
{
    public const string AnyUser = "AnyUser";
    public const string AdminOnly = "AdminOnly";

    /// <summary>Manager or Administrator: management actions (workers, leave decisions, payroll, settings, users).</summary>
    public const string ManagerOrAdmin = "ManagerOrAdmin";

    /// <summary>Administrator, Manager or HR: read access to pay, payroll, deductions and the other management screens.</summary>
    public const string ManagerAdminOrHr = "ManagerAdminOrHr";

    /// <summary>Supervisor, Manager or Administrator: entering attendance and raising leave.</summary>
    public const string SupervisorOrAbove = "SupervisorOrAbove";

    /// <summary>Any signed-in user except HR: Site Progress is not part of an HR account's access.</summary>
    public const string SiteProgressAccess = "SiteProgressAccess";

    /// <summary>Manager, Administrator or HR (the accountant) edit expense and income tracking; the read-only Partner (Viewer) reads. Supervisor and Employee have no access.</summary>
    public const string Finance = "Finance";

    /// <summary>Manager or Administrator, or office staff a Manager has allowed to submit expenses for approval. Checked against the database on every request.</summary>
    public const string FinanceSubmit = "FinanceSubmit";

    /// <summary>HR or Administrator: preparing certificate details for approval.</summary>
    public const string HrOrAdmin = "HrOrAdmin";
}
