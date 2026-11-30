using System.Net;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Tests.Helpers;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>Paying a finalised payroll. Each test has its own past month, since finalising covers everyone in it.</summary>
public class SalaryPaymentTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private static readonly DateOnly Open = new(2015, 1, 1);

    private async Task<string> TokenAsync(string role = Roles.Manager) => (await TestWorkers.SignInAsync(api, role)).Token;

    private async Task<int> WorkerAsync(string name = "Pay Person", bool wps = false)
    {
        var id = (await TestWorkers.CreateAsync(api.ConnectionString, fullName: name, hourlyRate: 10m)).Id;
        await using var db = TestUsers.NewContext(api.ConnectionString);
        var worker = await db.Workers.SingleAsync(w => w.Id == id);
        worker.JoinDate = Open;
        worker.WpsRegistered = wps;
        await db.SaveChangesAsync();
        return id;
    }

    private async Task<(int Bank, int Cash)> AccountsAsync() =>
        ((await TestFinance.AddAccountAsync(api.ConnectionString, opening: 100000m, openingDate: Open)).Id,
         (await TestFinance.AddAccountAsync(api.ConnectionString, opening: 100000m, openingDate: Open, kind: FinAccountKinds.Cash)).Id);

    private async Task FinaliseSiteAsync(string token, string month)
    {
        var report = await TestWorkers.ReadJsonAsync(await api.GetAsync($"/api/payroll?month={month}", token));
        var response = await api.PostAsync($"/api/payroll/{month}/finalise", new { revision = report.GetProperty("revision").GetString() }, token);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private async Task<Dictionary<int, JsonElement>> LinesAsync(string token, string month, string category = "Worker")
    {
        var body = await TestWorkers.ReadJsonAsync(await api.GetAsync($"/api/salaries?month={month}&category={category}", token));
        return body.GetProperty("lines").EnumerateArray().ToDictionary(l => l.GetProperty("workerId").GetInt32());
    }

    private Task<HttpResponseMessage> PayAsync(string token, string month, int? bank, int? cash, string category, params (int Worker, string Method)[] rows) =>
        api.PostAsync("/api/salaries", new
        {
            month, category, date = TestFinance.Today.ToString("yyyy-MM-dd"), bankAccountId = bank, cashAccountId = cash,
            rows = rows.Select(r => new { workerId = r.Worker, method = r.Method }),
        }, token);

    private static decimal Net(Dictionary<int, JsonElement> lines, int worker) => lines[worker].GetProperty("netPay").GetDecimal();

    [Fact]
    public async Task Paying_MakesOneBankExpense_OneCashExpenseEach_AndClearsTheAdvanceInTheBooks()
    {
        var token = await TokenAsync();
        var (bank, cash) = await AccountsAsync();
        var first = await WorkerAsync("Bank One", wps: true);
        var second = await WorkerAsync("Bank Two", wps: true);
        var third = await WorkerAsync("Cash Three");
        var advance = await api.PostAsync("/api/advances", new { date = "2019-01-02", rows = new[] { new { workerId = third, accountId = cash, amount = 100m } } }, token);
        Assert.Equal(HttpStatusCode.Created, advance.StatusCode);

        Assert.Equal(HttpStatusCode.Conflict, (await PayAsync(token, "2019-01", bank, cash, "Worker", (first, "Bank"))).StatusCode);   // not finalised yet
        await FinaliseSiteAsync(token, "2019-01");
        var due = await LinesAsync(token, "2019-01");
        Assert.Equal("Bank", due[first].GetProperty("defaultMethod").GetString());
        Assert.Equal("Cash", due[third].GetProperty("defaultMethod").GetString());
        Assert.Equal(100m, due[third].GetProperty("advanceRecovered").GetDecimal());

        var paid = await PayAsync(token, "2019-01", bank, cash, "Worker", (first, "Bank"), (second, "Bank"), (third, "Cash"));
        Assert.Equal(HttpStatusCode.Created, paid.StatusCode);
        Assert.Equal(2, (await TestWorkers.ReadJsonAsync(paid)).GetProperty("entryIds").GetArrayLength());

        var after = await LinesAsync(token, "2019-01");
        var bankPaid = after[first].GetProperty("paid");
        Assert.Equal(bankPaid.GetProperty("entryId").GetInt32(), after[second].GetProperty("paid").GetProperty("entryId").GetInt32());
        var cashPaid = after[third].GetProperty("paid");
        Assert.NotEqual(bankPaid.GetProperty("entryId").GetInt32(), cashPaid.GetProperty("entryId").GetInt32());
        Assert.StartsWith("PV-", cashPaid.GetProperty("voucherCode").GetString());

        var entry = await TestWorkers.ReadJsonAsync(await api.GetAsync($"/api/finance/expenses/{bankPaid.GetProperty("entryId").GetInt32()}", token));
        Assert.Equal(Net(due, first) + Net(due, second), entry.GetProperty("amount").GetDecimal());
        Assert.Equal(4, entry.GetProperty("categoryId").GetInt32());
        Assert.True(entry.GetProperty("isSalary").GetBoolean());

        await using var db = TestUsers.NewContext(api.ConnectionString);
        var paymentId = cashPaid.GetProperty("paymentId").GetInt32();
        var journal = await db.Journals.Include(j => j.Lines).SingleAsync(j => j.SourceType == JournalSources.SalaryAdvance && j.SourceId == paymentId);
        var advanceAccount = (await db.FinCategories.SingleAsync(c => c.Id == 3)).LedgerAccountId;
        Assert.Equal(100m, journal.Lines.Single(l => l.LedgerAccountId == advanceAccount).Credit);

        // Once only.
        Assert.Equal(HttpStatusCode.Conflict, (await PayAsync(token, "2019-01", bank, cash, "Worker", (first, "Bank"))).StatusCode);
    }

    [Fact]
    public async Task APaymentIsTakenBackOnlyHere_AndThenTheMonthCanBeReopened()
    {
        var token = await TokenAsync();
        var (bank, cash) = await AccountsAsync();
        var worker = await WorkerAsync();
        var other = await WorkerAsync();
        await api.PostAsync("/api/advances", new { date = "2019-02-02", rows = new[] { new { workerId = worker, accountId = cash, amount = 50m } } }, token);
        await FinaliseSiteAsync(token, "2019-02");
        Assert.Equal(HttpStatusCode.Created, (await PayAsync(token, "2019-02", bank, cash, "Worker", (worker, "Bank"), (other, "Bank"))).StatusCode);
        var paid = (await LinesAsync(token, "2019-02"))[worker].GetProperty("paid");
        var entryId = paid.GetProperty("entryId").GetInt32();
        var paymentId = paid.GetProperty("paymentId").GetInt32();

        Assert.Equal(HttpStatusCode.Conflict, (await api.PostAsync($"/api/finance/expenses/{entryId}/void", new { reason = "x" }, token)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await api.SendAsync(HttpMethod.Delete, "/api/payroll/2019-02/finalise", new { reason = "Fix" }, token)).StatusCode);

        var voided = await api.PostAsync($"/api/salaries/{paymentId}/void", new { reason = "Wrong account" }, token);
        Assert.Equal(HttpStatusCode.OK, voided.StatusCode);
        Assert.Equal(2, (await TestWorkers.ReadJsonAsync(voided)).GetProperty("people").GetInt32());   // the bank transfer paid both
        var lines = await LinesAsync(token, "2019-02");
        Assert.Equal(JsonValueKind.Null, lines[worker].GetProperty("paid").ValueKind);
        Assert.Equal(JsonValueKind.Null, lines[other].GetProperty("paid").ValueKind);
        await using (var db = TestUsers.NewContext(api.ConnectionString))
            Assert.True(await db.Journals.AnyAsync(j => j.SourceType == JournalSources.SalaryAdvance && j.SourceId == paymentId && j.Part == "Reversal"));

        Assert.Equal(HttpStatusCode.OK, (await api.SendAsync(HttpMethod.Delete, "/api/payroll/2019-02/finalise", new { reason = "Fix" }, token)).StatusCode);
    }

    [Fact]
    public async Task TheWrongKindOfAccount_OrAnyRefusal_PaysNoOne()
    {
        var token = await TokenAsync();
        var (bank, cash) = await AccountsAsync();
        var worker = await WorkerAsync();
        await FinaliseSiteAsync(token, "2019-03");

        Assert.Equal(HttpStatusCode.BadRequest, (await PayAsync(token, "2019-03", cash, cash, "Worker", (worker, "Bank"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await PayAsync(token, "2019-03", bank, bank, "Worker", (worker, "Cash"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await PayAsync(token, "2019-03", bank, cash, "Worker", (999999, "Cash"))).StatusCode);
        Assert.Equal(JsonValueKind.Null, (await LinesAsync(token, "2019-03"))[worker].GetProperty("paid").ValueKind);

        var supervisor = await TokenAsync(Roles.Supervisor);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.GetAsync("/api/salaries?month=2019-03&category=Worker", supervisor)).StatusCode);
        var partner = await TokenAsync(Roles.Viewer);
        Assert.Equal(HttpStatusCode.OK, (await api.GetAsync("/api/salaries?month=2019-03&category=Worker", partner)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PayAsync(partner, "2019-03", bank, cash, "Worker", (worker, "Cash"))).StatusCode);
    }

    [Fact]
    public async Task OfficePayroll_IsFrozenWhenFinalised_LocksItsDeductions_AndCanThenBePaid()
    {
        var token = await TokenAsync();
        var (bank, cash) = await AccountsAsync();
        var employee = await WorkerAsync("Office Person");
        await using (var db = TestUsers.NewContext(api.ConnectionString))
        {
            var row = await db.Workers.SingleAsync(w => w.Id == employee);
            row.Category = WorkerCategories.Employee;
            row.MonthlySalary = 3000m;
            await db.SaveChangesAsync();
        }

        Task<HttpResponseMessage> Deduct(decimal amount) => api.SendAsync(HttpMethod.Put, "/api/deductions/2019-04",
            new { workers = new[] { new { workerId = employee, entries = new[] { new { deductionTypeId = 2, amount, note = "Fine" } } } } }, token);
        async Task<JsonElement> RowAsync() => (await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/staff/payroll?month=2019-04", token)))
            .GetProperty("rows").EnumerateArray().Single(r => r.GetProperty("workerId").GetInt32() == employee);

        // More than the pay: shown, and the month cannot be finalised with it.
        Assert.Equal(HttpStatusCode.OK, (await Deduct(99999m)).StatusCode);
        Assert.True((await RowAsync()).GetProperty("uncovered").GetDecimal() > 0m);
        Assert.Equal(HttpStatusCode.Conflict, (await api.PostAsync("/api/staff/payroll/finalise?month=2019-04", new { }, token)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await Deduct(100m)).StatusCode);
        var finalised = await api.PostAsync("/api/staff/payroll/finalise?month=2019-04", new { }, token);
        Assert.Equal(HttpStatusCode.OK, finalised.StatusCode);
        var net = (await RowAsync()).GetProperty("netSalary").GetDecimal();

        await using (var db = TestUsers.NewContext(api.ConnectionString))
        {
            (await db.Workers.SingleAsync(w => w.Id == employee)).MonthlySalary = 9000m;
            await db.SaveChangesAsync();
        }

        Assert.Equal(net, (await RowAsync()).GetProperty("netSalary").GetDecimal());
        Assert.Equal(HttpStatusCode.Conflict, (await Deduct(50m)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await api.PostAsync("/api/advances", new { date = "2019-04-02", rows = new[] { new { workerId = employee, accountId = cash, amount = 10m } } }, token)).StatusCode);

        var hr = await TokenAsync(Roles.HR);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.PostAsync("/api/staff/payroll/finalise?month=2019-05", new { }, hr)).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await PayAsync(hr, "2019-04", bank, cash, "Employee", (employee, "Bank"))).StatusCode);
        Assert.Equal(net, (await LinesAsync(token, "2019-04", "Employee"))[employee].GetProperty("paid").GetProperty("amount").GetDecimal());
        Assert.Equal(HttpStatusCode.Conflict, (await api.SendAsync(HttpMethod.Delete, "/api/staff/payroll/finalise?month=2019-04", new { reason = "Fix" }, token)).StatusCode);
    }
}
