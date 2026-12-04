using System.Net;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Services.Staff;
using HrPayroll.Api.Tests.Helpers;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>Nobody has attendance before their joining date: it cannot be marked, and anything already marked is not paid.</summary>
public class JoinDateAttendanceTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private static readonly DateOnly Joined = new(2025, 3, 17);
    private const string Before = "2025-03-10";
    private const string OnJoining = "2025-03-17";

    private async Task<Worker> WorkerAsync(DateOnly? joinDate, string category = WorkerCategories.Worker)
    {
        var worker = await TestWorkers.CreateAsync(api.ConnectionString, hourlyRate: 10m);
        await using var db = TestUsers.NewContext(api.ConnectionString);
        await db.Workers.Where(w => w.Id == worker.Id).ExecuteUpdateAsync(s => s
            .SetProperty(w => w.JoinDate, joinDate).SetProperty(w => w.Category, category));
        return worker;
    }

    /// <summary>A record written before the rule existed, or before the joining date was moved later.</summary>
    private async Task SeedAsync(int workerId, string date, string approval = ApprovalStatuses.Approved)
    {
        await using var db = TestUsers.NewContext(api.ConnectionString);
        db.Attendance.Add(new Attendance
        {
            WorkerId = workerId, WorkDate = DateOnly.Parse(date), Status = "Present", BasicHours = 8m, OvertimeHours = 2m,
            ApprovalStatus = approval, UpdatedUtc = DateTime.UtcNow, UpdatedBy = "seed",
        });
        await db.SaveChangesAsync();
    }

    private static object Mark(int workerId, string? status = "Present") =>
        new[] { new { workerId, status, basicHours = status == "Present" ? 8m : 0m, overtimeHours = 0m } };

    private async Task<string> ManagerAsync() => (await TestWorkers.SignInAsync(api, Roles.Manager)).Token;

    private async Task<JsonElement> JsonAsync(string url, string token) =>
        await TestWorkers.ReadJsonAsync(await api.GetAsync(url, token));

    private static bool Lists(JsonElement day, int workerId) => day.GetProperty("rows").EnumerateArray()
        .Any(r => r.GetProperty("worker").GetProperty("id").GetInt32() == workerId);

    private static JsonElement Line(JsonElement report, int workerId) => report.GetProperty("lines").EnumerateArray()
        .Single(l => l.GetProperty("workerId").GetInt32() == workerId);

    [Fact]
    public async Task AttendanceBeforeTheJoiningDate_CannotBeMarked()
    {
        var manager = await ManagerAsync();
        var worker = await WorkerAsync(Joined);

        var refused = await api.SendAsync(HttpMethod.Put, $"/api/attendance/{Before}", Mark(worker.Id), manager);
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.Contains("17 Mar 2025", await refused.Content.ReadAsStringAsync());

        var accepted = await api.SendAsync(HttpMethod.Put, $"/api/attendance/{OnJoining}", Mark(worker.Id), manager);
        Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
    }

    [Fact]
    public async Task TheSheet_ListsAWorker_OnlyFromTheJoiningDate_EvenWithAnEarlierRecord()
    {
        var manager = await ManagerAsync();
        var worker = await WorkerAsync(Joined);
        await SeedAsync(worker.Id, Before);

        Assert.False(Lists(await JsonAsync($"/api/attendance?date={Before}", manager), worker.Id));
        Assert.True(Lists(await JsonAsync($"/api/attendance?date={OnJoining}", manager), worker.Id));

        var trend = await JsonAsync($"/api/attendance/trend?to={Before}&days=1", manager);
        var sheet = await JsonAsync($"/api/attendance?date={Before}", manager);
        Assert.Equal(sheet.GetProperty("rows").GetArrayLength(), trend[0].GetProperty("total").GetInt32());
    }

    [Fact]
    public async Task Payroll_IgnoresEverythingMarkedBeforeTheJoiningDate()
    {
        var manager = await ManagerAsync();
        var worker = await WorkerAsync(Joined);
        var clean = await WorkerAsync(Joined);
        await SeedAsync(worker.Id, Before);

        var report = await JsonAsync("/api/payroll?month=2025-03", manager);
        var line = Line(report, worker.Id);
        Assert.Equal(0, line.GetProperty("daysWorked").GetInt32());
        Assert.Equal(0m, line.GetProperty("basicHours").GetDecimal());
        Assert.Equal(0m, line.GetProperty("overtimeHours").GetDecimal());
        Assert.Equal(0m, line.GetProperty("overtimePay").GetDecimal());
        Assert.Equal(Line(report, clean.Id).GetProperty("totalPay").GetDecimal(), line.GetProperty("totalPay").GetDecimal());
    }

    [Fact]
    public async Task AWaitingEntryBeforeTheJoiningDate_IsNotWaitingForAnyone()
    {
        var manager = await ManagerAsync();
        var worker = await WorkerAsync(new DateOnly(2025, 5, 12));
        await SeedAsync(worker.Id, "2025-05-05", ApprovalStatuses.Submitted);

        Assert.Equal(0, (await JsonAsync("/api/payroll?month=2025-05", manager)).GetProperty("pendingApprovalCount").GetInt32());
        Assert.Equal(0, (await JsonAsync("/api/attendance/summary", manager)).GetProperty("submittedTotal").GetInt32());
        Assert.Equal(0, (await JsonAsync("/api/attendance?date=2025-05-05", manager)).GetProperty("pendingCount").GetInt32());

        await api.SendAsync(HttpMethod.Post, "/api/attendance/2025-05-05/approve", new { }, manager);
        await using var db = TestUsers.NewContext(api.ConnectionString);
        Assert.Equal(ApprovalStatuses.Submitted, (await db.Attendance.SingleAsync(a => a.WorkerId == worker.Id)).ApprovalStatus);
    }

    [Fact]
    public async Task ApprovedLeave_FillsOnlyTheDaysFromTheJoiningDate()
    {
        var manager = await ManagerAsync();
        var worker = await WorkerAsync(Joined);
        var created = await api.SendAsync(HttpMethod.Post, "/api/leave",
            new { workerId = worker.Id, leaveType = "Sick Leave", startDate = "2025-03-15", endDate = "2025-03-18" }, manager);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var id = (await TestWorkers.ReadJsonAsync(created)).GetProperty("id").GetInt32();
        Assert.Equal(HttpStatusCode.OK, (await api.SendAsync(HttpMethod.Post, $"/api/leave/{id}/approve", token: manager)).StatusCode);

        await using var db = TestUsers.NewContext(api.ConnectionString);
        var dates = await db.Attendance.Where(a => a.WorkerId == worker.Id).OrderBy(a => a.WorkDate).Select(a => a.WorkDate).ToListAsync();
        Assert.Equal([Joined, Joined.AddDays(1)], dates);
    }

    [Fact]
    public async Task AnOfficeEmployee_CannotBeGivenASignInBeforeTheJoiningDate()
    {
        var manager = await ManagerAsync();
        var employee = await WorkerAsync(Joined, WorkerCategories.Employee);

        var refused = await api.SendAsync(HttpMethod.Post, "/api/staff/punches",
            new { workerId = employee.Id, date = Before, time = "09:00", kind = "In", reason = "Forgot" }, manager);
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);

        var accepted = await api.SendAsync(HttpMethod.Post, "/api/staff/punches",
            new { workerId = employee.Id, date = OnJoining, time = "09:00", kind = "In", reason = "Forgot" }, manager);
        Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
    }

    [Fact]
    public async Task AnOfficeEmployee_CannotSignInBeforeTheyJoin()
    {
        var user = await TestUsers.CreateAsync(api.ConnectionString, role: Roles.Employee);
        var employee = await WorkerAsync(StaffTime.Today(TimeProvider.System).AddDays(3), WorkerCategories.Employee);
        await using (var db = TestUsers.NewContext(api.ConnectionString))
            await db.Workers.Where(w => w.Id == employee.Id).ExecuteUpdateAsync(s => s.SetProperty(w => w.UserId, user.Id));
        var token = await TestUsers.LoginAsync(api.Client, user.Username);

        var response = await api.SendAsync(HttpMethod.Post, "/api/staff/me/punch",
            new { selfieBase64 = Convert.ToBase64String([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46]) }, token);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        await using var check = TestUsers.NewContext(api.ConnectionString);
        Assert.False(await check.StaffPunches.AnyAsync(p => p.WorkerId == employee.Id));
    }
}
