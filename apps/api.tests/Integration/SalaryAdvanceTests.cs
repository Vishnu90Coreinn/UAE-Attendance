using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Tests.Helpers;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>A salary advance is one save: an expense with its voucher, and the month's Advance / Loan deduction. Each test has its own worker.</summary>
public class SalaryAdvanceTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private static readonly DateOnly Open = new(2020, 1, 1);

    private async Task<string> TokenAsync(string role = Roles.Manager) => (await TestWorkers.SignInAsync(api, role)).Token;

    private async Task<(int Worker, int Account)> SetupAsync() =>
        ((await TestWorkers.CreateAsync(api.ConnectionString, fullName: "Advance Person", hourlyRate: 10m)).Id,
         (await TestFinance.AddAccountAsync(api.ConnectionString, openingDate: Open)).Id);

    private Task<HttpResponseMessage> GiveAsync(string token, int workerId, int? accountId, decimal amount, DateOnly date, string? note = null) =>
        api.PostAsync("/api/advances", new { date = date.ToString("yyyy-MM-dd"), note, rows = new[] { new { workerId, accountId, amount } } }, token);

    private async Task<int> GivenAsync(string token, int workerId, int accountId, decimal amount, DateOnly date)
    {
        var response = await GiveAsync(token, workerId, accountId, amount, date);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await TestWorkers.ReadJsonAsync(response)).GetProperty("entries")[0].GetProperty("entryId").GetInt32();
    }

    private static string Month(DateOnly date) => date.ToString("yyyy-MM");

    private async Task<JsonElement> DeductionsOfAsync(string token, int workerId, DateOnly date)
    {
        var body = await TestWorkers.ReadJsonAsync(await api.GetAsync($"/api/deductions?month={Month(date)}", token));
        return body.GetProperty("workers").EnumerateArray().Single(w => w.GetProperty("workerId").GetInt32() == workerId);
    }

    private Task<HttpResponseMessage> TypeAsync(string token, int workerId, DateOnly date, params (int Type, decimal Amount, string Note)[] entries) =>
        api.SendAsync(HttpMethod.Put, $"/api/deductions/{Month(date)}",
            new { workers = new[] { new { workerId, entries = entries.Select(e => new { deductionTypeId = e.Type, amount = e.Amount, note = e.Note }) } } }, token);

    private Task<HttpResponseMessage> VoidAsync(string token, int entryId, string reason = "Typed wrongly") =>
        api.PostAsync($"/api/advances/{entryId}/void", new { reason }, token);

    [Fact]
    public async Task Giving_RecordsTheExpense_TheVoucher_AndTheDeduction_WithoutAReceipt()
    {
        var token = await TokenAsync();
        var (worker, account) = await SetupAsync();
        var date = new DateOnly(2021, 3, 2);

        var response = await GiveAsync(token, worker, account, 500m, date, "Rent");
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var id = (await TestWorkers.ReadJsonAsync(response)).GetProperty("entries")[0].GetProperty("entryId").GetInt32();

        var expense = await TestWorkers.ReadJsonAsync(await api.GetAsync($"/api/finance/expenses/{id}", token));
        Assert.Equal(3, expense.GetProperty("categoryId").GetInt32());
        Assert.Equal("Advance Person", expense.GetProperty("party").GetString());
        Assert.Equal(500m, expense.GetProperty("amount").GetDecimal());
        Assert.Equal(worker, expense.GetProperty("advanceWorkerId").GetInt32());
        Assert.Equal("Salary advance for March 2021: Rent", expense.GetProperty("notes").GetString());

        var month = await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/advances?month=2021-03", token));
        var advance = month.GetProperty("advances").EnumerateArray().Single(a => a.GetProperty("entryId").GetInt32() == id);
        Assert.StartsWith("PV-", advance.GetProperty("voucherCode").GetString());

        var row = await DeductionsOfAsync(token, worker, date);
        Assert.True(row.GetProperty("fromAdvances").GetBoolean());
        var entry = row.GetProperty("entries").EnumerateArray().Single();
        Assert.Equal(500m, entry.GetProperty("amount").GetDecimal());
        Assert.Equal("Salary advance 02 Mar", entry.GetProperty("note").GetString());
    }

    [Fact]
    public async Task SeveralAdvancesAreSummed_AndVoidingTakesEachBackOut()
    {
        var token = await TokenAsync();
        var (worker, account) = await SetupAsync();
        var date = new DateOnly(2021, 4, 1);
        var first = await GivenAsync(token, worker, account, 300m, date);
        var second = await GivenAsync(token, worker, account, 200m, date.AddDays(9));
        Assert.Equal(500m, (await DeductionsOfAsync(token, worker, date)).GetProperty("entries")[0].GetProperty("amount").GetDecimal());

        Assert.Equal(HttpStatusCode.OK, (await VoidAsync(token, first)).StatusCode);
        Assert.Equal(200m, (await DeductionsOfAsync(token, worker, date)).GetProperty("entries")[0].GetProperty("amount").GetDecimal());

        Assert.Equal(HttpStatusCode.OK, (await VoidAsync(token, second)).StatusCode);
        var row = await DeductionsOfAsync(token, worker, date);
        Assert.Empty(row.GetProperty("entries").EnumerateArray());
        Assert.False(row.GetProperty("fromAdvances").GetBoolean());
        await using var db = TestUsers.NewContext(api.ConnectionString);
        Assert.False(await db.FinVouchers.AnyAsync(v => (v.EntryId == first || v.EntryId == second) && v.VoidedUtc == null));
    }

    [Fact]
    public async Task AdvanceLoan_IsNeverTyped_AndAnOldFigureCanOnlyBeKeptOrRemoved()
    {
        var token = await TokenAsync();
        var (worker, account) = await SetupAsync();
        var date = new DateOnly(2021, 5, 3);
        Assert.Equal(HttpStatusCode.BadRequest, (await TypeAsync(token, worker, date, (1, 100m, "Typed"))).StatusCode);

        // A figure entered before advances had vouchers.
        await using (var db = TestUsers.NewContext(api.ConnectionString))
        {
            db.WorkerDeductions.Add(new WorkerDeduction { WorkerId = worker, Year = 2021, Month = 5, DeductionTypeId = 1, Amount = 100m, Note = "Old", UpdatedBy = "t", UpdatedUtc = DateTime.UtcNow });
            await db.SaveChangesAsync();
        }

        Assert.Equal(HttpStatusCode.OK, (await TypeAsync(token, worker, date, (1, 100m, "Old"), (2, 5m, "Fine"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await TypeAsync(token, worker, date, (1, 120m, "Old"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await GiveAsync(token, worker, account, 300m, date)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await TypeAsync(token, worker, date)).StatusCode);
        await GivenAsync(token, worker, account, 300m, date);
        Assert.Equal(HttpStatusCode.BadRequest, (await TypeAsync(token, worker, date, (1, 50m, "Over the top"))).StatusCode);

        // Saving other deductions, with or without the filled figure, leaves it alone.
        Assert.Equal(HttpStatusCode.OK, (await TypeAsync(token, worker, date, (2, 25m, "Uniform"))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await TypeAsync(token, worker, date, (1, 300m, "Salary advance 03 May"), (2, 30m, "Uniform"))).StatusCode);
        var amounts = (await DeductionsOfAsync(token, worker, date)).GetProperty("entries").EnumerateArray()
            .ToDictionary(e => e.GetProperty("deductionTypeId").GetInt32(), e => e.GetProperty("amount").GetDecimal());
        Assert.Equal(300m, amounts[1]);
        Assert.Equal(30m, amounts[2]);
    }

    [Fact]
    public async Task Hr_CannotGiveOrVoidTheirOwnAdvance_ButAManagerCan()
    {
        var manager = await TokenAsync();
        var (worker, account) = await SetupAsync();
        var user = await TestUsers.CreateAsync(api.ConnectionString, role: Roles.HR);
        await using (var db = TestUsers.NewContext(api.ConnectionString))
        {
            (await db.Workers.SingleAsync(w => w.Id == worker)).UserId = user.Id;
            await db.SaveChangesAsync();
        }
        var hr = await TestUsers.LoginAsync(api.Client, user.Username);
        var date = new DateOnly(2021, 12, 1);

        Assert.Equal(HttpStatusCode.BadRequest, (await GiveAsync(hr, worker, account, 100m, date)).StatusCode);

        var id = await GivenAsync(manager, worker, account, 100m, date);
        Assert.Equal(HttpStatusCode.Conflict, (await VoidAsync(hr, id)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await VoidAsync(manager, id)).StatusCode);
    }

    [Fact]
    public async Task ManyAtOnce_EachGetsItsOwnVoucher_AndOneBadLineSavesNothing()
    {
        var token = await TokenAsync();
        var (first, cash) = await SetupAsync();
        var (second, _) = await SetupAsync();
        var date = new DateOnly(2021, 11, 1);
        Task<HttpResponseMessage> Give(decimal secondAmount) => api.PostAsync("/api/advances", new
        {
            date = "2021-11-01",
            rows = new[] { new { workerId = first, accountId = cash, amount = 100m }, new { workerId = second, accountId = cash, amount = secondAmount } },
        }, token);

        var bad = await Give(0m);
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        Assert.True((await TestWorkers.ReadJsonAsync(bad)).GetProperty("errors").TryGetProperty("rows[1].amount", out _));
        Assert.Empty((await DeductionsOfAsync(token, first, date)).GetProperty("entries").EnumerateArray());

        var good = await Give(200m);
        Assert.Equal(HttpStatusCode.Created, good.StatusCode);
        Assert.Equal(2, (await TestWorkers.ReadJsonAsync(good)).GetProperty("entries").GetArrayLength());
        var month = await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/advances?month=2021-11", token));
        var codes = month.GetProperty("advances").EnumerateArray().Select(a => a.GetProperty("voucherCode").GetString()).ToList();
        Assert.Equal(2, codes.Distinct().Count());
        Assert.Equal(200m, (await DeductionsOfAsync(token, second, date)).GetProperty("entries")[0].GetProperty("amount").GetDecimal());
    }

    [Fact]
    public async Task AFinalisedMonthTakesNoNewAdvance_AndKeepsTheOnesItHas()
    {
        var token = await TokenAsync();
        var (worker, account) = await SetupAsync();
        var date = new DateOnly(2021, 6, 1);
        await api.SendAsync(HttpMethod.Put, "/api/attendance/2021-06-01", new[] { new { workerId = worker, status = "Present", basicHours = 8m, overtimeHours = 0m } }, token);
        await api.PostAsync("/api/attendance/2021-06-01/approve", new { }, token);
        var id = await GivenAsync(token, worker, account, 10m, date);

        var report = await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/payroll?month=2021-06", token));
        var finalised = await api.PostAsync("/api/payroll/2021-06/finalise", new { revision = report.GetProperty("revision").GetString() }, token);
        Assert.Equal(HttpStatusCode.OK, finalised.StatusCode);

        Assert.Equal(HttpStatusCode.Conflict, (await GiveAsync(token, worker, account, 5m, date)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await VoidAsync(token, id)).StatusCode);
    }

    [Fact]
    public async Task Finance_CannotVoidOrCorrectAnAdvanceOnItsOwn()
    {
        var token = await TokenAsync();
        var (worker, account) = await SetupAsync();
        var id = await GivenAsync(token, worker, account, 40m, new DateOnly(2021, 7, 1));

        var voided = await api.PostAsync($"/api/finance/expenses/{id}/void", new { reason = "x" }, token);

        Assert.Equal(HttpStatusCode.Conflict, voided.StatusCode);
        Assert.Contains("Deductions page", (await TestWorkers.ReadJsonAsync(voided)).GetProperty("title").GetString());
    }

    [Fact]
    public async Task ManagerAndHrGive_HrNeverToThemself_OthersCannot()
    {
        var (hrName, hr) = await TestWorkers.SignInAsync(api, Roles.HR);
        var (worker, account) = await SetupAsync();
        var (own, _) = await SetupAsync();
        await using (var db = TestUsers.NewContext(api.ConnectionString))
        {
            var userId = (await db.Users.SingleAsync(u => u.Username == hrName)).Id;
            (await db.Workers.SingleAsync(w => w.Id == own)).UserId = userId;
            await db.SaveChangesAsync();
        }

        var date = new DateOnly(2021, 8, 2);
        // HR has no approve key: the advance waits for a manager instead of being given.
        var asked = await GiveAsync(hr, worker, account, 15m, date);
        Assert.Equal(HttpStatusCode.Created, asked.StatusCode);
        Assert.Equal(1, (await TestWorkers.ReadJsonAsync(asked)).GetProperty("pending").GetInt32());
        Assert.Equal(HttpStatusCode.BadRequest, (await GiveAsync(hr, own, account, 15m, date)).StatusCode);
        var mine = await GivenAsync(await TokenAsync(), own, account, 15m, date);
        Assert.Equal(HttpStatusCode.Conflict, (await VoidAsync(hr, mine)).StatusCode);

        var partner = await TokenAsync(Roles.Viewer);
        Assert.Equal(HttpStatusCode.OK, (await api.GetAsync("/api/advances?month=2021-08", partner)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await GiveAsync(partner, worker, account, 1m, date)).StatusCode);
        var supervisor = await TokenAsync(Roles.Supervisor);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.GetAsync("/api/advances?month=2021-08", supervisor)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await GiveAsync(supervisor, worker, account, 1m, date)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await api.GetAsync("/api/advances?month=2021-08", null!)).StatusCode);
    }

    [Fact]
    public async Task BadInputIsNamedByField_AndNothingIsSaved()
    {
        var token = await TokenAsync();
        var (worker, account) = await SetupAsync();
        var date = new DateOnly(2021, 9, 1);

        async Task<JsonElement> Errors(HttpResponseMessage response)
        {
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            return (await TestWorkers.ReadJsonAsync(response)).GetProperty("errors");
        }

        Assert.True((await Errors(await GiveAsync(token, worker, null, 10m, date))).TryGetProperty("rows[0].accountId", out _));
        Assert.True((await Errors(await GiveAsync(token, worker, account, 0m, date))).TryGetProperty("rows[0].amount", out _));
        Assert.True((await Errors(await GiveAsync(token, worker, account, 10m, TestFinance.Today.AddDays(3)))).TryGetProperty("date", out _));
        Assert.True((await Errors(await GiveAsync(token, 999999, account, 10m, date))).TryGetProperty("rows[0].workerId", out _));
        Assert.Empty((await DeductionsOfAsync(token, worker, date)).GetProperty("entries").EnumerateArray());
    }

    [Fact]
    public async Task TheSignedVoucherCanBeAttachedAfterwards()
    {
        var token = await TokenAsync();
        var (worker, account) = await SetupAsync();
        var id = await GivenAsync(token, worker, account, 20m, new DateOnly(2021, 10, 1));

        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent("%PDF-1.4 signed"u8.ToArray());
        file.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        form.Add(file, "files", "signed.pdf");
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/advances/{id}/files") { Content = form };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        Assert.Equal(HttpStatusCode.OK, (await api.Client.SendAsync(request)).StatusCode);
        var expense = await TestWorkers.ReadJsonAsync(await api.GetAsync($"/api/finance/expenses/{id}", token));
        Assert.Equal("signed.pdf", expense.GetProperty("attachments")[0].GetProperty("fileName").GetString());
    }
}
