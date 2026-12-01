namespace HrPayroll.Api.Auth;

public static class Roles
{
    /// <summary>The superuser: everything is always allowed.</summary>
    public const string Administrator = "Administrator";

    /// <summary>The everyday boss: manages workers, approves leave, runs payroll and manages supervisor accounts.</summary>
    public const string Manager = "Manager";

    /// <summary>A site supervisor: enters attendance and raises leave; never sees pay.</summary>
    public const string Supervisor = "Supervisor";

    /// <summary>Head-office HR: sees everything a manager sees, including pay, but cannot change or approve anything.</summary>
    public const string HR = "HR";

    /// <summary>
    /// Read-only access to every page, pay included. A Viewer can look at and download anything but can never create,
    /// change, approve or delete: <see cref="ReadOnlyAccountMiddleware"/> refuses every write, and the policies only let a Viewer read.
    /// </summary>
    public const string Viewer = "Viewer";

    /// <summary>An office employee: signs in and out with a selfie and raises leave, and sees only their own attendance and leave.</summary>
    public const string Employee = "Employee";

    public static readonly string[] All = [Administrator, Manager, Supervisor, HR, Viewer, Employee];
}
