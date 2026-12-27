using System.Net;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Tests.Helpers;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>Every endpoint says who may call it, so a new one cannot be left open to any signed-in user by accident.</summary>
public class EveryEndpointDeclaresAccessTests(AccessSnapshotFixture api) : IClassFixture<AccessSnapshotFixture>
{
    /// <summary>Endpoints that are open on purpose without a permission key: sign-in, health, phone notifications, self-service, the company name and logo.</summary>
    private static bool OpenOnPurpose(ControllerActionDescriptor action) => OpenOnPurpose(action.AttributeRouteInfo!.Template!)
        // Reading the company settings heads every screen; changing them needs a key.
        || (action.AttributeRouteInfo.Template == "api/settings/payroll" && action.ActionName == "GetPayroll");

    private static bool OpenOnPurpose(string template) =>
        template.StartsWith("api/auth/", StringComparison.Ordinal)
        || template == "api/health"
        || template == "api/branding/logo"                                                        // the sign-in page shows it
        || template.StartsWith("api/push/", StringComparison.Ordinal)
        || template.StartsWith("api/staff/me", StringComparison.Ordinal)
        || template.StartsWith("api/staff/punches/{id:long}/selfie", StringComparison.Ordinal)   // checked in the action: own, or staff attendance
        || template.StartsWith("api/finance/my/", StringComparison.Ordinal)                      // the per-user "can submit expenses" switch
        // Administrator role only, so that no custom role can be given it; the download checks its own cookie. endpoint-access.txt records who gets in.
        || template == "api/backups" || template.StartsWith("api/backups/", StringComparison.Ordinal);

    [Fact]
    public void EveryAction_RequiresAPermission_OrIsOpenOnPurpose()
    {
        var undeclared = api.Actions
            .Where(a => !a.EndpointMetadata.OfType<RequirePermissionAttribute>().Any())
            .Where(a => !OpenOnPurpose(a))
            .Select(a => a.DisplayName)
            .ToList();

        Assert.True(undeclared.Count == 0, "Add [RequirePermission] to:\n" + string.Join('\n', undeclared));
        Assert.DoesNotContain(api.Actions, a => OpenOnPurpose(a)
            && a.EndpointMetadata.OfType<RequirePermissionAttribute>().Any());
        Assert.All(api.Actions.SelectMany(a => a.EndpointMetadata.OfType<RequirePermissionAttribute>()), attribute =>
        {
            var keys = attribute.Policy![RequirePermissionAttribute.PolicyPrefix.Length..].Split('|');
            Assert.All(keys, key => Assert.Contains(key, Permissions.All.Select(p => p.Key)));
        });
    }
}

/// <summary>Access follows the role's keys in the database, not the role's name.</summary>
public class PermissionEnforcementTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private async Task<string> SignInAsync(string role) => (await TestWorkers.SignInAsync(api, role)).Token;

    /// <summary>Changes a role's keys for the length of one test.</summary>
    private async Task<IAsyncDisposable> WithRoleAsync(string role, string[]? add = null, string[]? remove = null)
    {
        await using var db = TestUsers.NewContext(api.ConnectionString);
        var stored = await db.Roles.Include(r => r.Permissions).SingleAsync(r => r.Name == role);
        var original = stored.Permissions.Select(p => p.PermissionKey).ToList();
        stored.Permissions.RemoveAll(p => remove?.Contains(p.PermissionKey) == true);
        foreach (var key in add ?? [])
            stored.Permissions.Add(new AccessRolePermission { RoleId = stored.Id, PermissionKey = key });
        await db.SaveChangesAsync();
        return new Restore(api.ConnectionString, stored.Id, original);
    }

    private sealed class Restore(string connectionString, int roleId, List<string> keys) : IAsyncDisposable
    {
        public async ValueTask DisposeAsync()
        {
            await using var db = TestUsers.NewContext(connectionString);
            await db.RolePermissions.Where(p => p.RoleId == roleId).ExecuteDeleteAsync();
            db.RolePermissions.AddRange(keys.Select(k => new AccessRolePermission { RoleId = roleId, PermissionKey = k }));
            await db.SaveChangesAsync();
        }
    }

    [Fact]
    public async Task ARoleChange_AppliesToASignInAlreadyMade()
    {
        var token = await SignInAsync(Roles.Supervisor);
        Assert.Equal(HttpStatusCode.OK, (await api.GetAsync("/api/workers", token)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.GetAsync("/api/invoices", token)).StatusCode);

        await using (await WithRoleAsync(Roles.Supervisor, add: [Permissions.Invoices.View], remove: [Permissions.Workers.View]))
        {
            Assert.Equal(HttpStatusCode.Forbidden, (await api.GetAsync("/api/workers", token)).StatusCode);
            Assert.Equal(HttpStatusCode.OK, (await api.GetAsync("/api/invoices", token)).StatusCode);
        }
    }

    [Fact]
    public async Task PayIsHidden_FromARoleWithoutThePayKey()
    {
        await TestWorkers.CreateAsync(api.ConnectionString, fullName: "Paid Person", hourlyRate: 12m);
        var token = await SignInAsync(Roles.HR);
        Assert.Contains("\"hourlyRate\":12", await (await api.GetAsync("/api/workers", token)).Content.ReadAsStringAsync());

        await using (await WithRoleAsync(Roles.HR, remove: [Permissions.Workers.PayView]))
            Assert.DoesNotContain("\"hourlyRate\":12", await (await api.GetAsync("/api/workers", token)).Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task AFileDownload_NeedsTheExportKey_AsWellAsTheViewKey()
    {
        var token = await SignInAsync(Roles.HR);
        const string report = "/api/finance/reports/summary?from=2024-01-01&to=2024-01-31";

        await using (await WithRoleAsync(Roles.HR, remove: [Permissions.Finance.ReportsExport]))
        {
            Assert.Equal(HttpStatusCode.OK, (await api.GetAsync(report, token)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await api.GetAsync(report + "&format=csv", token)).StatusCode);
        }

        Assert.Equal(HttpStatusCode.OK, (await api.GetAsync(report + "&format=csv", token)).StatusCode);
    }

    [Fact]
    public async Task PettyCashAlone_ReachesPettyCashAccounts_AndNoOthers()
    {
        var bank = (await TestFinance.AddAccountAsync(api.ConnectionString, openingDate: new DateOnly(2020, 1, 1))).Id;
        var token = await SignInAsync(Roles.Supervisor);

        await using (await WithRoleAsync(Roles.Supervisor, add: [Permissions.Finance.PettyCashManage]))
        {
            // Past the permission check, then refused for the missing details.
            Assert.Equal(HttpStatusCode.BadRequest, (await api.PostAsync("/api/finance/accounts", new { kind = "Custody" }, token)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await api.PostAsync("/api/finance/accounts", new { kind = "Bank" }, token)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden,
                (await api.PostAsync("/api/finance/transfers", new { fromAccountId = bank, toAccountId = bank, amount = 1m }, token)).StatusCode);
        }
    }

    [Fact]
    public async Task ImportingExpenses_DoesNotAllowImportingIncome()
    {
        var token = await SignInAsync(Roles.Supervisor);

        await using (await WithRoleAsync(Roles.Supervisor, add: [Permissions.Finance.ExpensesImport]))
        {
            async Task<HttpStatusCode> ImportAsync(string kind)
            {
                var request = new HttpRequestMessage(HttpMethod.Post, $"/api/finance/import/{kind}")
                {
                    Content = new MultipartFormDataContent { { new StringContent("1"), "unused" } },
                };
                request.Headers.Authorization = new("Bearer", token);
                return (await api.Client.SendAsync(request)).StatusCode;
            }

            Assert.Equal(HttpStatusCode.BadRequest, await ImportAsync("expenses"));
            Assert.Equal(HttpStatusCode.Forbidden, await ImportAsync("income"));
        }
    }
}
