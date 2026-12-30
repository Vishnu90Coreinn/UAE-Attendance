using System.Net;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Tests.Helpers;

namespace HrPayroll.Api.Tests.Integration;

public class BankStatementTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private static readonly byte[] Pdf = "%PDF-1.4 statement"u8.ToArray();

    private Task<string> TokenAsync(string role) => TestWorkers.SignInAsync(api, role).ContinueWith(t => t.Result.Token);

    private async Task<HttpResponseMessage> UploadAsync(string token, int account, int year, int? month, byte[] content, string name = "s.pdf")
    {
        var form = new MultipartFormDataContent { { new StringContent(account.ToString()), "accountId" }, { new StringContent(year.ToString()), "year" } };
        if (month is not null) form.Add(new StringContent(month.ToString()!), "month");
        form.Add(new ByteArrayContent(content), "file", name);
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/finance/statements") { Content = form };
        request.Headers.Authorization = new("Bearer", token);
        return await api.Client.SendAsync(request);
    }

    private async Task<JsonElement> YearAsync(string token, int account, int year) =>
        await TestWorkers.ReadJsonAsync(await api.GetAsync($"/api/finance/statements?accountId={account}&year={year}", token));

    private async Task<int> AccountAsync() => (await TestFinance.AddAccountAsync(api.ConnectionString, opening: 0m, openingDate: new(2020, 1, 1))).Id;

    [Fact]
    public async Task UploadingAgain_ReplacesThePeriod_AndKeepsTheOldFile()
    {
        var token = await TokenAsync(Roles.Manager);
        var account = await AccountAsync();
        Assert.Equal(HttpStatusCode.NoContent, (await UploadAsync(token, account, 2024, 3, Pdf, "first.pdf")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await UploadAsync(token, account, 2024, 3, Pdf, "second.pdf")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await UploadAsync(token, account, 2024, null, Pdf, "year.pdf")).StatusCode);

        var year = await YearAsync(token, account, 2024);
        Assert.Equal(["second.pdf", "year.pdf"], year.GetProperty("current").EnumerateArray().Select(f => f.GetProperty("fileName").GetString()).Order());
        Assert.Equal("first.pdf", Assert.Single(year.GetProperty("replaced").EnumerateArray()).GetProperty("fileName").GetString());
    }

    [Fact]
    public async Task APartnerCanReadAndDownload_ButNotChange()
    {
        var manager = await TokenAsync(Roles.Manager);
        var partner = await TokenAsync(Roles.Viewer);
        var account = await AccountAsync();
        await UploadAsync(manager, account, 2024, 1, Pdf);
        var id = (await YearAsync(partner, account, 2024)).GetProperty("current")[0].GetProperty("id").GetInt32();

        Assert.Equal(Pdf, await (await api.GetAsync($"/api/finance/statements/{id}/file", partner)).Content.ReadAsByteArrayAsync());
        Assert.Equal("attachment", (await api.GetAsync($"/api/finance/statements/{id}/download", partner)).Content.Headers.ContentDisposition!.DispositionType);
        Assert.Equal(HttpStatusCode.Forbidden, (await UploadAsync(partner, account, 2024, 2, Pdf)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.SendAsync(HttpMethod.Delete, $"/api/finance/statements/{id}", null, partner)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await api.SendAsync(HttpMethod.Delete, $"/api/finance/statements/{id}", null, manager)).StatusCode);
    }

    [Fact]
    public async Task HrSeesNothing_AndOnlyPdfsForMonthsThatHaveStartedAreAccepted()
    {
        Assert.Equal(HttpStatusCode.Forbidden, (await api.GetAsync("/api/finance/statements", await TokenAsync(Roles.HR))).StatusCode);
        var token = await TokenAsync(Roles.Manager);
        var account = await AccountAsync();
        Assert.Equal(HttpStatusCode.BadRequest, (await UploadAsync(token, account, 2024, 1, "not a pdf"u8.ToArray())).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await UploadAsync(token, account, TestFinance.Today.Year + 1, 1, Pdf)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await UploadAsync(token, 999999, 2024, 1, Pdf)).StatusCode);
    }
}
