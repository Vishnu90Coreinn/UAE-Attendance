using System.ComponentModel.DataAnnotations;

namespace HrPayroll.Api.Dtos;

public sealed record UserResponse(int Id, string Username, string Role, bool IsActive, DateTime CreatedUtc, bool MustChangePassword = false,
    DateTime? LastSignInUtc = null, DateTime? LockedUntilUtc = null, string RoleDescription = "", string? Email = null);

/// <summary>Something that happened to an account, newest first. <c>By</c> is who did it.</summary>
public sealed record UserActivityResponse(string Action, DateTime AtUtc, string? By);

public sealed record RequirePasswordChangeResponse(int Count);

public sealed record CreateUserRequest(
    [Required, StringLength(50)] string Username,
    [Required, StringLength(128)] string Password,
    [Required, StringLength(50)] string Role,
    string? Email = null);

/// <summary>A missing <c>Email</c> leaves it as it is; a blank one removes it.</summary>
public sealed record UpdateUserRequest(
    [Required, StringLength(50)] string Role,
    bool Active,
    string? Email = null);

public sealed record ResetUserPasswordRequest(
    [Required, StringLength(128)] string Password);
