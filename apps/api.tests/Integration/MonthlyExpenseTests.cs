using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Tests.Helpers;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>The monthly expense sheet: prepared by the accountant, read by the partners, and no effect on the money itself.</summary>
public class MonthlyExpenseTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private async Task<string> TokenAsync(string role) => (await TestWorkers.SignInAsync(api, role)).Token;

    private async Task<JsonElement> ReadAsync(string month, string token)
    {
        var response = await api.GetAsync($"/api/finance/monthly-expense/{month}", token);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static object Line(string name, decimal amount, params object[] items) => new { name, note = "", amount, items };

    private Task<HttpResponseMessage> SaveAsync(string month, string token, params object[] lines) =>
        api.SendAsync(HttpMethod.Put, $"/api/finance/monthly-expense/{month}", new { lines }, token);

    [Fact]
    public async Task Sheet_IsSaved_TotalsItsBreakdowns_AndTheNextMonthStartsFromIt()
    {
        var manager = await TokenAsync(Roles.Manager);
        var blank = await ReadAsync("2019-03", manager);
        Assert.False(blank.GetProperty("saved").GetBoolean());
        Assert.Contains(blank.GetProperty("lines").EnumerateArray(), l => l.GetProperty("name").GetString() == "Salary");

        // The client's November sheet: the SIM line is the sum of its cards, whatever amount was sent for it.
        var saved = await SaveAsync("2019-03", manager,
            Line("Salary", 28435.90m), Line("Labor Accommodation", 12000m), Line("Labor Transportation", 5000m),
            Line("DU Telecommunication SIM", 1m,
                new { name = "Site phone", reference = "0580000001", amount = 250m }, new { name = "Tablet", reference = "0580000002", amount = 50m }));
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);

        var sheet = await ReadAsync("2019-03", manager);
        Assert.True(sheet.GetProperty("saved").GetBoolean());
        Assert.Equal(45735.90m, sheet.GetProperty("total").GetDecimal());
        Assert.Equal(300m, sheet.GetProperty("lines")[3].GetProperty("amount").GetDecimal());

        var next = await ReadAsync("2019-04", manager);
        Assert.False(next.GetProperty("saved").GetBoolean());
        Assert.Equal("2019-03", next.GetProperty("copiedFrom").GetString());
        Assert.Equal(45735.90m, next.GetProperty("previousTotal").GetDecimal());
        Assert.Equal(45735.90m, next.GetProperty("total").GetDecimal());

        // Saving again replaces the lines.
        Assert.Equal(HttpStatusCode.OK, (await SaveAsync("2019-03", manager, Line("Software", 10m))).StatusCode);
        Assert.Equal(10m, (await ReadAsync("2019-03", manager)).GetProperty("total").GetDecimal());

        var pdf = await api.GetAsync("/api/finance/monthly-expense/2019-03/pdf", manager);
        Assert.Equal(HttpStatusCode.OK, pdf.StatusCode);
        Assert.Equal("application/pdf", pdf.Content.Headers.ContentType!.MediaType);
    }

    [Fact]
    public async Task Partner_CanReadAndDownload_ButNotChange_AndASupervisorSeesNothing()
    {
        var partner = await TokenAsync(Roles.Viewer);
        Assert.Equal(HttpStatusCode.OK, (await SaveAsync("2018-01", await TokenAsync(Roles.HR), Line("Software", 5m))).StatusCode);
        Assert.Equal(5m, (await ReadAsync("2018-01", partner)).GetProperty("total").GetDecimal());
        Assert.Equal(HttpStatusCode.OK, (await api.GetAsync("/api/finance/monthly-expense/2018-01/pdf", partner)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await SaveAsync("2018-01", partner, Line("Software", 6m))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.GetAsync("/api/finance/monthly-expense/2018-01", await TokenAsync(Roles.Supervisor))).StatusCode);
    }

    [Theory]
    [InlineData("", 1)]
    [InlineData("Software", -1)]
    [InlineData("Software", 1.005)]
    public async Task BadLines_AreRefused(string name, decimal amount) =>
        Assert.Equal(HttpStatusCode.BadRequest, (await SaveAsync("2017-01", await TokenAsync(Roles.Manager), Line(name, amount))).StatusCode);

    [Fact]
    public async Task UnsavedMonth_HasNoPdf()
    {
        Assert.Equal(HttpStatusCode.Conflict, (await api.GetAsync("/api/finance/monthly-expense/2016-05/pdf", await TokenAsync(Roles.Manager))).StatusCode);
    }
}
