using System.Data;
using System.Globalization;
using System.Net.Mail;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using Microsoft.AspNetCore.Identity;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace HrPayroll.Api.Services;

public enum UserOutcome { Success, Invalid, NotFound, Conflict, Forbidden }

public sealed record UserResult(
    UserOutcome Outcome,
    UserResponse? User = null,
    IReadOnlyDictionary<string, string>? Errors = null,
    string? Message = null)
{
    public bool Succeeded => Outcome == UserOutcome.Success;
}

public sealed class UserService(
    AppDbContext db,
    IPasswordHasher<User> passwordHasher,
    IAuditLogger audit,
    TimeProvider time)
{
    public const string SelfMutationMessage = "You cannot delete or deactivate your own account.";
    public const string LastAdministratorMessage = "At least one active Administrator account is required.";
    public const string DuplicateUsernameMessage = "Username already exists.";
    public const string InvalidEmailMessage = "Enter a valid email address.";
    public const string DuplicateEmailMessage = "Another account already uses this email.";
    public const int MaxEmailLength = 120;
    public const string OwnPasswordMessage = "Use Change password for your own account.";
    public const string InactivePasswordMessage = "Activate the account before asking it to change its password.";
    public const string SupervisorsOnlyMessage = "Managers can manage Supervisor, HR and Partner accounts only.";

    /// <summary>
    /// Someone who manages roles (the Administrator) sees every account; anyone else sees only accounts whose role user
    /// managers may give, and Employee logins, whose passwords and status they look after.
    /// </summary>
    public async Task<List<UserResponse>> ListAsync(bool administrator, CancellationToken ct) =>
        await ResponsesAsync(await Managed(db.Users.AsNoTracking(), administrator).OrderBy(x => x.Username).ToListAsync(ct), ct);

    private static readonly string[] AccountActions =
    [
        "LoginSucceeded", "AccountLocked", "PasswordChanged", "PasswordReset", "PasswordChangeRequired",
        "PasswordChangeRequestCancelled", "UserCreated", "UserRoleChanged", "UserEmailChanged", "UserActivated", "UserDeactivated",
    ];

    /// <summary>The latest things that happened to one account, for whoever may see that account.</summary>
    public async Task<List<UserActivityResponse>?> ActivityAsync(int id, bool administrator, CancellationToken ct)
    {
        if (!await Managed(db.Users, administrator).AnyAsync(x => x.Id == id, ct)) return null;
        var key = id.ToString(CultureInfo.InvariantCulture);
        var rows = await db.AuditLogs.AsNoTracking()
            .Where(x => x.EntityType == nameof(User) && x.EntityId == key && AccountActions.Contains(x.Action))
            .OrderByDescending(x => x.Id).Take(6)
            .Select(x => new { x.Action, x.TimestampUtc, x.ActorUsername })
            .ToListAsync(ct);
        return rows.Select(x => new UserActivityResponse(x.Action, Utc(x.TimestampUtc), x.ActorUsername)).ToList();
    }

    private IQueryable<User> Managed(IQueryable<User> users, bool administrator) =>
        users.Where(x => administrator || x.Role == Roles.Employee || (x.Role != Roles.Administrator && x.Role != Roles.Manager
            && db.Roles.Any(r => r.AssignableByUserManagers && r.Name == x.Role)));

    public async Task<UserResult> CreateAsync(CreateUserRequest request, string actor, bool administrator, CancellationToken ct)
    {
        var username = request.Username.Trim();
        var errors = Validate(username, request.Password, validatePassword: true);
        if (!await IsRoleAsync(request.Role, ct)) errors["role"] = "Select a valid role.";
        var email = NormaliseEmail(request.Email, errors);
        if (errors.Count > 0) return Invalid(errors);
        if (!administrator && !await IsManagerAssignableAsync(request.Role, ct)) return Forbidden();

        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await LockAsync(ct);
        // Usernames and emails share the sign-in box, so neither may repeat the other.
        if (await db.Users.AnyAsync(x => x.Username == username || x.Email == username, ct))
            return Invalid(new() { ["username"] = DuplicateUsernameMessage });
        if (email is not null && await db.Users.AnyAsync(x => x.Email == email || x.Username == email, ct))
            return Invalid(new() { ["email"] = DuplicateEmailMessage });

        var user = new User
        {
            Username = username,
            Email = email,
            Role = request.Role,
            IsActive = true,
            CreatedUtc = time.GetUtcNow().UtcDateTime,
        };
        user.PasswordHash = passwordHasher.HashPassword(user, request.Password);
        db.Users.Add(user);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException exception) when (IsUniqueViolation(exception))
        {
            return Invalid(new() { ["username"] = DuplicateUsernameMessage });
        }

        audit.Write("UserCreated", actor, nameof(User), Id(user), new { username, email, role = user.Role, isActive = true });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new(UserOutcome.Success, await ResponseAsync(user, ct));
    }

    public async Task<UserResult> UpdateAsync(int id, UpdateUserRequest request, int actorId, string actor, bool administrator, CancellationToken ct)
    {
        var errors = Validate(null, null, validatePassword: false);
        if (!await IsRoleAsync(request.Role, ct)) errors["role"] = "Select a valid role.";
        var email = NormaliseEmail(request.Email, errors);
        if (errors.Count > 0) return Invalid(errors);

        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await LockAsync(ct);
        var user = await db.Users.SingleOrDefaultAsync(x => x.Id == id, ct);
        if (user is null) return new(UserOutcome.NotFound);
        // An Employee login may be switched on or off, but never moved to or from that role here.
        var keepsEmployee = user.Role == Roles.Employee && request.Role == Roles.Employee;
        if (!administrator && !keepsEmployee &&
            (!await IsManagerAssignableAsync(user.Role, ct) || !await IsManagerAssignableAsync(request.Role, ct))) return Forbidden();
        // Otherwise someone managing users could move themselves to a role with more access.
        if (!administrator && id == actorId && user.Role != request.Role) return Forbidden();
        if (id == actorId && !request.Active) return new(UserOutcome.Conflict, Message: SelfMutationMessage);
        if (RemovesActiveAdministrator(user, request.Role, request.Active) &&
            !await db.Users.AnyAsync(x => x.Id != id && x.IsActive && x.Role == Roles.Administrator, ct))
            return new(UserOutcome.Conflict, Message: LastAdministratorMessage);

        var roleChanged = !string.Equals(user.Role, request.Role, StringComparison.Ordinal);
        var activeChanged = user.IsActive != request.Active;
        var emailChanged = request.Email is not null && !string.Equals(user.Email, email, StringComparison.Ordinal);
        if (emailChanged && email is not null && await db.Users.AnyAsync(x => x.Id != id && (x.Email == email || x.Username == email), ct))
            return Invalid(new() { ["email"] = DuplicateEmailMessage });
        if (!roleChanged && !activeChanged && !emailChanged) return new(UserOutcome.Success, await ResponseAsync(user, ct));

        if (roleChanged)
        {
            var previous = user.Role;
            user.Role = request.Role;
            audit.Write("UserRoleChanged", actor, nameof(User), Id(user),
                new { username = user.Username, oldRole = previous, newRole = user.Role });
        }
        if (activeChanged)
        {
            user.IsActive = request.Active;
            user.FailedLoginCount = 0;
            user.LockoutEndUtc = null;
            audit.Write(user.IsActive ? "UserActivated" : "UserDeactivated", actor, nameof(User), Id(user),
                new { username = user.Username });
        }

        if (emailChanged)
        {
            var previous = user.Email;
            user.Email = email;
            user.UsernameSignInNoticeUtc = null;   // a new address starts again with one sign-in by username
            audit.Write("UserEmailChanged", actor, nameof(User), Id(user),
                new { username = user.Username, oldEmail = previous, newEmail = email });
        }

        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new(UserOutcome.Success, await ResponseAsync(user, ct));
    }

    public async Task<UserResult> ResetPasswordAsync(int id, ResetUserPasswordRequest request, string actor, bool administrator, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await LockAsync(ct);
        var user = await db.Users.SingleOrDefaultAsync(x => x.Id == id, ct);
        if (user is null) return new(UserOutcome.NotFound);
        if (!administrator && user.Role != Roles.Employee && !await IsManagerAssignableAsync(user.Role, ct)) return Forbidden();
        var error = PasswordPolicy.Validate(request.Password, user.Username);
        if (error is not null) return Invalid(new() { ["password"] = error });

        user.PasswordHash = passwordHasher.HashPassword(user, request.Password);
        user.SecurityStamp++;   // a reset also ends every sign-in made with the old password
        user.FailedLoginCount = 0;
        user.LockoutEndUtc = null;
        audit.Write("PasswordReset", actor, nameof(User), Id(user), new { username = user.Username });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new(UserOutcome.Success);
    }

    /// <summary>
    /// Asks one account to choose a new password, or withdraws that request. It applies to sign-ins already open:
    /// every request reads the flag, so nobody has to be signed out.
    /// </summary>
    public async Task<UserResult> SetPasswordChangeRequiredAsync(int id, bool required, int actorId, string actor, bool administrator, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await LockAsync(ct);
        var user = await db.Users.SingleOrDefaultAsync(x => x.Id == id, ct);
        if (user is null) return new(UserOutcome.NotFound);
        if (id == actorId) return new(UserOutcome.Conflict, Message: OwnPasswordMessage);
        if (!administrator && user.Role != Roles.Employee && !await IsManagerAssignableAsync(user.Role, ct)) return Forbidden();
        if (required && !user.IsActive) return new(UserOutcome.Conflict, Message: InactivePasswordMessage);

        if (user.MustChangePassword != required)
        {
            SetPasswordChangeRequired(user, required, actor);
            await db.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
        return new(UserOutcome.Success, await ResponseAsync(user, ct));
    }

    /// <summary>
    /// Asks every active account the caller looks after, their own excepted, to choose a new password. Returns how many
    /// were newly asked.
    /// </summary>
    public async Task<int> RequireAllPasswordChangesAsync(int actorId, string actor, bool administrator, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await LockAsync(ct);
        var users = await Managed(db.Users, administrator).Where(x => x.Id != actorId && x.IsActive && !x.MustChangePassword).ToListAsync(ct);
        foreach (var user in users) SetPasswordChangeRequired(user, true, actor);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return users.Count;
    }

    private void SetPasswordChangeRequired(User user, bool required, string actor)
    {
        user.MustChangePassword = required;
        audit.Write(required ? "PasswordChangeRequired" : "PasswordChangeRequestCancelled", actor, nameof(User), Id(user),
            new { username = user.Username });
    }

    public async Task<UserResult> DeleteAsync(int id, int actorId, string actor, bool administrator, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await LockAsync(ct);
        var user = await db.Users.SingleOrDefaultAsync(x => x.Id == id, ct);
        if (user is null) return new(UserOutcome.NotFound);
        if (!administrator && !await IsManagerAssignableAsync(user.Role, ct)) return Forbidden();
        if (id == actorId) return new(UserOutcome.Conflict, Message: SelfMutationMessage);
        if (user.IsActive && user.Role == Roles.Administrator &&
            !await db.Users.AnyAsync(x => x.Id != id && x.IsActive && x.Role == Roles.Administrator, ct))
            return new(UserOutcome.Conflict, Message: LastAdministratorMessage);

        audit.Write("UserDeleted", actor, nameof(User), Id(user),
            new { username = user.Username, role = user.Role, isActive = user.IsActive });
        db.Users.Remove(user);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new(UserOutcome.Success);
    }

    private static Dictionary<string, string> Validate(string? username, string? password, bool validatePassword)
    {
        var errors = new Dictionary<string, string>();
        if (username is not null && username.Length == 0) errors["username"] = "Username is required.";
        if (validatePassword && password is not null && username is not null)
        {
            var error = PasswordPolicy.Validate(password, username);
            if (error is not null) errors["password"] = error;
        }
        return errors;
    }

    /// <summary>Trimmed, or null when blank.</summary>
    private static string? NormaliseEmail(string? value, Dictionary<string, string> errors)
    {
        var email = value?.Trim();
        if (string.IsNullOrEmpty(email)) return null;
        if (email.Length > MaxEmailLength || !MailAddress.TryCreate(email, out var parsed) || parsed.Address != email)
            errors["email"] = InvalidEmailMessage;
        return email;
    }

    /// <summary>The name must be a role's name exactly: the database compares without case, the code does not.</summary>
    private async Task<bool> IsRoleAsync(string role, CancellationToken ct) =>
        await db.Roles.Where(r => r.Name == role).Select(r => r.Name).SingleOrDefaultAsync(ct) == role;

    private async Task LockAsync(CancellationToken ct)
    {
        await using var command = db.Database.GetDbConnection().CreateCommand();
        command.Transaction = db.Database.CurrentTransaction!.GetDbTransaction();
        command.CommandText = "DECLARE @result int; EXEC @result = sys.sp_getapplock @Resource = 'UserAdministration', @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 3000; SELECT @result;";
        if (Convert.ToInt32(await command.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture) < 0)
            throw new InvalidOperationException("User administration is busy. Try again.");
    }

    private static bool RemovesActiveAdministrator(User user, string role, bool active) =>
        user.IsActive && user.Role == Roles.Administrator && (!active || role != Roles.Administrator);
    private static UserResult Invalid(Dictionary<string, string> errors) => new(UserOutcome.Invalid, Errors: errors);
    private Task<bool> IsManagerAssignableAsync(string role, CancellationToken ct) =>
        db.Roles.AnyAsync(r => r.Name == role && r.AssignableByUserManagers && r.Name != Roles.Administrator && r.Name != Roles.Manager && r.Name != Roles.Employee, ct);

    private static UserResult Forbidden() => new(UserOutcome.Forbidden, Message: SupervisorsOnlyMessage);
    private static string Id(User user) => user.Id.ToString(CultureInfo.InvariantCulture);
    private async Task<UserResponse> ResponseAsync(User user, CancellationToken ct) => (await ResponsesAsync([user], ct))[0];

    private async Task<List<UserResponse>> ResponsesAsync(List<User> users, CancellationToken ct)
    {
        var descriptions = await db.Roles.AsNoTracking().ToDictionaryAsync(r => r.Name, r => r.Description, StringComparer.OrdinalIgnoreCase, ct);
        var now = time.GetUtcNow().UtcDateTime;
        return users.Select(user => new UserResponse(user.Id, user.Username, user.Role, user.IsActive, Utc(user.CreatedUtc), user.MustChangePassword,
            user.LastSignInUtc is { } seen ? Utc(seen) : null,
            user.LockoutEndUtc is { } until && until > now ? Utc(until) : null,
            descriptions.GetValueOrDefault(user.Role) ?? "", user.Email)).ToList();
    }

    private static DateTime Utc(DateTime value) => DateTime.SpecifyKind(value, DateTimeKind.Utc);
    private static bool IsUniqueViolation(Exception exception)
    {
        for (Exception? current = exception; current is not null; current = current.InnerException)
            if (current is SqlException { Number: 2601 or 2627 }) return true;
        return false;
    }
}
