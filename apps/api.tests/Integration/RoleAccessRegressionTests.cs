using System.Net;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Tests.Helpers;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Tests.Integration;

public class RoleAccessRegressionTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    [Theory]
    [InlineData("payroll.view")]
    [InlineData("staffPayroll.view")]
    public void PayrollPermissions_RequireSalaryVisibility(string permission)
    {
        Assert.Contains(Permissions.Workers.PayView, PermissionRules.WithRequired([permission]));
    }

    [Fact]
    public async Task RemovingSalaryVisibility_RevokesLegacyPayrollKeysAndExistingSessions()
    {
        var user = await TestUsers.CreateAsync(api.ConnectionString, role: Roles.HR);
        var token = await TestUsers.LoginAsync(api.Client, user.Username);
        Assert.Equal(HttpStatusCode.OK, (await api.GetAsync("/api/payroll?month=2026-11", token)).StatusCode);
        await using var db = TestUsers.NewContext(api.ConnectionString);
        var key = await db.RolePermissions.SingleAsync(p => p.RoleId == 4 && p.PermissionKey == Permissions.Workers.PayView);
        db.RolePermissions.Remove(key);
        await db.SaveChangesAsync();
        try
        {
            Assert.Equal(HttpStatusCode.Forbidden, (await api.GetAsync("/api/payroll?month=2026-11", token)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await api.GetAsync("/api/payroll/pdf?month=2026-11", token)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await api.GetAsync("/api/staff/payroll?month=2026-11", token)).StatusCode);
            var me = await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/auth/me", token));
            var permissions = me.GetProperty("permissions").EnumerateArray().Select(p => p.GetString()).ToArray();
            Assert.DoesNotContain(Permissions.Payroll.View, permissions);
            Assert.DoesNotContain(Permissions.Dashboard.View, permissions);
        }
        finally
        {
            db.RolePermissions.Add(new AccessRolePermission { RoleId = 4, PermissionKey = Permissions.Workers.PayView });
            await db.SaveChangesAsync();
        }
    }

    [Fact]
    public async Task StaleAssignableFlags_CannotDelegateProtectedAccounts()
    {
        var manager = await TestWorkers.SignInAsync(api, Roles.Manager);
        await using var db = TestUsers.NewContext(api.ConnectionString);
        var roles = await db.Roles.Where(r => r.Name == Roles.Manager || r.Name == Roles.Administrator || r.Name == Roles.Employee).ToListAsync();
        var before = roles.ToDictionary(r => r.Id, r => r.AssignableByUserManagers);
        foreach (var role in roles) role.AssignableByUserManagers = true;
        await db.SaveChangesAsync();
        try
        {
            foreach (var role in roles)
            {
                var response = await api.PostAsync("/api/users", new { username = TestUsers.UniqueName(), password = TestUsers.DefaultPassword, role = role.Name }, manager.Token);
                Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
            }
            var offered = (await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/roles/assignable", manager.Token)))
                .EnumerateArray().Select(r => r.GetString()).ToArray();
            Assert.DoesNotContain(Roles.Manager, offered);
            Assert.DoesNotContain(Roles.Administrator, offered);
            Assert.DoesNotContain(Roles.Employee, offered);
        }
        finally
        {
            foreach (var role in roles) role.AssignableByUserManagers = before[role.Id];
            await db.SaveChangesAsync();
        }
    }
    [Fact]
    public async Task Managers_ResetAndDeactivateEmployeeLogins_ButCannotReassignOrDeleteThem()
    {
        var manager = await TestWorkers.SignInAsync(api, Roles.Manager);
        var employee = await TestUsers.CreateAsync(api.ConnectionString, role: Roles.Employee);
        var path = $"/api/users/{employee.Id}";

        var listed = (await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/users", manager.Token)))
            .EnumerateArray().Select(u => u.GetProperty("username").GetString()).ToArray();
        Assert.Contains(employee.Username, listed);
        var reset = await api.PostAsync($"{path}/reset-password", new { password = TestUsers.DefaultPassword + "x1" }, manager.Token);
        Assert.True(reset.IsSuccessStatusCode, reset.StatusCode.ToString());
        var off = await api.SendAsync(HttpMethod.Put, path, new { role = Roles.Employee, active = false }, manager.Token);
        Assert.Equal(HttpStatusCode.OK, off.StatusCode);
        var moved = await api.SendAsync(HttpMethod.Put, path, new { role = Roles.HR, active = true }, manager.Token);
        Assert.Equal(HttpStatusCode.Forbidden, moved.StatusCode);
        var deleted = await api.SendAsync(HttpMethod.Delete, path, null, manager.Token);
        Assert.Equal(HttpStatusCode.Forbidden, deleted.StatusCode);
    }

    [Fact]
    public async Task EditingLegacyRoleMetadata_DoesNotRestoreDeniedSalaryAccess()
    {
        var name = "Legacy " + Guid.NewGuid().ToString("N")[..20];
        await using var db = TestUsers.NewContext(api.ConnectionString);
        var role = new AccessRole { Name = name, Description = "Legacy role", AssignableByUserManagers = true,
            Permissions = [new() { PermissionKey = Permissions.Payroll.View }, new() { PermissionKey = Permissions.RolesAccess.Manage }, new() { PermissionKey = Permissions.Users.View }] };
        db.Roles.Add(role);
        await db.SaveChangesAsync();
        var user = await TestUsers.CreateAsync(api.ConnectionString, role: name);
        var token = await TestUsers.LoginAsync(api.Client, user.Username);
        var response = await api.SendAsync(HttpMethod.Put, $"/api/roles/{role.Id}", new { name, description = "Description only",
            permissions = role.Permissions.Select(p => p.PermissionKey).ToArray(), assignableByUserManagers = true }, token);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var saved = await TestWorkers.ReadJsonAsync(response);
        var keys = saved.GetProperty("permissions").EnumerateArray().Select(p => p.GetString()).ToArray();
        Assert.DoesNotContain(Permissions.Workers.PayView, keys);
        Assert.DoesNotContain(Permissions.Payroll.View, keys);
        Assert.Contains(Permissions.RolesAccess.Manage, keys);
    }
}
