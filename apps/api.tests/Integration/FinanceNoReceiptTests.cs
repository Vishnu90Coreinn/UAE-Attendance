using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Tests.Helpers;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>An expense needs its receipt, or a written reason why there is none (a cash fare, a tip). The reason stays on the entry.</summary>
public class FinanceNoReceiptTests(ReceiptsFixture api) : IClassFixture<ReceiptsFixture>
{
    private static readonly byte[] Pdf = "%PDF-1.4\n1 0 obj\n<<>>\nendobj\n"u8.ToArray();

    private async Task<(HttpStatusCode Status, JsonElement Body)> PostAsync(string token, int account, string? reason, bool withFile)
    {
        var form = new MultipartFormDataContent
        {
            { new StringContent("2007-04-10"), "entryDate" }, { new StringContent(account.ToString()), "accountId" }, { new StringContent("Taxi"), "party" },
            { new StringContent("25"), "amount" }, { new StringContent("1"), "categoryId" }, { new StringContent("0"), "taxTypeId" },
        };
        if (reason is not null) form.Add(new StringContent(reason), "noReceiptReason");
        if (withFile)
        {
            var file = new ByteArrayContent(Pdf);
            file.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
            form.Add(file, "files", "receipt.pdf");
        }

        var request = new HttpRequestMessage(HttpMethod.Post, "/api/finance/expenses") { Content = form };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var response = await api.Client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        return (response.StatusCode, string.IsNullOrWhiteSpace(text) ? default : JsonDocument.Parse(text).RootElement);
    }

    [Fact]
    public async Task WithNeitherReceiptNorReason_TheExpenseIsRefused()
    {
        var token = (await TestWorkers.SignInAsync(api, Roles.Manager)).Token;
        var account = (await TestFinance.AddAccountAsync(api.ConnectionString, opening: 1_000m, openingDate: new DateOnly(2006, 1, 1))).Id;

        var refused = await PostAsync(token, account, reason: "   ", withFile: false);

        Assert.Equal(HttpStatusCode.BadRequest, refused.Status);
        Assert.Contains("say why there is none", refused.Body.GetProperty("errors").GetProperty("files")[0].GetString());
    }

    [Fact]
    public async Task WithAReason_TheExpenseIsSaved_AndTheReasonIsKept()
    {
        var token = (await TestWorkers.SignInAsync(api, Roles.Manager)).Token;
        var account = (await TestFinance.AddAccountAsync(api.ConnectionString, opening: 1_000m, openingDate: new DateOnly(2006, 1, 1))).Id;

        var saved = await PostAsync(token, account, "Taxi fare, none given", withFile: false);

        Assert.Equal(HttpStatusCode.Created, saved.Status);
        Assert.Equal("Taxi fare, none given", saved.Body.GetProperty("noReceiptReason").GetString());
    }

    [Fact]
    public async Task WithAReceipt_AnyReasonIsIgnored()
    {
        var token = (await TestWorkers.SignInAsync(api, Roles.Manager)).Token;
        var account = (await TestFinance.AddAccountAsync(api.ConnectionString, opening: 1_000m, openingDate: new DateOnly(2006, 1, 1))).Id;

        var saved = await PostAsync(token, account, "left over from the form", withFile: true);

        Assert.Equal(HttpStatusCode.Created, saved.Status);
        Assert.Equal(JsonValueKind.Null, saved.Body.GetProperty("noReceiptReason").ValueKind);
    }

    [Fact]
    public async Task ATooLongReason_IsRefused()
    {
        var token = (await TestWorkers.SignInAsync(api, Roles.Manager)).Token;
        var account = (await TestFinance.AddAccountAsync(api.ConnectionString, opening: 1_000m, openingDate: new DateOnly(2006, 1, 1))).Id;

        var refused = await PostAsync(token, account, new string('x', 201), withFile: false);

        Assert.Equal(HttpStatusCode.BadRequest, refused.Status);
        Assert.True(refused.Body.GetProperty("errors").TryGetProperty("noReceiptReason", out _));
    }
}
