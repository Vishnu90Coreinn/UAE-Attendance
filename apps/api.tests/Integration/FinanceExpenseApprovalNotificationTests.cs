using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Tests.Helpers;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>When office staff raise an expense from My Expenses, whoever may approve staff expenses is told, and can see how many wait.</summary>
public class FinanceExpenseApprovalNotificationTests(PushApiFixture api) : IClassFixture<PushApiFixture>
{
    private static string D(DateOnly date) => date.ToString("yyyy-MM-dd");

    private async Task<(HttpResponseMessage Response, JsonElement Body)> SendAsync(HttpMethod method, string url, string token, object? body = null, HttpContent? content = null)
    {
        var request = new HttpRequestMessage(method, url) { Content = content ?? (body is null ? null : JsonContent.Create(body)) };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var response = await api.Client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        return (response, string.IsNullOrWhiteSpace(text) ? default : JsonDocument.Parse(text).RootElement);
    }

    private async Task<(User User, string Token, string Endpoint)> SubscribedAsync(string role)
    {
        var user = await TestUsers.CreateAsync(api.ConnectionString, role: role);
        var token = await TestUsers.LoginAsync(api.Client, user.Username);
        var endpoint = $"https://push.example.com/{Guid.NewGuid():N}";
        var subscription = new { endpoint, keys = new { p256dh = "BPublicKeyData", auth = "AuthData" } };
        Assert.Equal(HttpStatusCode.NoContent, (await SendAsync(HttpMethod.Post, "/api/push/subscribe", token, subscription)).Response.StatusCode);
        return (user, token, endpoint);
    }

    private static List<Services.Push.PushMessage> SentTo(string endpoint) => RecordingPushSender.Sent.Where(s => s.Endpoint == endpoint).Select(s => s.Message).ToList();

    private static MultipartFormDataContent Form(int account, decimal amount, string party)
    {
        var form = new MultipartFormDataContent
        {
            { new StringContent(D(TestFinance.Today)), "entryDate" }, { new StringContent("1"), "categoryId" }, { new StringContent(account.ToString()), "accountId" },
            { new StringContent(amount.ToString(System.Globalization.CultureInfo.InvariantCulture)), "amount" }, { new StringContent(party), "party" },
        };
        var file = new ByteArrayContent("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n"u8.ToArray());
        file.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        form.Add(file, "files", "receipt.pdf");
        return form;
    }

    [Fact]
    public async Task ASubmittedStaffExpense_NotifiesTheApprovers_AndOnlyThem_AndCountsAsWaiting()
    {
        var manager = await SubscribedAsync(Roles.Manager);
        var admin = await SubscribedAsync(Roles.Administrator);
        var hr = await SubscribedAsync(Roles.HR);
        var supervisor = await SubscribedAsync(Roles.Supervisor);
        var staff = await SubscribedAsync(Roles.Employee);
        var account = (await TestFinance.AddAccountAsync(api.ConnectionString, opening: 5_000m)).Id;
        await using (var db = TestUsers.NewContext(api.ConnectionString))
            await db.FinAccounts.Where(a => a.Id == account).ExecuteUpdateAsync(s => s.SetProperty(a => a.StaffCanUse, true));
        var staffId = (await SendAsync(HttpMethod.Get, "/api/finance/submitters", manager.Token)).Body.EnumerateArray()
            .Single(u => u.GetProperty("username").GetString() == staff.User.Username).GetProperty("userId").GetInt32();
        await SendAsync(HttpMethod.Put, $"/api/finance/submitters/{staffId}", manager.Token, new { canSubmit = true });

        var before = (await SendAsync(HttpMethod.Get, "/api/finance/expenses/pending-count", manager.Token)).Body.GetProperty("count").GetInt32();
        var submit = await SendAsync(HttpMethod.Post, "/api/finance/my/expenses", staff.Token, content: Form(account, 120m, "Hardware shop"));
        Assert.Equal(HttpStatusCode.Created, submit.Response.StatusCode);

        foreach (var approver in new[] { manager.Endpoint, admin.Endpoint, hr.Endpoint })
        {
            var message = Assert.Single(SentTo(approver));
            Assert.Equal("Expense waiting for approval", message.Title);
            Assert.Contains("Hardware shop", message.Body);
            Assert.Contains("AED 120.00", message.Body);
            Assert.Equal("/finance/expenses?view=pending&period=all", message.Url);
        }
        // Not told: someone without the approval right, or the person who raised it.
        Assert.Empty(SentTo(supervisor.Endpoint));
        Assert.Empty(SentTo(staff.Endpoint));

        // The approver's bell and menu show how many wait; an approval takes it back down.
        Assert.Equal(before + 1, (await SendAsync(HttpMethod.Get, "/api/finance/expenses/pending-count", manager.Token)).Body.GetProperty("count").GetInt32());
        var id = submit.Body.GetProperty("id").GetInt32();
        Assert.Equal(HttpStatusCode.OK, (await SendAsync(HttpMethod.Post, $"/api/finance/expenses/{id}/approve", manager.Token)).Response.StatusCode);
        Assert.Equal(before, (await SendAsync(HttpMethod.Get, "/api/finance/expenses/pending-count", manager.Token)).Body.GetProperty("count").GetInt32());

        // Only those who approve can ask.
        Assert.Equal(HttpStatusCode.Forbidden, (await SendAsync(HttpMethod.Get, "/api/finance/expenses/pending-count", supervisor.Token)).Response.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await SendAsync(HttpMethod.Get, "/api/finance/expenses/pending-count", staff.Token)).Response.StatusCode);
    }

    [Fact]
    public async Task TheSubmitter_IsToldWhenTheirExpenseIsApprovedOrRejected_AndNobodyElseIs()
    {
        var manager = await SubscribedAsync(Roles.Manager);
        var staff = await SubscribedAsync(Roles.Employee);
        var other = await SubscribedAsync(Roles.Employee);
        var account = (await TestFinance.AddAccountAsync(api.ConnectionString, opening: 5_000m)).Id;
        await using (var db = TestUsers.NewContext(api.ConnectionString))
            await db.FinAccounts.Where(a => a.Id == account).ExecuteUpdateAsync(s => s.SetProperty(a => a.StaffCanUse, true));
        var staffId = (await SendAsync(HttpMethod.Get, "/api/finance/submitters", manager.Token)).Body.EnumerateArray()
            .Single(u => u.GetProperty("username").GetString() == staff.User.Username).GetProperty("userId").GetInt32();
        await SendAsync(HttpMethod.Put, $"/api/finance/submitters/{staffId}", manager.Token, new { canSubmit = true });

        var first = (await SendAsync(HttpMethod.Post, "/api/finance/my/expenses", staff.Token, content: Form(account, 40m, "Stationery"))).Body.GetProperty("id").GetInt32();
        var second = (await SendAsync(HttpMethod.Post, "/api/finance/my/expenses", staff.Token, content: Form(account, 60m, "Taxi"))).Body.GetProperty("id").GetInt32();

        Assert.Equal(HttpStatusCode.OK, (await SendAsync(HttpMethod.Post, $"/api/finance/expenses/{first}/approve", manager.Token)).Response.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SendAsync(HttpMethod.Post, $"/api/finance/expenses/{second}/reject", manager.Token, new { reason = "No receipt" })).Response.StatusCode);

        var told = SentTo(staff.Endpoint);
        var approved = Assert.Single(told, m => m.Title == "Expense approved");
        Assert.Contains("Stationery", approved.Body);
        var rejected = Assert.Single(told, m => m.Title == "Expense rejected");
        Assert.Contains("No receipt", rejected.Body);
        Assert.All(told.Where(m => m.Title != "Expense waiting for approval"), m => Assert.Equal("/my-expenses", m.Url));
        Assert.Empty(SentTo(other.Endpoint));
    }
}
