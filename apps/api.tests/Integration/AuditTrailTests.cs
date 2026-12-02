using System.Net;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Tests.Helpers;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>Every save records old and new values, and the log cannot be rewritten.</summary>
public class AuditTrailTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private async Task<(int Id, string Token, string Username)> CreateWorkerAsync(string code)
    {
        var (username, token) = await TestWorkers.SignInAsync(api, Roles.Manager);
        var response = await api.SendAsync(HttpMethod.Post, "/api/workers",
            new { workerCode = code, fullName = "Audit Person", designation = "Fitter", hourlyRate = 10m, iban = "AE070331234567890123456" }, token);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return ((await TestWorkers.ReadJsonAsync(response)).GetProperty("id").GetInt32(), token, username);
    }

    private async Task<List<DataChange>> ChangesAsync(string type, string id)
    {
        await using var db = TestUsers.NewContext(api.ConnectionString);
        return await db.DataChanges.AsNoTracking().Where(c => c.EntityType == type && c.EntityId == id).OrderBy(c => c.Id).ToListAsync();
    }

    [Fact]
    public async Task A_change_records_old_and_new_values_and_who_made_it()
    {
        var (id, token, username) = await CreateWorkerAsync("AUD-1");
        var response = await api.SendAsync(HttpMethod.Put, $"/api/workers/{id}",
            new { workerCode = "AUD-1", fullName = "Audit Person", designation = "Fitter", hourlyRate = 12m, iban = "AE070331234567890123456" }, token);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var rows = await ChangesAsync(nameof(Worker), id.ToString());
        Assert.Equal([DataOperations.Added, DataOperations.Changed], rows.Select(r => r.Operation));
        Assert.All(rows, r => Assert.Equal(username, r.ActorUsername));
        Assert.All(rows, r => Assert.NotNull(r.ActorUserId));
        Assert.All(rows, r => Assert.NotNull(r.CorrelationId));
        Assert.All(rows, r => Assert.Equal(Roles.Manager, r.ActorRole));

        var changes = JsonDocument.Parse(rows[1].ChangesJson).RootElement.GetProperty("changes");
        Assert.Equal(["HourlyRate"], changes.EnumerateObject().Select(p => p.Name));
        Assert.Equal(10m, changes.GetProperty("HourlyRate").GetProperty("old").GetDecimal());
        Assert.Equal(12m, changes.GetProperty("HourlyRate").GetProperty("new").GetDecimal());

        Assert.Contains("****3456", rows[0].ChangesJson);
        Assert.DoesNotContain("AE070331234567890123456", rows[0].ChangesJson);
    }

    [Fact]
    public async Task Password_hashes_never_enter_the_log()
    {
        var (_, token) = await TestWorkers.SignInAsync(api, Roles.Administrator);
        var response = await api.SendAsync(HttpMethod.Post, "/api/users",
            new { username = "audit.newuser", password = "Str0ng!Passw0rd#1", role = Roles.Supervisor }, token);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);

        await using var db = TestUsers.NewContext(api.ConnectionString);
        var user = await db.Users.SingleAsync(u => u.Username == "audit.newuser");
        var row = Assert.Single(await ChangesAsync(nameof(User), user.Id.ToString()));
        Assert.Contains("(hidden)", row.ChangesJson);
        Assert.DoesNotContain(user.PasswordHash, row.ChangesJson);
    }

    [Fact]
    public async Task The_list_can_be_searched_and_hides_system_entries_on_request()
    {
        var (id, _, username) = await CreateWorkerAsync("AUD-SEARCH");
        var (_, admin) = await TestWorkers.SignInAsync(api, Roles.Administrator);

        var found = await TestWorkers.ReadJsonAsync(await api.SendAsync(HttpMethod.Get, "/api/audit?q=AUD-SEARCH&includeSystem=false&category=data", token: admin));
        var rows = found.GetProperty("rows").EnumerateArray().ToList();
        Assert.Contains(rows, r => r.GetProperty("source").GetString() == "Change" && r.GetProperty("entityId").GetString() == id.ToString());
        Assert.All(rows, r => Assert.Equal(username, r.GetProperty("user").GetString()));

        var security = await TestWorkers.ReadJsonAsync(await api.SendAsync(HttpMethod.Get, "/api/audit?category=security", token: admin));
        Assert.DoesNotContain(security.GetProperty("rows").EnumerateArray(), r => r.GetProperty("action").GetString() == "WorkerCreated");

        var summary = await TestWorkers.ReadJsonAsync(await api.SendAsync(HttpMethod.Get, "/api/audit/summary", token: admin));
        Assert.True(summary.GetProperty("today").GetInt32() > 0);

        var csv = await api.SendAsync(HttpMethod.Get, "/api/audit/export?format=csv", token: admin);
        Assert.Equal("text/csv", csv.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public async Task Ids_in_the_details_come_with_names()
    {
        var (id, token, _) = await CreateWorkerAsync("AUD-NAMES");
        var saved = await api.SendAsync(HttpMethod.Put, "/api/attendance/2026-10-01",
            new[] { new { workerId = id, status = "Present", basicHours = 8m, overtimeHours = 0m } }, token);
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        var (_, admin) = await TestWorkers.SignInAsync(api, Roles.Administrator);

        var rows = (await TestWorkers.ReadJsonAsync(await api.SendAsync(HttpMethod.Get, "/api/audit?from=2000-01-01&entityType=Attendance", token: admin)))
            .GetProperty("rows").EnumerateArray().ToList();

        var change = rows.First(r => r.GetProperty("source").GetString() == "Change");
        Assert.Equal("Audit Person (AUD-NAMES)", change.GetProperty("names").GetProperty("WorkerId").GetProperty(id.ToString()).GetString());
        var action = rows.First(r => r.GetProperty("source").GetString() == "Event");
        Assert.Equal("Audit Person (AUD-NAMES)", action.GetProperty("names").GetProperty("workersChanged").GetProperty(id.ToString()).GetString());
    }

    [Theory]
    [InlineData("UPDATE [audit].[AuditLogs] SET [Action] = 'x'")]
    [InlineData("DELETE FROM [audit].[AuditLogs]")]
    [InlineData("UPDATE [audit].[DataChanges] SET [ChangesJson] = 'x'")]
    [InlineData("DELETE FROM [audit].[DataChanges]")]
    public async Task The_database_refuses_to_rewrite_the_log(string sql)
    {
        await CreateWorkerAsync($"AUD-{Guid.NewGuid():N}"[..12]);
        await using var db = TestUsers.NewContext(api.ConnectionString);
        await Assert.ThrowsAsync<SqlException>(() => db.Database.ExecuteSqlRawAsync(sql));
    }
}
