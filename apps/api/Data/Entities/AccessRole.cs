namespace HrPayroll.Api.Data.Entities;

/// <summary>A role and, through <see cref="Permissions"/>, what it may do. <see cref="User.Role"/> holds the role's name.</summary>
public class AccessRole
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";

    /// <summary>The app relies on this role as it is: it cannot be edited or removed.</summary>
    public bool IsSystem { get; set; }

    /// <summary>Someone who manages users, but not roles, may give this role and manage the accounts that hold it.</summary>
    public bool AssignableByUserManagers { get; set; }

    /// <summary>Accounts with this role can look and download, and can never save anything, whatever else is ticked.</summary>
    public bool IsReadOnly { get; set; }

    /// <summary>
    /// Menu entries a phone-sized screen leaves out for this role. A convenience only: it changes nothing about what the
    /// role may do, and the server does not check it.
    /// </summary>
    public List<string> HiddenOnPhone { get; set; } = [];

    public List<AccessRolePermission> Permissions { get; set; } = [];
}

/// <summary>One permission key held by one role. The keys are listed in <c>Auth/Permissions.cs</c>.</summary>
public class AccessRolePermission
{
    public int RoleId { get; set; }
    public string PermissionKey { get; set; } = "";
}
