using System.ComponentModel.DataAnnotations;

namespace HrPayroll.Api.Dtos;

public sealed record UserResponse(int Id, string Username, string Role, bool IsActive, DateTime CreatedUtc, bool MustChangePassword = false,
    DateTime? LastSignInUtc = null, DateTime? LockedUntilUtc = null, string RoleDescription = "");

/// <summary>Something that happened to an account, newest first. <c>By</c> is who did it.</summary>
public sealed record UserActivityResponse(string Action, DateTime AtUtc, string? By);

public sealed record RequirePasswordChangeResponse(int Count);

public sealed record CreateUserRequest(
    [Required, StringLength(50)] string Username,
    [Required, StringLength(128)] string Password,
    [Required, StringLength(50)] string Role);

public sealed record UpdateUserRequest(
    [Required, StringLength(50)] string Role,
    bool Active);

public sealed record ResetUserPasswordRequest(
    [Required, StringLength(128)] string Password);
