namespace HrPayroll.Api.Auth;

/// <summary>
/// The named policies that are not about a permission key; the rest of the API uses <see cref="RequirePermissionAttribute"/>.
/// Registered in Program.cs.
/// </summary>
public static class Policies
{
    /// <summary>Any signed-in user: sign-in, password, phone notifications and self-service.</summary>
    public const string AnyUser = "AnyUser";

    /// <summary>Manager or Administrator, or office staff a Manager has allowed to submit expenses for approval. Checked against the database on every request.</summary>
    public const string FinanceSubmit = "FinanceSubmit";
}
