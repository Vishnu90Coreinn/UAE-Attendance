namespace HrPayroll.Api.Data.Entities;

public class User
{
    public int Id { get; set; }
    public string Username { get; set; } = "";
    /// <summary>Optional. When set it signs the account in, as the username does; no two accounts share one.</summary>
    public string? Email { get; set; }
    /// <summary>When an account with an email last got its one sign-in by username. While set, only the email signs it in.</summary>
    public DateTime? UsernameSignInNoticeUtc { get; set; }
    public string PasswordHash { get; set; } = "";
    public string Role { get; set; } = "";
    public bool IsActive { get; set; } = true;

    /// <summary>Office staff a Manager has allowed to submit expenses for approval (see Finance). Managers and Administrators need no flag.</summary>
    public bool CanSubmitExpenses { get; set; }
    public int FailedLoginCount { get; set; }

    /// <summary>Goes up when the password changes. Each sign-in token carries the number it was issued with, so older tokens stop working.</summary>
    public int SecurityStamp { get; set; }
    /// <summary>Set by an Administrator or Manager: the account can do nothing but choose a new password until it has.</summary>
    public bool MustChangePassword { get; set; }
    /// <summary>The last successful sign-in. A sign-in lasts up to a week, so this can trail the last use by that much.</summary>
    public DateTime? LastSignInUtc { get; set; }
    public DateTime? LockoutEndUtc { get; set; }
    public DateTime CreatedUtc { get; set; } = DateTime.UtcNow;
}
