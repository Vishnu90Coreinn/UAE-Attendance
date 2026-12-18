using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Services.Push;
using HrPayroll.Api.Tests.Helpers;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>Before a year can be closed every active partner approves it: in the app with their own password, or on paper recorded by a Manager.</summary>
public class FinanceYearApprovalTests(PushApiFixture api) : IClassFixture<PushApiFixture>
{
    // Each test has its own year, and starts with no active partners, because they share one database.

    private async Task<(HttpStatusCode Status, JsonElement Body)> SendAsync(HttpMethod method, string url, string token, object? body = null, HttpContent? content = null)
    {
        var request = new HttpRequestMessage(method, url) { Content = content ?? (body is null ? null : JsonContent.Create(body)) };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var response = await api.Client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        return (response.StatusCode, string.IsNullOrWhiteSpace(text) || response.Content.Headers.ContentType?.MediaType?.EndsWith("json", StringComparison.Ordinal) != true ? default : JsonDocument.Parse(text).RootElement);
    }

    /// <summary>A 1x1 PNG standing in for a partner's drawn signature.</summary>
    private const string Signature = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

    private static List<PushMessage> SentTo(string endpoint) => RecordingPushSender.Sent.Where(s => s.Endpoint == endpoint).Select(s => s.Message).ToList();

    private async Task<(User User, string Token, string Endpoint)> LoginAsync(string role)
    {
        var user = await TestUsers.CreateAsync(api.ConnectionString, role: role);
        var token = await TestUsers.LoginAsync(api.Client, user.Username);
        var endpoint = $"https://push.example.com/{Guid.NewGuid():N}";
        var subscription = new { endpoint, keys = new { p256dh = "BPublicKeyData", auth = "AuthData" } };
        Assert.Equal(HttpStatusCode.NoContent, (await api.SendAsync(HttpMethod.Post, "/api/push/subscribe", subscription, token)).StatusCode);
        return (user, token, endpoint);
    }

    /// <summary>A role that can see the books and approve a year, the way the partners' role is set up.</summary>
    private async Task<string> PartnerRoleAsync()
    {
        var admin = (await TestWorkers.SignInAsync(api, Roles.Administrator)).Token;
        var name = $"Partner {Guid.NewGuid():N}"[..28];
        var made = await api.PostAsync("/api/roles", new { name, description = "", isReadOnly = false, assignableByUserManagers = false, permissions = new[] { "finance.books.view", "finance.books.approveYear" } }, admin);
        Assert.Equal(HttpStatusCode.Created, made.StatusCode);
        return name;
    }

    private async Task<int> PartnerAsync(string manager, string name, int? userId = null)
    {
        var created = await SendAsync(HttpMethod.Post, "/api/finance/partners", manager, new { name = name + " " + Guid.NewGuid().ToString("N")[..6], openingCapital = 0m, userId });
        Assert.Equal(HttpStatusCode.Created, created.Status);
        return created.Body.GetProperty("id").GetInt32();
    }

    private async Task<int> SeedYearAsync(int year)
    {
        await using (var db = TestUsers.NewContext(api.ConnectionString))
            await db.FinPartners.ExecuteUpdateAsync(s => s.SetProperty(p => p.IsActive, false));
        var account = await TestFinance.AddAccountAsync(api.ConnectionString, opening: 100_000m, openingDate: new DateOnly(year, 1, 1));
        await TestFinance.AddEntryAsync(api.ConnectionString, account.Id, "Income", 30_000m, new DateOnly(year, 5, 10));
        await TestFinance.AddEntryAsync(api.ConnectionString, account.Id, "Expense", 12_000m, new DateOnly(year, 6, 1), categoryId: 5);
        return account.Id;
    }

    private static MultipartFormDataContent Paper(int partner, string note)
    {
        var form = new MultipartFormDataContent { { new StringContent(partner.ToString()), "partnerId" }, { new StringContent(note), "note" } };
        var file = new ByteArrayContent("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n"u8.ToArray());
        file.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        form.Add(file, "file", "signed.pdf");
        return form;
    }

    [Fact]
    public async Task AYear_IsClosedOnlyAfterEveryPartnerApproves_InTheAppOrOnPaper()
    {
        const int Year = 2023;   // the other test uses 2022 and closes it, so years are always closed in order
        var manager = await LoginAsync(Roles.Manager);
        var role = await PartnerRoleAsync();
        var partnerA = await LoginAsync(role);
        var outsider = await LoginAsync(role);   // holds the right but is not a partner
        var other = await LoginAsync(Roles.Supervisor);
        await SeedYearAsync(Year);
        _ = await PartnerAsync(manager.Token, "Partner A", partnerA.User.Id);
        var paperPartner = await PartnerAsync(manager.Token, "Partner B");
        await SendAsync(HttpMethod.Post, "/api/finance/ledger/sync", manager.Token);

        // Nobody has been asked, so closing is held back.
        var before = (await SendAsync(HttpMethod.Get, $"/api/finance/ledger/years/{Year}/approval", manager.Token)).Body;
        Assert.Equal("None", before.GetProperty("state").GetString());
        Assert.True(before.GetProperty("required").GetBoolean());
        var blocked = await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/close", manager.Token);
        Assert.Equal(HttpStatusCode.Conflict, blocked.Status);

        // A Manager sends it; the partner with a login is told, nobody else.
        var asked = await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/approval/request", manager.Token);
        Assert.Equal(HttpStatusCode.OK, asked.Status);
        Assert.Equal("Waiting", asked.Body.GetProperty("state").GetString());
        Assert.Equal(18_000m, asked.Body.GetProperty("net").GetDecimal());
        var told = Assert.Single(SentTo(partnerA.Endpoint));
        Assert.Contains("2023", told.Title);
        Assert.Empty(SentTo(other.Endpoint));

        // Only a linked partner can approve, and only with their own password.
        Assert.Equal(HttpStatusCode.Forbidden, (await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/approval/approve", outsider.Token, new { password = TestUsers.DefaultPassword, signature = Signature })).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/approval/approve", other.Token, new { password = "x" })).Status);
        Assert.Equal(HttpStatusCode.BadRequest, (await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/approval/approve", partnerA.Token, new { password = "wrong-password", signature = Signature })).Status);
        var mine = (await SendAsync(HttpMethod.Get, $"/api/finance/ledger/years/{Year}/approval", partnerA.Token)).Body;
        Assert.True(mine.GetProperty("canApprove").GetBoolean());
        var unsigned = await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/approval/approve", partnerA.Token, new { password = TestUsers.DefaultPassword });
        Assert.Equal(HttpStatusCode.BadRequest, unsigned.Status);
        Assert.Contains("signature", unsigned.Body.GetProperty("errors").EnumerateObject().Select(e => e.Name));
        Assert.Equal(HttpStatusCode.BadRequest, (await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/approval/approve", partnerA.Token, new { password = TestUsers.DefaultPassword, signature = "bm90IGEgcG5n" })).Status);
        var approved = await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/approval/approve", partnerA.Token, new { password = TestUsers.DefaultPassword, signature = Signature });
        Assert.Equal(HttpStatusCode.OK, approved.Status);
        Assert.Equal("Waiting", approved.Body.GetProperty("state").GetString());
        Assert.False(approved.Body.GetProperty("canApprove").GetBoolean());
        Assert.Equal(HttpStatusCode.Conflict, (await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/approval/approve", partnerA.Token, new { password = TestUsers.DefaultPassword, signature = Signature })).Status);

        // One partner is still out, so it cannot be closed, and the message says who.
        var years = (await SendAsync(HttpMethod.Get, "/api/finance/ledger/years", manager.Token)).Body;
        var row = years.EnumerateArray().Single(y => y.GetProperty("year").GetInt32() == Year);
        Assert.Contains("Waiting for 1 of 2 partners", row.GetProperty("blocker").GetString());
        Assert.Equal(HttpStatusCode.Conflict, (await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/close", manager.Token)).Status);

        // The Manager records the other partner from the signed paper; the closers are told.
        var paper = await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/approval/paper", manager.Token, content: Paper(paperPartner, "Signed at the office"));
        Assert.Equal(HttpStatusCode.OK, paper.Status);
        Assert.Equal("Approved", paper.Body.GetProperty("state").GetString());
        Assert.Contains(SentTo(manager.Endpoint), m => m.Title.Contains("approved by the partners"));
        var scan = paper.Body.GetProperty("partners").EnumerateArray().Single(p => p.GetProperty("partnerId").GetInt32() == paperPartner);
        Assert.Equal("Paper", scan.GetProperty("method").GetString());
        Assert.True(scan.GetProperty("hasFile").GetBoolean());
        var file = await api.Client.SendAsync(new HttpRequestMessage(HttpMethod.Get, $"/api/finance/ledger/years/approvals/{scan.GetProperty("approvalId").GetInt32()}/file")
            { Headers = { Authorization = new AuthenticationHeaderValue("Bearer", manager.Token) } });
        Assert.Equal(HttpStatusCode.OK, file.StatusCode);

        // The trade licence (company settings) and a partner's Emirates ID / passport number are printed when they are on file.
        var companySettings = (await SendAsync(HttpMethod.Get, "/api/documents/settings", manager.Token)).Body;
        var edited = JsonSerializer.Deserialize<Dictionary<string, object?>>(companySettings.GetRawText())!;
        edited["tradeLicense"] = "CN-1234567";
        var saved = await SendAsync(HttpMethod.Put, "/api/documents/settings", manager.Token, edited);
        Assert.True(saved.Status == HttpStatusCode.OK, saved.Body.ToString());
        var partnerName = (await SendAsync(HttpMethod.Get, "/api/finance/partners", manager.Token)).Body.GetProperty("partners").EnumerateArray()
            .Single(p => p.GetProperty("id").GetInt32() == paperPartner).GetProperty("name").GetString();
        var withId = await SendAsync(HttpMethod.Put, $"/api/finance/partners/{paperPartner}", manager.Token, new { name = partnerName, idNumber = "784-1990-1234567-1" });
        Assert.Equal(HttpStatusCode.OK, withId.Status);
        Assert.Equal("784-1990-1234567-1", withId.Body.GetProperty("idNumber").GetString());

        // The agreement prints with the figures and both partners.
        var pdf = await api.Client.SendAsync(new HttpRequestMessage(HttpMethod.Get, $"/api/finance/ledger/years/{Year}/approval/agreement")
            { Headers = { Authorization = new AuthenticationHeaderValue("Bearer", manager.Token) } });
        Assert.Equal("application/pdf", pdf.Content.Headers.ContentType?.MediaType);
        using (var document = UglyToad.PdfPig.PdfDocument.Open(await pdf.Content.ReadAsByteArrayAsync()))
        {
            var text = string.Join(" ", document.GetPages().SelectMany(p => p.GetWords()).Select(w => w.Text));
            Assert.Contains("DISCHARGE", text);
            Assert.Contains("18,000.00", text);
            Assert.Contains("31 December 2023", text);
            Assert.Contains("Signed", text);
            Assert.Contains("CN-1234567", text);
            Assert.NotEmpty(document.GetPages().SelectMany(pg => pg.GetImages()));
            Assert.Contains("784-1990-1234567-1", text);
        }

        Assert.Equal(HttpStatusCode.OK, (await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/close", manager.Token)).Status);

        // Reopening sends it back: the partners approve afresh before it can be closed again.
        var admin = (await TestWorkers.SignInAsync(api, Roles.Administrator)).Token;
        Assert.Equal(HttpStatusCode.OK, (await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/reopen", admin, new { reason = "Correction" })).Status);
        Assert.Equal("None", (await SendAsync(HttpMethod.Get, $"/api/finance/ledger/years/{Year}/approval", manager.Token)).Body.GetProperty("state").GetString());
        Assert.Equal(HttpStatusCode.Conflict, (await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/close", manager.Token)).Status);
    }

    [Fact]
    public async Task ApprovalsStopCounting_WhenTheBooksChangeAfterwards()
    {
        const int Year = 2022;
        var manager = await LoginAsync(Roles.Manager);
        var role = await PartnerRoleAsync();
        var partner = await LoginAsync(role);
        var account = await SeedYearAsync(Year);
        await PartnerAsync(manager.Token, "Solo", partner.User.Id);
        await SendAsync(HttpMethod.Post, "/api/finance/ledger/sync", manager.Token);

        Assert.Equal(HttpStatusCode.OK, (await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/approval/request", manager.Token)).Status);
        Assert.Equal("Approved", (await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/approval/approve", partner.Token, new { password = TestUsers.DefaultPassword, signature = Signature })).Body.GetProperty("state").GetString());

        // A new expense dated in the year: what the partner approved is not what the books say now.
        await TestFinance.AddEntryAsync(api.ConnectionString, account, "Expense", 500m, new DateOnly(Year, 7, 1), categoryId: 5);
        await SendAsync(HttpMethod.Post, "/api/finance/ledger/sync", manager.Token);
        var changed = (await SendAsync(HttpMethod.Get, $"/api/finance/ledger/years/{Year}/approval", manager.Token)).Body;
        Assert.Equal("Changed", changed.GetProperty("state").GetString());
        Assert.All(changed.GetProperty("partners").EnumerateArray(), p => Assert.Equal("Waiting", p.GetProperty("status").GetString()));
        Assert.Equal(HttpStatusCode.Conflict, (await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/close", manager.Token)).Status);

        // Sending it again starts fresh, with the new figures.
        var again = await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/approval/request", manager.Token);
        Assert.Equal("Waiting", again.Body.GetProperty("state").GetString());
        Assert.Equal(17_500m, again.Body.GetProperty("net").GetDecimal());
        Assert.Equal("Approved", (await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/approval/approve", partner.Token, new { password = TestUsers.DefaultPassword, signature = Signature })).Body.GetProperty("state").GetString());
        Assert.Equal(HttpStatusCode.OK, (await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{Year}/close", manager.Token)).Status);
    }

    [Fact]
    public async Task APartnerLogin_CanBelongToOnePartnerOnly_AndAYearNotOverCannotBeSent()
    {
        var manager = (await TestWorkers.SignInAsync(api, Roles.Manager)).Token;
        await using (var db = TestUsers.NewContext(api.ConnectionString))
            await db.FinPartners.ExecuteUpdateAsync(s => s.SetProperty(p => p.IsActive, false));
        var user = await TestUsers.CreateAsync(api.ConnectionString, role: Roles.Supervisor);
        await PartnerAsync(manager, "One", user.Id);
        var second = await SendAsync(HttpMethod.Post, "/api/finance/partners", manager, new { name = "Two " + Guid.NewGuid().ToString("N")[..6], openingCapital = 0m, userId = user.Id });
        Assert.Equal(HttpStatusCode.BadRequest, second.Status);
        Assert.True(second.Body.GetProperty("errors").TryGetProperty("userId", out _));

        var future = DateTime.UtcNow.Year;
        var early = await SendAsync(HttpMethod.Post, $"/api/finance/ledger/years/{future}/approval/request", manager);
        Assert.Equal(HttpStatusCode.Conflict, early.Status);
    }
}
