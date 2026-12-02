using System.Net;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Tests.Helpers;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>The public holiday list pays site workers too: a listed date is treated like Sunday.</summary>
public class PayrollHolidayTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private async Task<decimal> AbsenceAsync(int workerId, string token)
    {
        var report = await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/payroll?month=2023-03", token));
        return report.GetProperty("lines").EnumerateArray().Single(l => l.GetProperty("workerId").GetInt32() == workerId)
            .GetProperty("absenceDeduction").GetDecimal();
    }

    [Fact]
    public async Task ListedHoliday_IsNotDeducted_AndTheDayShowsAsAPaidHoliday()
    {
        var (_, manager) = await TestWorkers.SignInAsync(api, Roles.Manager);
        var worker = await TestWorkers.CreateAsync(api.ConnectionString, fullName: "Holiday Test", hourlyRate: 10m);
        var before = await AbsenceAsync(worker.Id, manager);
        await using (var db = TestUsers.NewContext(api.ConnectionString))
        {
            // 8 March 2023 was a Wednesday.
            db.PublicHolidays.Add(new PublicHoliday { Date = new DateOnly(2023, 3, 8), Name = "Test holiday" });
            await db.SaveChangesAsync();
        }

        // Salary 2,400 (10 x 240): one day is 80.
        Assert.Equal(before - 80m, await AbsenceAsync(worker.Id, manager));

        var day = await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/attendance?date=2023-03-08", manager));
        Assert.Equal("Test holiday", day.GetProperty("holiday").GetString());
        var row = day.GetProperty("rows").EnumerateArray().Single(r => r.GetProperty("worker").GetProperty("id").GetInt32() == worker.Id);
        Assert.Equal(80m, row.GetProperty("dailyPay").GetProperty("totalPay").GetDecimal());

        // The dashboard's week names the holiday on its own day only.
        var trend = (await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/attendance/trend?to=2023-03-08&days=2", manager))).EnumerateArray().ToList();
        Assert.Equal(System.Text.Json.JsonValueKind.Null, trend[0].GetProperty("holiday").ValueKind);
        Assert.Equal("Test holiday", trend[1].GetProperty("holiday").GetString());
    }
}
