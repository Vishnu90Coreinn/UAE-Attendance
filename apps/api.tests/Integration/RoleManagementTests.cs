using System.Net;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Tests.Helpers;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Tests.Integration;

public class RoleManagementTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private async Task<string> SignInAsync(string role) => (await TestWorkers.SignInAsync(api, role)).Token;

    private static string Unique() => $"Role {Guid.NewGuid():N}"[..30];

    private static object Body(string name, string[] permissions, bool readOnly = false, bool assignable = false, string description = "") =>
        new { name, description, isReadOnly = readOnly, assignableByUserManagers = assignable, permissions };

    private async Task<JsonElement> CreateAsync(string admin, string name, string[] permissions, bool readOnly = false, bool assignable = false)
    {
        var response = await api.PostAsync("/api/roles", Body(name, permissions, readOnly, assignable), admin);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return await TestWorkers.ReadJsonAsync(response);
    }

    private static string[] Keys(JsonElement role) => role.GetProperty("permissions").EnumerateArray().Select(p => p.GetString()!).ToArray();

    private async Task<(int Id, string Username, string Token)> NewUserAsync(string admin, string role)
    {
        var username = TestUsers.UniqueName();
        var created = await api.PostAsync("/api/users", new { username, password = TestUsers.DefaultPassword, role }, admin);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var id = (await TestWorkers.ReadJsonAsync(created)).GetProperty("id").GetInt32();
        return (id, username, await TestUsers.LoginAsync(api.Client, username));
    }

    [Theory]
    [InlineData(Roles.HR)]
    [InlineData(Roles.Supervisor)]
    [InlineData(Roles.Viewer)]
    public async Task RolesWithoutTheKey_CannotReachRoles(string role)
    {
        var token = await SignInAsync(role);

        Assert.Equal(HttpStatusCode.Forbidden, (await api.GetAsync("/api/roles", token)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.PostAsync("/api/roles", Body(Unique(), []), token)).StatusCode);
    }

    [Fact]
    public async Task ACustomRole_AllowsWhatItIsGiven_AndWhatThatNeeds()
    {
        var admin = await SignInAsync(Roles.Administrator);
        var name = Unique();
        var role = await CreateAsync(admin, name, [Permissions.Invoices.PaymentAdd]);

        Assert.Equal(new[] { Permissions.Invoices.PaymentAdd, Permissions.Invoices.View }.Order(), Keys(role).Order());

        var (_, _, token) = await NewUserAsync(admin, name);
        Assert.Equal(HttpStatusCode.OK, (await api.GetAsync("/api/invoices", token)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.PostAsync("/api/invoices", new { }, token)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.GetAsync("/api/workers", token)).StatusCode);
        var me = await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/auth/me", token));
        Assert.Equal(name, me.GetProperty("role").GetString());
        Assert.Equal(2, me.GetProperty("permissions").GetArrayLength());
    }

    [Fact]
    public async Task Renaming_CarriesItsAccounts_AndARoleInUseCannotBeDeleted()
    {
        var admin = await SignInAsync(Roles.Administrator);
        var name = Unique();
        var role = await CreateAsync(admin, name, [Permissions.Invoices.View]);
        var id = role.GetProperty("id").GetInt32();
        var user = await NewUserAsync(admin, name);

        var renamed = Unique();
        Assert.Equal(HttpStatusCode.OK, (await api.SendAsync(HttpMethod.Put, $"/api/roles/{id}", Body(renamed, [Permissions.Invoices.View]), admin)).StatusCode);
        Assert.Equal(renamed, (await TestUsers.ReloadAsync(api.ConnectionString, user.Id)).Role);
        Assert.Equal(HttpStatusCode.OK, (await api.GetAsync("/api/invoices", user.Token)).StatusCode);

        Assert.Equal(HttpStatusCode.Conflict, (await api.SendAsync(HttpMethod.Delete, $"/api/roles/{id}", token: admin)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.SendAsync(HttpMethod.Put, $"/api/users/{user.Id}", new { role = Roles.Supervisor, active = true }, admin)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await api.SendAsync(HttpMethod.Delete, $"/api/roles/{id}", token: admin)).StatusCode);

        await using var db = TestUsers.NewContext(api.ConnectionString);
        Assert.True(await db.AuditLogs.AnyAsync(a => a.Action == "RoleChanged"));
        Assert.True(await db.AuditLogs.AnyAsync(a => a.Action == "RoleDeleted"));
    }

    [Fact]
    public async Task AReadOnlyRole_KeepsOnlyReadingKeys_AndCanSaveNothing()
    {
        var admin = await SignInAsync(Roles.Administrator);
        var name = Unique();
        var role = await CreateAsync(admin, name, [Permissions.Invoices.Create, Permissions.Invoices.Export], readOnly: true);

        Assert.Equal(new[] { Permissions.Invoices.Export, Permissions.Invoices.View }.Order(), Keys(role).Order());

        var (_, _, token) = await NewUserAsync(admin, name);
        Assert.Equal(HttpStatusCode.OK, (await api.GetAsync("/api/invoices", token)).StatusCode);
        // Self-service is refused too, although it needs no key.
        Assert.Equal(HttpStatusCode.Forbidden, (await api.PostAsync("/api/staff/me/letters", new { }, token)).StatusCode);
    }

    [Theory]
    [InlineData(Roles.Administrator)]
    [InlineData(Roles.Employee)]
    public async Task LockedRoles_CannotBeChanged(string name)
    {
        var admin = await SignInAsync(Roles.Administrator);
        var id = await RoleIdAsync(name);

        Assert.Equal(HttpStatusCode.Conflict, (await api.SendAsync(HttpMethod.Put, $"/api/roles/{id}", Body(name, [Permissions.Invoices.View]), admin)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await api.SendAsync(HttpMethod.Delete, $"/api/roles/{id}", token: admin)).StatusCode);
    }

    [Fact]
    public async Task BuiltInRoles_KeepTheirNames_AndNamesAreUnique()
    {
        var admin = await SignInAsync(Roles.Administrator);
        var supervisor = await RoleIdAsync(Roles.Supervisor);

        Assert.Equal(HttpStatusCode.BadRequest, (await api.SendAsync(HttpMethod.Put, $"/api/roles/{supervisor}", Body("Foreman", []), admin)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await api.SendAsync(HttpMethod.Delete, $"/api/roles/{supervisor}", token: admin)).StatusCode);
        foreach (var taken in new[] { "manager", "Partner" })
            Assert.Equal(HttpStatusCode.BadRequest, (await api.PostAsync("/api/roles", Body(taken, []), admin)).StatusCode);
        var name = Unique();
        await CreateAsync(admin, name, []);
        Assert.Equal(HttpStatusCode.BadRequest, (await api.PostAsync("/api/roles", Body(name.ToUpperInvariant(), []), admin)).StatusCode);
    }

    [Theory]
    [InlineData("no.such.key")]
    public async Task KeysThatCannotBeGiven_AreRefused(string key)
    {
        var admin = await SignInAsync(Roles.Administrator);

        Assert.Equal(HttpStatusCode.BadRequest, (await api.PostAsync("/api/roles", Body(Unique(), [key]), admin)).StatusCode);
    }

    [Fact]
    public async Task SomeoneManagingUsers_GivesOnlyMarkedRoles_AndCannotMoveThemselves()
    {
        var admin = await SignInAsync(Roles.Administrator);
        var office = Unique();
        var open = Unique();
        var closed = Unique();
        await CreateAsync(admin, office, [Permissions.Users.Manage], assignable: true);
        await CreateAsync(admin, open, [Permissions.Invoices.View], assignable: true);
        await CreateAsync(admin, closed, [Permissions.Payroll.View]);
        var me = await NewUserAsync(admin, office);

        var offered = (await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/roles/assignable", me.Token))).EnumerateArray().Select(r => r.GetString()).ToList();
        Assert.Contains(open, offered);
        Assert.DoesNotContain(closed, offered);
        Assert.DoesNotContain(Roles.Administrator, offered);
        Assert.DoesNotContain(Roles.Manager, offered);

        var other = await NewUserAsync(admin, open);
        foreach (var role in new[] { closed, Roles.Manager, Roles.Administrator })
            Assert.Equal(HttpStatusCode.Forbidden, (await api.SendAsync(HttpMethod.Put, $"/api/users/{other.Id}", new { role, active = true }, me.Token)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.SendAsync(HttpMethod.Put, $"/api/users/{me.Id}", new { role = open, active = true }, me.Token)).StatusCode);
    }

    [Fact]
    public async Task AUserRole_MustBeAnExistingRole_SpeltExactly()
    {
        var admin = await SignInAsync(Roles.Administrator);

        foreach (var role in new[] { "Nobody", "manager" })
            Assert.Equal(HttpStatusCode.BadRequest,
                (await api.PostAsync("/api/users", new { username = TestUsers.UniqueName(), password = TestUsers.DefaultPassword, role }, admin)).StatusCode);
    }

    [Fact]
    public async Task PagesHiddenOnPhones_ReachTheRolesAccounts_AndTakeNoAccessAway()
    {
        var admin = await SignInAsync(Roles.Administrator);
        var name = Unique();
        var response = await api.PostAsync("/api/roles",
            new { name, permissions = new[] { Permissions.SiteProgress.View }, hiddenOnPhone = new[] { "progress", "progress" } }, admin);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var (_, _, token) = await NewUserAsync(admin, name);

        var me = await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/auth/me", token));
        Assert.Equal(["progress"], me.GetProperty("hiddenOnPhone").EnumerateArray().Select(p => p.GetString()));
        Assert.Equal(HttpStatusCode.OK, (await api.GetAsync("/api/site-projects", token)).StatusCode);

        Assert.Equal(HttpStatusCode.BadRequest,
            (await api.PostAsync("/api/roles", new { name = Unique(), permissions = Array.Empty<string>(), hiddenOnPhone = new[] { "Not a page!" } }, admin)).StatusCode);
    }

    [Fact]
    public async Task AManager_MakesAndChangesRoles_WithinWhatTheyHold()
    {
        var admin = await SignInAsync(Roles.Administrator);
        var manager = await SignInAsync(Roles.Manager);

        // Their own new role is one they can give.
        var name = Unique();
        var made = await CreateAsync(manager, name, [Permissions.Invoices.View]);
        Assert.True(made.GetProperty("assignableByUserManagers").GetBoolean());
        Assert.True(made.GetProperty("canEdit").GetBoolean());
        await NewUserAsync(manager, name);

        // Nothing they lack, and not the right to manage roles.
        foreach (var key in new[] { Permissions.Finance.BooksAdmin, Permissions.Letters.PrepareAll, Permissions.RolesAccess.Manage })
            Assert.Equal(HttpStatusCode.Forbidden, (await api.PostAsync("/api/roles", Body(Unique(), [key]), manager)).StatusCode);

        // A role the Administrator kept for themselves, and the locked ones, stay out of reach.
        var kept = await CreateAsync(admin, Unique(), [Permissions.Invoices.View]);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await api.SendAsync(HttpMethod.Put, $"/api/roles/{kept.GetProperty("id").GetInt32()}", Body(Unique(), []), manager)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.SendAsync(HttpMethod.Delete, $"/api/roles/{kept.GetProperty("id").GetInt32()}", token: manager)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict,
            (await api.SendAsync(HttpMethod.Put, $"/api/roles/{await RoleIdAsync(Roles.Administrator)}", Body(Roles.Administrator, []), manager)).StatusCode);

        // HR holds a key the Manager lacks: it can be neither taken away nor lost while changing something else.
        var listed = (await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/roles", manager))).EnumerateArray()
            .Single(r => r.GetProperty("name").GetString() == Roles.HR);
        var hr = listed.GetProperty("id").GetInt32();
        var keys = Keys(listed);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.SendAsync(HttpMethod.Put, $"/api/roles/{hr}",
            Body(Roles.HR, keys.Where(k => k != Permissions.Letters.PrepareAll).ToArray(), assignable: true), manager)).StatusCode);
        var changed = await api.SendAsync(HttpMethod.Put, $"/api/roles/{hr}", Body(Roles.HR, [.. keys, Permissions.SiteProgress.View], assignable: false), manager);
        Assert.Equal(HttpStatusCode.OK, changed.StatusCode);
        // The Manager cannot take a role out of their own reach, or put one into it.
        Assert.True((await TestWorkers.ReadJsonAsync(changed)).GetProperty("assignableByUserManagers").GetBoolean());
        Assert.Equal(HttpStatusCode.OK, (await api.SendAsync(HttpMethod.Put, $"/api/roles/{hr}", Body(Roles.HR, keys, assignable: true), admin)).StatusCode);
    }

    [Fact]
    public async Task AManager_MayTrimTheirOwnRole_ButNotAddToIt_NorTakeItBack()
    {
        var admin = await SignInAsync(Roles.Administrator);
        var manager = await SignInAsync(Roles.Manager);
        var listed = (await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/roles", manager))).EnumerateArray()
            .Single(r => r.GetProperty("name").GetString() == Roles.Manager);
        Assert.True(listed.GetProperty("canEdit").GetBoolean());
        var path = $"/api/roles/{listed.GetProperty("id").GetInt32()}";
        var keys = Keys(listed);
        Task<HttpResponseMessage> Save(string token, IEnumerable<string> permissions) =>
            api.SendAsync(HttpMethod.Put, path, Body(Roles.Manager, permissions.ToArray()), token);

        Assert.Equal(HttpStatusCode.Forbidden, (await Save(manager, [.. keys, Permissions.Finance.BooksAdmin])).StatusCode);
        var trimmed = await Save(manager, keys.Where(k => k != Permissions.SiteProgress.Delete));
        Assert.Equal(HttpStatusCode.OK, trimmed.StatusCode);
        Assert.False((await TestWorkers.ReadJsonAsync(trimmed)).GetProperty("assignableByUserManagers").GetBoolean());
        Assert.Equal(HttpStatusCode.Forbidden, (await Save(manager, keys)).StatusCode);
        // Managing roles stays, whatever is sent: only the Administrator gives or takes it.
        Assert.Equal(HttpStatusCode.Forbidden,
            (await Save(manager, keys.Where(k => k != Permissions.RolesAccess.Manage && k != Permissions.SiteProgress.Delete))).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await Save(admin, keys)).StatusCode);
    }

    /// <summary>Managing roles must never be mistaken for being the Administrator.</summary>
    [Fact]
    public async Task AManager_StillCannotCreateAdministratorsOrManagers()
    {
        var manager = await SignInAsync(Roles.Manager);

        foreach (var role in new[] { Roles.Administrator, Roles.Manager })
            Assert.Equal(HttpStatusCode.Forbidden,
                (await api.PostAsync("/api/users", new { username = TestUsers.UniqueName(), password = TestUsers.DefaultPassword, role }, manager)).StatusCode);
        var offered = (await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/roles/assignable", manager))).EnumerateArray().Select(r => r.GetString());
        Assert.DoesNotContain(Roles.Administrator, offered);
        Assert.DoesNotContain(Roles.Manager, offered);
    }

    [Theory]
    [InlineData("payroll.pay")]
    [InlineData("deductions.advances")]
    [InlineData("invoices.payment.add")]
    public async Task APayingRole_ChoosesAnAccountByName_WithoutSeeingWhatIsInIt(string key)
    {
        var account = await TestFinance.AddAccountAsync(api.ConnectionString, openingDate: new DateOnly(2020, 1, 1));
        var admin = await SignInAsync(Roles.Administrator);
        var name = Unique();
        await CreateAsync(admin, name, [key]);
        var (_, _, token) = await NewUserAsync(admin, name);

        var response = await api.GetAsync("/api/finance/accounts", token);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var seen = (await TestWorkers.ReadJsonAsync(response)).EnumerateArray().Single(a => a.GetProperty("id").GetInt32() == account.Id);
        Assert.Equal(account.Name, seen.GetProperty("name").GetString());
        Assert.Equal(0m, seen.GetProperty("balance").GetDecimal());
        Assert.Equal(0m, seen.GetProperty("openingBalance").GetDecimal());
        Assert.Equal(JsonValueKind.Null, seen.GetProperty("accountNumber").ValueKind);
    }

    /// <summary>Otherwise editing a built-in role and saving it unchanged would quietly add keys.</summary>
    [Fact]
    public async Task SeededRoles_AlreadyHoldEverythingTheirKeysRequire()
    {
        await using var db = TestUsers.NewContext(api.ConnectionString);
        var builtIn = await db.Roles.AsNoTracking().Include(r => r.Permissions).Where(r => Roles.All.Contains(r.Name)).ToListAsync();

        Assert.All(builtIn, role =>
        {
            var held = role.Permissions.Select(p => p.PermissionKey).ToList();
            var missing = PermissionRules.WithRequired(held).Except(held).ToList();
            Assert.True(missing.Count == 0, $"{role.Name} lacks {string.Join(", ", missing)}");
        });
        Assert.Equal([Roles.Viewer], builtIn.Where(r => r.IsReadOnly).Select(r => r.Name));
    }

    private async Task<int> RoleIdAsync(string name)
    {
        await using var db = TestUsers.NewContext(api.ConnectionString);
        return await db.Roles.Where(r => r.Name == name).Select(r => r.Id).SingleAsync();
    }
}
