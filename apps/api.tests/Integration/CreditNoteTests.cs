using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Tests.Helpers;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>
/// A tax credit note takes back part of an issued invoice: the customer owes less, the sale and its VAT come down in the books and on
/// the VAT return, it gets its own number, and cancelling it puts everything back.
/// </summary>
public class CreditNoteTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private static string D(DateOnly d) => d.ToString("yyyy-MM-dd");
    private static DateOnly Today => TestFinance.Today;

    private async Task<(HttpStatusCode Status, JsonElement Body)> SendAsync(HttpMethod method, string url, string token, object? body = null)
    {
        var request = new HttpRequestMessage(method, url) { Content = body is null ? null : JsonContent.Create(body) };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var response = await api.Client.SendAsync(request);
        var text = response.Content.Headers.ContentType?.MediaType?.Contains("json") == true ? await response.Content.ReadAsStringAsync() : "";
        return (response.StatusCode, string.IsNullOrWhiteSpace(text) ? default : JsonDocument.Parse(text).RootElement);
    }

    private async Task<string> ManagerAsync() => (await TestWorkers.SignInAsync(api, Roles.Manager)).Token;

    private async Task<int> InvoiceAsync(string token, decimal rate, bool issue = true)
    {
        var body = new
        {
            clientName = "Credit Client LLC", clientTrn = "100", clientAddress = "Dubai", invoiceDate = D(Today.AddDays(-5)), dueDate = D(Today.AddDays(-1)), paymentTerms = "Net 30",
            lines = new[] { new { description = "Aluminium works", quantity = 1m, rate } },
        };
        var created = await SendAsync(HttpMethod.Post, "/api/invoices", token, body);
        Assert.Equal(HttpStatusCode.Created, created.Status);
        var id = created.Body.GetProperty("id").GetInt32();
        if (issue) Assert.Equal(HttpStatusCode.OK, (await SendAsync(HttpMethod.Post, $"/api/invoices/{id}/issue", token, new { })).Status);
        return id;
    }

    private Task<(HttpStatusCode Status, JsonElement Body)> CreditAsync(string token, int invoice, decimal rate, DateOnly? date = null, string reason = "Damaged panel") =>
        SendAsync(HttpMethod.Post, $"/api/invoices/{invoice}/credit-notes", token,
            new { noteDate = D(date ?? Today), reason, lines = new[] { new { description = "Damaged panel returned", quantity = 1m, rate } } });

    private async Task<decimal> LedgerAsync(string token, string code) =>
        (await SendAsync(HttpMethod.Get, "/api/finance/ledger/accounts", token)).Body.EnumerateArray().Single(a => a.GetProperty("code").GetString() == code).GetProperty("balance").GetDecimal();

    private async Task<bool> AllAgreeAsync(string token) => (await SendAsync(HttpMethod.Get, "/api/finance/ledger/check", token)).Body.GetProperty("allAgree").GetBoolean();

    private async Task<decimal> OutputVatAsync(string token) =>
        (await SendAsync(HttpMethod.Get, $"/api/finance/reports/vat?from={D(Today.AddDays(-30))}&to={D(Today)}", token)).Body.GetProperty("outputVat").GetDecimal();

    private async Task<decimal> ReceivableAsync(string token, int invoice)
    {
        var report = (await SendAsync(HttpMethod.Get, "/api/finance/ledger/receivables", token)).Body;
        return report.GetProperty("rows").EnumerateArray().Where(r => r.GetProperty("invoiceId").GetInt32() == invoice).Select(r => r.GetProperty("balance").GetDecimal()).SingleOrDefault();
    }

    [Fact]
    public async Task ACreditNoteLowersWhatIsOwed_TheBooksAndTheVat_AndCancellingPutsThemBack()
    {
        var token = await ManagerAsync();
        var vatBefore = await OutputVatAsync(token);
        var id = await InvoiceAsync(token, 1000m);
        Assert.Equal(vatBefore + 50m, await OutputVatAsync(token));

        var raised = await CreditAsync(token, id, 200m);
        Assert.Equal(HttpStatusCode.OK, raised.Status);
        var note = raised.Body.GetProperty("creditNotes")[0];
        Assert.StartsWith("CN-", note.GetProperty("number").GetString());
        Assert.Equal(210m, note.GetProperty("total").GetDecimal());
        Assert.Equal(210m, raised.Body.GetProperty("credited").GetDecimal());
        Assert.Equal(840m, raised.Body.GetProperty("balanceDue").GetDecimal());
        Assert.Equal(840m, await ReceivableAsync(token, id));
        Assert.Equal(vatBefore + 40m, await OutputVatAsync(token));
        Assert.True(await AllAgreeAsync(token));

        var noteId = note.GetProperty("id").GetInt32();
        Assert.Equal(HttpStatusCode.OK, (await SendAsync(HttpMethod.Get, $"/api/invoices/{id}/credit-notes/{noteId}/pdf", token)).Status);
        Assert.Equal(HttpStatusCode.Conflict, (await SendAsync(HttpMethod.Post, $"/api/invoices/{id}/cancel", token, new { reason = "x" })).Status);

        var cancelled = await SendAsync(HttpMethod.Post, $"/api/invoices/{id}/credit-notes/{noteId}/cancel", token, new { reason = "Raised in error" });
        Assert.Equal(HttpStatusCode.OK, cancelled.Status);
        Assert.Equal(1050m, cancelled.Body.GetProperty("balanceDue").GetDecimal());
        Assert.Equal("Cancelled", cancelled.Body.GetProperty("creditNotes")[0].GetProperty("status").GetString());
        Assert.Equal(vatBefore + 50m, await OutputVatAsync(token));
        Assert.True(await AllAgreeAsync(token));
    }

    [Fact]
    public async Task CreditingTheWholeBalanceMarksTheInvoiceCredited_AndNothingMoreCanBeCredited()
    {
        var token = await ManagerAsync();
        var id = await InvoiceAsync(token, 400m);
        var receivables = await LedgerAsync(token, "1550");

        var full = await CreditAsync(token, id, 400m);
        Assert.Equal("Credited", full.Body.GetProperty("displayStatus").GetString());
        Assert.False(full.Body.GetProperty("isOverdue").GetBoolean());
        Assert.Equal(receivables - 420m, await LedgerAsync(token, "1550"));
        Assert.Equal(HttpStatusCode.BadRequest, (await CreditAsync(token, id, 1m)).Status);
        Assert.True(await AllAgreeAsync(token));
    }

    [Fact]
    public async Task ACreditNoteIsRefusedForADraft_ABadDate_NoReason_OrMoreThanIsOwed()
    {
        var token = await ManagerAsync();
        var draft = await InvoiceAsync(token, 100m, issue: false);
        Assert.Equal(HttpStatusCode.Conflict, (await CreditAsync(token, draft, 10m)).Status);

        var id = await InvoiceAsync(token, 100m);
        Assert.Equal(HttpStatusCode.BadRequest, (await CreditAsync(token, id, 200m)).Status);
        Assert.Equal(HttpStatusCode.BadRequest, (await CreditAsync(token, id, 0m)).Status);
        Assert.Equal(HttpStatusCode.BadRequest, (await CreditAsync(token, id, 10m, reason: " ")).Status);
        Assert.Equal(HttpStatusCode.BadRequest, (await CreditAsync(token, id, 10m, Today.AddDays(-20))).Status);
        Assert.Equal(HttpStatusCode.BadRequest, (await CreditAsync(token, id, 10m, Today.AddDays(1))).Status);
    }
}
