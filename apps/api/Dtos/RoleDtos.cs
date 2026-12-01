using System.ComponentModel.DataAnnotations;

namespace HrPayroll.Api.Dtos;

/// <summary>
/// A role as the Roles screen shows it. A built-in role keeps its name and cannot be deleted; a locked one cannot be
/// changed at all. <paramref name="CanEdit"/> says whether the signed-in user may change this one.
/// </summary>
public sealed record RoleResponse(
    int Id, string Name, string Description, bool IsBuiltIn, bool IsLocked, bool IsReadOnly, bool AssignableByUserManagers,
    int UserCount, IReadOnlyList<string> Permissions, IReadOnlyList<string> HiddenOnPhone, bool CanEdit);

/// <summary>One key a role may be given, with what it needs and whether it deserves a second look.</summary>
public sealed record PermissionResponse(string Key, string Module, string Label, bool Sensitive, bool OnlyReads, IReadOnlyList<string> Requires);

public sealed record SaveRoleRequest(
    [Required, StringLength(50, MinimumLength = 2)] string Name,
    [StringLength(200)] string? Description,
    bool IsReadOnly,
    bool AssignableByUserManagers,
    [Required] IReadOnlyList<string> Permissions,
    IReadOnlyList<string>? HiddenOnPhone = null);
