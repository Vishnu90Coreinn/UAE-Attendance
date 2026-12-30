using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text.RegularExpressions;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Tests.Helpers;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>
/// The permission list, and the built-in roles the migration inserts. The roles must start with the access the fixed roles
/// had, so each key is checked against <c>endpoint-access.txt</c>, the record of what the server allows.
/// </summary>
public class RoleSeedTests(TestDatabase database) : IClassFixture<TestDatabase>
{
    /// <summary>For each key, one endpoint that only that key's holders can call.</summary>
    private static readonly Dictionary<string, string> EndpointFor = new()
    {
        ["audit.view"] = "GET /api/audit",
        ["audit.export"] = "GET /api/audit/export",
        ["dashboard.view"] = "GET /api/staff/dashboard",
        ["workers.view"] = "GET /api/workers",
        ["workers.export"] = "GET /api/workers/{id}/profile/pdf",
        ["workers.create"] = "POST /api/workers",
        ["workers.edit"] = "PUT /api/workers/{id}",
        ["workers.deactivate"] = "POST /api/workers/{id}/deactivate",
        ["workers.delete"] = "DELETE /api/workers/{id}",
        ["workers.login.link"] = "POST /api/staff/employees/{workerId}/login (link existing)",
        ["workers.login.manage"] = "POST /api/staff/employees/{workerId}/login",
        ["attendance.view"] = "GET /api/attendance",
        ["attendance.edit"] = "PUT /api/attendance/{date}",
        ["attendance.approve"] = "POST /api/attendance/{date}/approve",
        ["attendance.export"] = "GET /api/attendance/export/{format}",
        ["leave.view"] = "GET /api/leave",
        ["leave.create"] = "POST /api/leave",
        ["leave.approve"] = "POST /api/leave/{id}/approve",
        ["leave.export"] = "GET /api/leave/export/{format}",
        ["payroll.view"] = "GET /api/payroll",
        ["payroll.export"] = "GET /api/payroll/pdf",
        ["payroll.pay"] = "POST /api/salaries",
        ["payroll.finalise"] = "POST /api/payroll/{month}/finalise",
        ["deductions.view"] = "GET /api/deductions",
        ["deductions.add"] = "POST /api/deductions/{month}/additions",
        ["deductions.edit"] = "PUT /api/deductions/{month}",
        ["deductions.types"] = "POST /api/deduction-types",
        ["deductions.advances"] = "POST /api/advances",
        ["deductions.advances.cancel"] = "POST /api/advances/{entryId}/void",
        ["deductions.approve"] = "POST /api/deduction-requests/{id}/approve",
        ["staffAttendance.view"] = "GET /api/staff/attendance",
        ["staffAttendance.edit"] = "POST /api/staff/punches",
        ["staffAttendance.remove"] = "POST /api/staff/punches/{id}/void",
        ["staffAttendance.export"] = "GET /api/staff/report/export/{format}",
        ["staffLeave.view"] = "GET /api/staff/leave",
        ["staffLeave.approve"] = "POST /api/staff/leave/{id}/approve",
        ["staffLeave.types"] = "POST /api/staff/leave-types",
        ["staffLeave.export"] = "GET /api/staff/leave/export/{format}",
        ["staffPayroll.view"] = "GET /api/staff/payroll",
        ["staffPayroll.export"] = "GET /api/staff/payroll/export/{format}",
        ["staffPayroll.payslip"] = "GET /api/staff/payroll/payslip",
        ["staffPayroll.finalise"] = "POST /api/staff/payroll/finalise",
        ["invoices.view"] = "GET /api/invoices",
        ["invoices.export"] = "GET /api/invoices/export",
        ["invoices.create"] = "POST /api/invoices",
        ["invoices.edit"] = "PUT /api/invoices/{id}",
        ["invoices.delete"] = "DELETE /api/invoices/{id}",
        ["invoices.issue"] = "POST /api/invoices/{id}/issue",
        ["invoices.cancel"] = "POST /api/invoices/{id}/cancel",
        ["invoices.payment.add"] = "POST /api/invoices/{id}/payments",
        ["invoices.payment.remove"] = "DELETE /api/invoices/{id}/payments/{paymentId}",
        ["invoices.clients"] = "POST /api/invoice-clients",
        ["letters.view"] = "GET /api/letters",
        ["letters.request"] = "POST /api/certificate-requests",
        ["letters.approve"] = "POST /api/certificate-requests/{id}/approve",
        ["letters.download"] = "GET /api/letters/{id}/pdf",
        ["progress.view"] = "GET /api/site-projects",
        ["progress.export"] = "GET /api/site-progress/{projectId}/pdf",
        ["progress.edit"] = "PUT /api/site-progress/{projectId}",
        ["progress.projects"] = "POST /api/site-projects",
        ["progress.delete"] = "DELETE /api/site-progress/{projectId}/{date}",
        ["claims.view"] = "GET /api/progress-lpos",
        ["claims.export"] = "GET /api/progress-claims/{id}/pdf",
        ["claims.edit"] = "POST /api/progress-claims",
        ["claims.submit"] = "POST /api/progress-claims/{id}/submit",
        ["claims.reopen"] = "POST /api/progress-claims/{id}/reopen",
        ["claims.delete"] = "DELETE /api/progress-claims/{id}",
        ["claims.certify"] = "POST /api/progress-claims/{id}/certify",
        ["claims.invoice"] = "POST /api/progress-claims/{id}/tax-invoice",
        ["claims.lpos.add"] = "POST /api/progress-lpos",
        ["claims.lpos"] = "PUT /api/progress-lpos/{id}",
        ["claims.lpos.delete"] = "DELETE /api/progress-lpos/{id}",
        ["finance.overview.view"] = "GET /api/finance/dashboard",
        ["finance.accounts.view"] = "GET /api/finance/accounts",
        ["finance.accounts.manage"] = "POST /api/finance/accounts",
        ["finance.accounts.transfer"] = "POST /api/finance/transfers",
        ["finance.expenses.view"] = "GET /api/finance/expenses",
        ["finance.expenses.create"] = "POST /api/finance/expenses",
        ["finance.expenses.edit"] = "PUT /api/finance/expenses/{id}",
        ["finance.expenses.void"] = "POST /api/finance/expenses/{id}/void",
        ["finance.expenses.approve"] = "POST /api/finance/expenses/{id}/approve",
        ["finance.expenses.import"] = "POST /api/finance/import/{kind}",
        ["finance.income.view"] = "GET /api/finance/income",
        ["finance.income.create"] = "POST /api/finance/income",
        ["finance.income.edit"] = "PUT /api/finance/income/{id}",
        ["finance.income.void"] = "POST /api/finance/income/{id}/void",
        ["finance.income.import"] = "POST /api/finance/import/{kind}",
        ["finance.bills.view"] = "GET /api/finance/bills",
        ["finance.bills.create"] = "POST /api/finance/bills",
        ["finance.bills.pay"] = "POST /api/finance/bills/{id}/pay",
        ["finance.bills.void"] = "POST /api/finance/bills/{id}/void",
        // Petty cash has no endpoints of its own: it is accounts and transfers.
        ["finance.pettyCash.view"] = "GET /api/finance/accounts",
        ["finance.pettyCash.manage"] = "POST /api/finance/transfers",
        ["finance.cheques.view"] = "GET /api/finance/cheques",
        ["finance.cheques.add"] = "POST /api/finance/cheques",
        ["finance.cheques.edit"] = "PUT /api/finance/cheques/{id}",
        ["finance.cheques.status"] = "POST /api/finance/cheques/{id}/status",
        ["finance.statements.view"] = "GET /api/finance/statements",
        ["finance.statements.upload"] = "POST /api/finance/statements",
        ["finance.statements.export"] = "GET /api/finance/statements/{id}/download",
        ["finance.statements.delete"] = "DELETE /api/finance/statements/{id}",
        ["finance.vouchers.view"] = "GET /api/finance/vouchers",
        ["finance.vouchers.edit"] = "PUT /api/finance/vouchers/{id}",
        ["finance.payees.view"] = "GET /api/finance/payees",
        ["finance.payees.manage"] = "POST /api/finance/payees",
        ["finance.monthlyExpense.view"] = "GET /api/finance/monthly-expense/{month}",
        ["finance.monthlyExpense.edit"] = "PUT /api/finance/monthly-expense/{month}",
        ["finance.partners.view"] = "GET /api/finance/partners",
        ["finance.partners.manage"] = "POST /api/finance/partners",
        ["finance.partners.capital"] = "POST /api/finance/capital/contributions",
        ["finance.vat.view"] = "GET /api/finance/reports/vat",
        ["finance.vat.export"] = "GET /api/finance/reports/vat",
        ["finance.books.view"] = "GET /api/finance/ledger/trial-balance",
        ["finance.books.export"] = "GET /api/finance/ledger/trial-balance",
        ["finance.books.journals"] = "POST /api/finance/ledger/journals",
        ["finance.books.recurring"] = "POST /api/finance/ledger/recurring",
        ["finance.books.chart"] = "POST /api/finance/ledger/accounts",
        ["finance.books.closeYear"] = "POST /api/finance/ledger/years/{year}/close",
        ["finance.books.approveYear"] = "POST /api/finance/ledger/years/{year}/approval/approve",
        ["finance.books.admin"] = "POST /api/finance/ledger/rebuild",
        ["finance.reports.view"] = "GET /api/finance/reports/summary",
        ["finance.reports.export"] = "GET /api/finance/reports/summary",
        ["finance.setup.categories"] = "POST /api/finance/categories",
        ["finance.setup.taxPeriod"] = "PUT /api/finance/tax-period",
        ["finance.setup.monthLock"] = "POST /api/finance/month-locks/{month}/lock",
        ["finance.setup.staff"] = "PUT /api/finance/submitters/{userId}",
        ["finance.setup.numbering"] = "PUT /api/finance/vouchers/settings",
        ["users.view"] = "GET /api/users",
        ["users.manage"] = "POST /api/users",
        ["roles.manage"] = "POST /api/roles",
        ["settings.company"] = "PUT /api/settings/payroll",
        ["settings.documents"] = "PUT /api/documents/settings",
        ["settings.staff"] = "PUT /api/staff/settings",
    };

    /// <summary>Keys no endpoint can show: they depend on the record or the fields, or guard something not built yet.</summary>
    private static readonly string[] NotVisibleFromEndpoints =
    [
        "workers.pay.view", "workers.pay.edit",                                   // fields hidden or locked
        "leave.delete", "deductions.own", "progress.lock",                        // depend on the record
        "progress.apartments",                                                    // checked when the report is saved, by what changed
        "letters.prepareOwn", "letters.prepareAll", "letters.prepareEmployee",    // depend on whose request it is
        "settings.view",                                                          // settings reads are open to other screens
    ];

    [Fact]
    public void Catalogue_ListsEveryConstantOnce()
    {
        var constants = typeof(Permissions).GetNestedTypes()
            .SelectMany(t => t.GetFields(BindingFlags.Public | BindingFlags.Static))
            .Select(f => (string)f.GetRawConstantValue()!)
            .Order(StringComparer.Ordinal).ToList();

        Assert.Equal(constants, Permissions.All.Select(p => p.Key).Order(StringComparer.Ordinal).ToList());
        Assert.Equal(constants.Count, constants.Distinct().Count());
        Assert.All(constants, key => Assert.InRange(key.Length, 1, 60));
    }

    [Fact]
    public void EveryKey_IsEitherCheckedAgainstAnEndpoint_OrListedAsNotVisible()
    {
        var accounted = EndpointFor.Keys.Concat(NotVisibleFromEndpoints).Order(StringComparer.Ordinal).ToList();

        Assert.Equal(Permissions.All.Select(p => p.Key).Order(StringComparer.Ordinal).ToList(), accounted);
    }

    [Fact]
    public async Task Migration_InsertsARoleForEveryFixedRole_AndOnlyKnownKeys()
    {
        var roles = await RolesAsync();

        Assert.Equal(Roles.All.Order(), roles.Select(r => r.Name).Order());
        Assert.Equal([Roles.Administrator, Roles.Employee], roles.Where(r => r.IsSystem).Select(r => r.Name).Order());
        Assert.Equal(new[] { Roles.HR, Roles.Supervisor, Roles.Viewer }.Order(),
            roles.Where(r => r.AssignableByUserManagers).Select(r => r.Name).Order());
        // The Administrator holds every key without rows; an Employee has only self-service, which needs none.
        Assert.Empty(roles.Single(r => r.Name == Roles.Administrator).Permissions);
        Assert.Empty(roles.Single(r => r.Name == Roles.Employee).Permissions);
        var known = Permissions.All.Select(p => p.Key).ToHashSet();
        Assert.All(roles.SelectMany(r => r.Permissions), p => Assert.Contains(p.PermissionKey, known));
    }

    [Theory]
    [InlineData(Roles.Manager, "Manager")]
    [InlineData(Roles.Supervisor, "Supervisor")]
    [InlineData(Roles.HR, "HR")]
    [InlineData(Roles.Viewer, "Partner")]
    public async Task SeededRole_HoldsAKeyExactlyWhenTheServerAllowsItsEndpoint(string role, string column)
    {
        var held = (await RolesAsync()).Single(r => r.Name == role).Permissions.Select(p => p.PermissionKey).ToHashSet();
        var allowed = RecordedAccess(column);

        var wrong = EndpointFor
            .Where(pair => held.Contains(pair.Key) != allowed[pair.Value])
            .Select(pair => $"{pair.Key}: role {(held.Contains(pair.Key) ? "has" : "lacks")} it, but {pair.Value} is {(allowed[pair.Value] ? "allowed" : "refused")}")
            .ToList();

        Assert.True(wrong.Count == 0, string.Join('\n', wrong));
    }

    /// <summary>The web app's tests give their users these keys, so the file has to say what the migration really inserts.</summary>
    [Fact]
    public async Task SharedFileForTheWebTests_MatchesTheSeededRoles()
    {
        var shared = System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, string[]>>(
            await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "role-permissions.json")))!;
        var roles = await RolesAsync();

        Assert.Equal(Roles.All.Order(), shared.Keys.Order());
        Assert.All(roles, role => Assert.Equal(
            (role.Name == Roles.Administrator ? Permissions.All.Select(p => p.Key) : role.Permissions.Select(p => p.PermissionKey)).Order(StringComparer.Ordinal),
            shared[role.Name].Order(StringComparer.Ordinal)));
    }

    private async Task<List<AccessRole>> RolesAsync()
    {
        await using var db = TestUsers.NewContext(database.ConnectionString);
        return await db.Roles.AsNoTracking().Include(r => r.Permissions).ToListAsync();
    }

    private static Dictionary<string, bool> RecordedAccess(string column, [CallerFilePath] string thisFile = "")
    {
        var lines = File.ReadAllLines(Path.Combine(Path.GetDirectoryName(thisFile)!, "endpoint-access.txt"));
        var index = Regex.Split(lines[0], @"\s{2,}").ToList().IndexOf(column);
        Assert.True(index > 0, $"No column {column}.");
        return lines.Skip(1).Where(l => l.Length > 0).Select(l => Regex.Split(l, @"\s{2,}")).ToDictionary(c => c[0], c => c[index] == "yes");
    }
}
