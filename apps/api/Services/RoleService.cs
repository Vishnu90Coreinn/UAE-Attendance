using System.Data;
using System.Text.RegularExpressions;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data;
using Microsoft.Extensions.Options;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services;

public sealed record RoleResult(int Status, RoleResponse? Role = null, string? Message = null, Dictionary<string, string[]>? Errors = null);

/// <summary>Who is managing roles: their account's role and what it allows.</summary>
public sealed record RoleActor(string Username, string Role, IReadOnlySet<string> Keys)
{
    public bool IsAdministrator => Role == Roles.Administrator;

    /// <summary>
    /// The Administrator changes any role but the locked ones. Anyone else changes the roles marked for user managers and
    /// the role they hold themselves. Their own cannot gain them anything: they add only what they already hold.
    /// </summary>
    public bool MayEdit(AccessRole role) =>
        !role.IsSystem && (IsAdministrator || (role.AssignableByUserManagers && role.Name != Roles.Manager) || role.Name.Equals(Role, StringComparison.OrdinalIgnoreCase));

    /// <summary>Anyone but the Administrator adds and takes away only what they hold themselves.</summary>
    public bool MayGiveOrTake(string key) => IsAdministrator || (Keys.Contains(key) && !PermissionRules.AdministratorGives.Contains(key));
}

/// <summary>Creating and changing roles, within the limits of <see cref="RoleActor"/>.</summary>
public sealed class RoleService(AppDbContext db, IAuditLogger audit, IOptions<InstallationOptions> installation)
{
    /// <summary>The built-in roles in the order people know them, then the others by name.</summary>
    private static readonly string[] BuiltInOrder =
        [Roles.Administrator, Roles.Manager, Roles.HR, Roles.Supervisor, Roles.Viewer, Roles.Employee];

    private static readonly Regex MenuKey = new("^[a-z][a-z-]{1,39}$", RegexOptions.Compiled);

    private static bool IsBuiltIn(string name) => Roles.All.Contains(name, StringComparer.OrdinalIgnoreCase);

    private static int Order(string name) => Array.IndexOf(BuiltInOrder, name) is var at && at < 0 ? BuiltInOrder.Length : at;

    public static List<PermissionResponse> Catalogue(InstallationOptions installation) =>
        Permissions.All.Where(p => installation.Offers(p.Key))
            .Select(p => new PermissionResponse(p.Key, p.Module, p.Label, PermissionRules.Sensitive.Contains(p.Key),
                PermissionRules.OnlyReads(p.Key), PermissionRules.Requires.GetValueOrDefault(p.Key, [])))
            .ToList();

    public async Task<List<RoleResponse>> ListAsync(RoleActor actor, CancellationToken ct)
    {
        var roles = await db.Roles.AsNoTracking().Include(r => r.Permissions).ToListAsync(ct);
        var counts = await db.Users.GroupBy(u => u.Role).Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.Key, g => g.Count, StringComparer.OrdinalIgnoreCase, ct);
        return roles.OrderBy(r => Order(r.Name)).ThenBy(r => r.Name, StringComparer.OrdinalIgnoreCase)
            .Select(r => ToResponse(r, counts.GetValueOrDefault(r.Name), actor)).ToList();
    }

    /// <summary>
    /// The role names a caller may give an account. The Administrator may give any; anyone else only the roles marked for
    /// user managers. The Employee role is given from the worker's record, not here.
    /// </summary>
    public async Task<List<string>> AssignableAsync(bool administrator, CancellationToken ct)
    {
        var names = await db.Roles.AsNoTracking().Where(r => (administrator || (r.AssignableByUserManagers && r.Name != Roles.Manager && r.Name != Roles.Administrator)) && r.Name != Roles.Employee)
            .Select(r => r.Name).ToListAsync(ct);
        return names.OrderBy(Order).ThenBy(n => n, StringComparer.OrdinalIgnoreCase).ToList();
    }

    public Task<RoleResult> CreateAsync(SaveRoleRequest request, RoleActor actor, CancellationToken ct) => SaveAsync(null, request, actor, ct);

    public Task<RoleResult> UpdateAsync(int id, SaveRoleRequest request, RoleActor actor, CancellationToken ct) => SaveAsync(id, request, actor, ct);

    private const string NotYours = "Only the Administrator can change this role.";

    public async Task<RoleResult> DeleteAsync(int id, RoleActor actor, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var role = await db.Roles.SingleOrDefaultAsync(r => r.Id == id, ct);
        if (role is null) return new(404, Message: "The role was not found.");
        if (IsBuiltIn(role.Name)) return new(409, Message: "A built-in role cannot be deleted.");
        if (!actor.MayEdit(role)) return new(403, Message: NotYours);
        var users = await db.Users.CountAsync(u => u.Role == role.Name, ct);
        if (users > 0)
            return new(409, Message: $"{users} {(users == 1 ? "account has" : "accounts have")} this role. Give {(users == 1 ? "it" : "them")} another role first.");

        db.Roles.Remove(role);
        audit.Write("RoleDeleted", actor.Username, nameof(AccessRole), role.Id.ToString(), new { role = role.Name });
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return new(204);
    }

    private async Task<RoleResult> SaveAsync(int? id, SaveRoleRequest request, RoleActor actor, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        AccessRole? role = null;
        if (id is not null)
        {
            role = await db.Roles.Include(r => r.Permissions).SingleOrDefaultAsync(r => r.Id == id, ct);
            if (role is null) return new(404, Message: "The role was not found.");
            if (role.IsSystem) return new(409, Message: "This role cannot be changed.");
            if (!actor.MayEdit(role)) return new(403, Message: NotYours);
        }

        var name = request.Name.Trim();
        var builtIn = role is not null && IsBuiltIn(role.Name);
        var errors = new Dictionary<string, string[]>();
        if (name.Length < 2) errors["name"] = ["Enter a name of at least 2 characters."];
        else if (builtIn && name != role!.Name) errors["name"] = ["A built-in role keeps its name."];
        // "Partner" is what the screens call the Viewer role.
        else if (!builtIn && (IsBuiltIn(name) || name.Equals("Partner", StringComparison.OrdinalIgnoreCase)))
            errors["name"] = ["That name belongs to a built-in role."];
        else if (await db.Roles.AnyAsync(r => r.Name == name && r.Id != (id ?? 0), ct)) errors["name"] = ["Another role has this name."];

        var known = Permissions.All.Select(p => p.Key).ToHashSet();
        var unknown = request.Permissions.Where(k => !known.Contains(k)).ToList();
        if (unknown.Count > 0) errors["permissions"] = [$"These cannot be given to a role: {string.Join(", ", unknown)}."];
        // The menu belongs to the web app, so only the shape of an entry's name is checked here.
        var hidden = (request.HiddenOnPhone ?? []).Distinct().Order(StringComparer.Ordinal).ToList();
        if (hidden.Count > 60 || hidden.Any(page => !MenuKey.IsMatch(page))) errors["hiddenOnPhone"] = ["Choose pages from the menu."];
        if (errors.Count > 0) return new(400, Errors: errors);

        var before = role?.Permissions.Select(p => p.PermissionKey).ToHashSet() ?? [];
        var effectiveBefore = PermissionRules.WithoutDeniedSalaryAccess(before);
        // Saving an old role's description must not turn its denied salary switch back on. Choosing payroll in
        // the editor explicitly includes salary visibility; unchanged legacy payroll selections do not.
        IEnumerable<string> requested = role is not null && before.Except(effectiveBefore).Any() && !request.Permissions.Contains(Permissions.Workers.PayView)
            ? PermissionRules.WithoutDeniedSalaryAccess(request.Permissions) : request.Permissions;
        var keys = PermissionRules.WithRequired(requested)
            .Where(k => !request.IsReadOnly || PermissionRules.OnlyReads(k))
            .ToHashSet();
        // Removing already-ineffective legacy keys does not take access from anyone.
        if (keys.Except(effectiveBefore).Concat(effectiveBefore.Except(keys)).Any(k => !actor.MayGiveOrTake(k)))
            return new(403, Message: "You can only add or remove permissions that you have yourself.");
        if (builtIn && !actor.IsAdministrator && request.IsReadOnly != role!.IsReadOnly)
            return new(403, Message: "Only the Administrator can change whether a built-in role is read only.");
        // A role made by anyone else is one they can give; only the Administrator changes that mark.
        var assignable = actor.IsAdministrator ? request.AssignableByUserManagers : role?.AssignableByUserManagers ?? true;
        if (builtIn && role!.Name == Roles.Manager) assignable = false;
        if (role is null)
        {
            role = new AccessRole();
            db.Roles.Add(role);
        }

        var previousName = role.Name;
        role.Name = name;
        role.Description = request.Description?.Trim() ?? "";
        role.IsReadOnly = request.IsReadOnly;
        role.AssignableByUserManagers = assignable;
        role.HiddenOnPhone = hidden;
        role.Permissions.RemoveAll(p => !keys.Contains(p.PermissionKey));
        role.Permissions.AddRange(keys.Where(k => !before.Contains(k)).Select(k => new AccessRolePermission { PermissionKey = k }));
        await db.SaveChangesAsync(ct);

        audit.Write(id is null ? "RoleCreated" : "RoleChanged", actor.Username, nameof(AccessRole), role.Id.ToString(), new
        {
            role = role.Name,
            previousName = id is null || previousName == role.Name ? null : previousName,
            role.IsReadOnly,
            role.AssignableByUserManagers,
            hiddenOnPhone = role.HiddenOnPhone,
            added = keys.Except(before).Order().ToArray(),
            removed = before.Except(keys).Order().ToArray(),
        });
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        var users = await db.Users.CountAsync(u => u.Role == role.Name, ct);
        return new(id is null ? 201 : 200, ToResponse(role, users, actor));
    }

    private RoleResponse ToResponse(AccessRole r, int users, RoleActor actor) => new(
        r.Id, r.Name, r.Description, IsBuiltIn(r.Name), r.IsSystem, r.IsReadOnly, r.AssignableByUserManagers, users,
        r.Name == Roles.Administrator
            ? Permissions.All.Select(p => p.Key).Where(installation.Value.Offers).ToList()
            : r.Permissions.Select(p => p.PermissionKey).Where(installation.Value.Offers).Order(StringComparer.Ordinal).ToList(),
        r.HiddenOnPhone, actor.MayEdit(r));
}
