using System.Net;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Tests.Helpers;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>
/// Adding and changing deductions, and giving and cancelling advances, are separate keys. Whoever lacks the approve key
/// (HR, by default) adds deductions and advances that wait for a manager. Each test has its own workers.
/// </summary>
public class DeductionApprovalTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private const int Other = 2;
    private static readonly DateOnly Open = new(2020, 1, 1);

    private async Task<string> TokenAsync(string role) => (await TestWorkers.SignInAsync(api, role)).Token;

    private async Task<int> WorkerAsync() => (await TestWorkers.CreateAsync(api.ConnectionString, fullName: "Approval Person", hourlyRate: 10m)).Id;

    private Task<HttpResponseMessage> AddAsync(string token, string month, int workerId, decimal amount, string note, int typeId = Other) =>
        api.PostAsync($"/api/deductions/{month}/additions", new { deductionTypeId = typeId, rows = new[] { new { workerId, amount, note } } }, token);

    private async Task<JsonElement[]> EntriesAsync(string token, string month, int workerId)
    {
        var body = await TestWorkers.ReadJsonAsync(await api.GetAsync($"/api/deductions?month={month}", token));
        return body.GetProperty("workers").EnumerateArray().Single(w => w.GetProperty("workerId").GetInt32() == workerId)
            .GetProperty("entries").EnumerateArray().ToArray();
    }

    private async Task<JsonElement> RequestAsync(string token, string month, int workerId) =>
        (await TestWorkers.ReadJsonAsync(await api.GetAsync($"/api/deduction-requests?month={month}", token)))
            .EnumerateArray().Where(r => r.GetProperty("workerId").GetInt32() == workerId).OrderByDescending(r => r.GetProperty("id").GetInt32()).First();

    private async Task<string> RoleUserAsync(params string[] keys)
    {
        var admin = await TokenAsync(Roles.Administrator);
        var name = $"Role {Guid.NewGuid():N}"[..30];
        var role = await api.PostAsync("/api/roles", new { name, description = "", isReadOnly = false, assignableByUserManagers = false, permissions = keys }, admin);
        Assert.Equal(HttpStatusCode.Created, role.StatusCode);
        var username = TestUsers.UniqueName();
        Assert.Equal(HttpStatusCode.Created, (await api.PostAsync("/api/users", new { username, password = TestUsers.DefaultPassword, role = name }, admin)).StatusCode);
        return await TestUsers.LoginAsync(api.Client, username);
    }

    [Fact]
    public async Task AManagersAddition_CountsAtOnce_AndIsAddedToWhatIsThere()
    {
        var manager = await TokenAsync(Roles.Manager);
        var worker = await WorkerAsync();

        var first = await AddAsync(manager, "2021-02", worker, 50m, "Lost helmet");
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal(1, (await TestWorkers.ReadJsonAsync(first)).GetProperty("applied").GetInt32());
        await AddAsync(manager, "2021-02", worker, 25m, "Broken tool");

        var entry = Assert.Single(await EntriesAsync(manager, "2021-02", worker));
        Assert.Equal(75m, entry.GetProperty("amount").GetDecimal());
        Assert.Equal("Lost helmet; Broken tool", entry.GetProperty("note").GetString());
    }

    [Fact]
    public async Task HrsAddition_WaitsForAManager_AndCountsOnlyOnceApproved()
    {
        var hr = await TokenAsync(Roles.HR);
        var manager = await TokenAsync(Roles.Manager);
        var worker = await WorkerAsync();

        var added = await AddAsync(hr, "2021-03", worker, 40m, "Fine");
        Assert.Equal(HttpStatusCode.OK, added.StatusCode);
        Assert.Equal(1, (await TestWorkers.ReadJsonAsync(added)).GetProperty("pending").GetInt32());
        Assert.Empty(await EntriesAsync(manager, "2021-03", worker));

        var request = await RequestAsync(hr, "2021-03", worker);
        Assert.Equal("Pending", request.GetProperty("status").GetString());
        Assert.True(request.GetProperty("mine").GetBoolean());
        Assert.False(request.GetProperty("canDecide").GetBoolean());
        var id = request.GetProperty("id").GetInt32();
        Assert.True((await RequestAsync(manager, "2021-03", worker)).GetProperty("canDecide").GetBoolean());

        // HR holds no approve key, so cannot approve even someone else's request.
        Assert.Equal(HttpStatusCode.Forbidden, (await api.PostAsync($"/api/deduction-requests/{id}/approve", new { }, hr)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.PostAsync($"/api/deduction-requests/{id}/approve", new { }, manager)).StatusCode);

        Assert.Equal(40m, Assert.Single(await EntriesAsync(manager, "2021-03", worker)).GetProperty("amount").GetDecimal());
        Assert.Equal("Approved", (await RequestAsync(manager, "2021-03", worker)).GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.Conflict, (await api.PostAsync($"/api/deduction-requests/{id}/approve", new { }, manager)).StatusCode);
    }

    [Fact]
    public async Task ARejection_NeedsAReason_AndCountsNothing_AndOnlyTheAskerWithdraws()
    {
        var hr = await TokenAsync(Roles.HR);
        var otherHr = await TokenAsync(Roles.HR);
        var manager = await TokenAsync(Roles.Manager);
        var worker = await WorkerAsync();

        await AddAsync(hr, "2021-04", worker, 10m, "Late");
        var id = (await RequestAsync(hr, "2021-04", worker)).GetProperty("id").GetInt32();
        Assert.Equal(HttpStatusCode.BadRequest, (await api.PostAsync($"/api/deduction-requests/{id}/reject", new { reason = " " }, manager)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.PostAsync($"/api/deduction-requests/{id}/reject", new { reason = "Not agreed" }, manager)).StatusCode);
        var rejected = await RequestAsync(hr, "2021-04", worker);
        Assert.Equal("Rejected", rejected.GetProperty("status").GetString());
        Assert.Equal("Not agreed", rejected.GetProperty("decisionNote").GetString());
        Assert.Empty(await EntriesAsync(manager, "2021-04", worker));

        await AddAsync(hr, "2021-04", worker, 12m, "Late again");
        var second = (await RequestAsync(hr, "2021-04", worker)).GetProperty("id").GetInt32();
        Assert.Equal(HttpStatusCode.Conflict, (await api.PostAsync($"/api/deduction-requests/{second}/withdraw", new { }, otherHr)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.PostAsync($"/api/deduction-requests/{second}/withdraw", new { }, hr)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await api.PostAsync($"/api/deduction-requests/{second}/approve", new { }, manager)).StatusCode);
        Assert.Empty(await EntriesAsync(manager, "2021-04", worker));
    }

    [Fact]
    public async Task HrsAdvance_IsGivenOnlyWhenAManagerApproves()
    {
        var hr = await TokenAsync(Roles.HR);
        var manager = await TokenAsync(Roles.Manager);
        var worker = await WorkerAsync();
        var account = (await TestFinance.AddAccountAsync(api.ConnectionString, openingDate: Open)).Id;

        var asked = await api.PostAsync("/api/advances", new { date = "2021-05-03", note = "Rent", rows = new[] { new { workerId = worker, accountId = account, amount = 300m } } }, hr);
        Assert.Equal(HttpStatusCode.Created, asked.StatusCode);
        var body = await TestWorkers.ReadJsonAsync(asked);
        Assert.Equal(0, body.GetProperty("entries").GetArrayLength());
        Assert.Equal(1, body.GetProperty("pending").GetInt32());
        var advances = await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/advances?month=2021-05", manager));
        Assert.DoesNotContain(advances.GetProperty("advances").EnumerateArray(), a => a.GetProperty("workerId").GetInt32() == worker);

        var request = await RequestAsync(manager, "2021-05", worker);
        Assert.Equal("Advance", request.GetProperty("kind").GetString());
        Assert.Equal("2021-05-03", request.GetProperty("date").GetString());
        var approved = await api.PostAsync($"/api/deduction-requests/{request.GetProperty("id").GetInt32()}/approve", new { }, manager);
        Assert.Equal(HttpStatusCode.OK, approved.StatusCode);

        var entryId = (await RequestAsync(manager, "2021-05", worker)).GetProperty("entryId").GetInt32();
        var expense = await TestWorkers.ReadJsonAsync(await api.GetAsync($"/api/finance/expenses/{entryId}", manager));
        Assert.Equal(300m, expense.GetProperty("amount").GetDecimal());
        Assert.Equal("Salary advance for May 2021: Rent", expense.GetProperty("notes").GetString());
        Assert.Equal(300m, Assert.Single(await EntriesAsync(manager, "2021-05", worker)).GetProperty("amount").GetDecimal());
    }

    [Fact]
    public async Task AddingWithoutChanging_CannotTouchWhatIsThere()
    {
        var manager = await TokenAsync(Roles.Manager);
        var adder = await RoleUserAsync(Permissions.Deductions.View, Permissions.Deductions.Add, Permissions.Deductions.Approve);
        var worker = await WorkerAsync();

        Assert.Equal(HttpStatusCode.OK, (await AddAsync(adder, "2021-06", worker, 20m, "Uniform")).StatusCode);
        Assert.Equal(20m, Assert.Single(await EntriesAsync(manager, "2021-06", worker)).GetProperty("amount").GetDecimal());

        var change = await api.SendAsync(HttpMethod.Put, "/api/deductions/2021-06",
            new { workers = new[] { new { workerId = worker, entries = Array.Empty<object>() } } }, adder);
        Assert.Equal(HttpStatusCode.Forbidden, change.StatusCode);
    }

    [Fact]
    public async Task ChangingWithoutApproving_CannotSlipInANewDeduction()
    {
        var changer = await RoleUserAsync(Permissions.Deductions.View, Permissions.Deductions.Edit, Permissions.Deductions.Add);
        var worker = await WorkerAsync();

        var put = await api.SendAsync(HttpMethod.Put, "/api/deductions/2021-07",
            new { workers = new[] { new { workerId = worker, entries = new[] { new { deductionTypeId = Other, amount = 5m, note = "x" } } } } }, changer);

        Assert.Equal(HttpStatusCode.BadRequest, put.StatusCode);
    }

    [Fact]
    public async Task GivingAndCancellingAdvances_AreSeparateKeys()
    {
        var manager = await TokenAsync(Roles.Manager);
        var giver = await RoleUserAsync(Permissions.Deductions.View, Permissions.Deductions.Advances, Permissions.Deductions.Approve);
        var canceller = await RoleUserAsync(Permissions.Deductions.View, Permissions.Deductions.AdvancesCancel);
        var worker = await WorkerAsync();
        var account = (await TestFinance.AddAccountAsync(api.ConnectionString, openingDate: Open)).Id;
        object Give() => new { date = "2021-08-02", rows = new[] { new { workerId = worker, accountId = account, amount = 50m } } };

        var given = await api.PostAsync("/api/advances", Give(), giver);
        Assert.Equal(HttpStatusCode.Created, given.StatusCode);
        var id = (await TestWorkers.ReadJsonAsync(given)).GetProperty("entries")[0].GetProperty("entryId").GetInt32();

        Assert.Equal(HttpStatusCode.Forbidden, (await api.PostAsync($"/api/advances/{id}/void", new { reason = "Wrong" }, giver)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.PostAsync("/api/advances", Give(), canceller)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.PostAsync($"/api/advances/{id}/void", new { reason = "Wrong" }, canceller)).StatusCode);
        Assert.Empty(await EntriesAsync(manager, "2021-08", worker));
    }
}
