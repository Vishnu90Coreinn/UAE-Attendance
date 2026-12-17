using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Tests.Helpers;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>The cheque register: issued and received cheques, post-dated ones, status changes, and what the overview shows.</summary>
public class FinanceChequeTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private static string D(DateOnly date) => date.ToString("yyyy-MM-dd");
    private async Task<string> ManagerAsync() => (await TestWorkers.SignInAsync(api, Roles.Manager)).Token;

    private HttpRequestMessage Req(HttpMethod method, string url, string token, HttpContent? content = null)
    {
        var r = new HttpRequestMessage(method, url) { Content = content };
        r.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return r;
    }

    private async Task<int> BankAsync() => (await TestFinance.AddAccountAsync(api.ConnectionString, opening: 30_000m)).Id;

    private async Task<string> RoleUserAsync(params string[] keys)
    {
        var admin = (await TestWorkers.SignInAsync(api, Roles.Administrator)).Token;
        var name = $"Role {Guid.NewGuid():N}"[..30];
        Assert.Equal(HttpStatusCode.Created, (await api.PostAsync("/api/roles", new { name, description = "", isReadOnly = false, assignableByUserManagers = false, permissions = keys }, admin)).StatusCode);
        var username = TestUsers.UniqueName();
        Assert.Equal(HttpStatusCode.Created, (await api.PostAsync("/api/users", new { username, password = TestUsers.DefaultPassword, role = name }, admin)).StatusCode);
        return await TestUsers.LoginAsync(api.Client, username);
    }

    [Fact]
    public async Task AddingAndChangingACheque_AreSeparateRights()
    {
        var manager = await ManagerAsync();
        var account = await BankAsync();
        var adder = await RoleUserAsync("finance.cheques.view", "finance.cheques.add");
        var changer = await RoleUserAsync("finance.cheques.view", "finance.cheques.edit");

        // Adding does not allow changing, and changing does not allow adding.
        Assert.Equal(HttpStatusCode.Forbidden, (await api.Client.SendAsync(Req(HttpMethod.Post, "/api/finance/cheques", changer, JsonContent.Create(new
        {
            direction = "Issued", serial = "SPLIT-0", amount = 50m, partyName = "Someone", issueDate = D(TestFinance.Today.AddDays(-10)), dueDate = D(TestFinance.Today), accountId = account,
        })))).StatusCode);
        var created = await IssueAsync(adder, account, "SPLIT-1", 100m);
        Assert.Equal(HttpStatusCode.Created, created.Response.StatusCode);
        var id = created.Body.GetProperty("id").GetInt32();
        var change = new { direction = "Issued", serial = "SPLIT-1", amount = 120m, partyName = "Someone", issueDate = D(TestFinance.Today.AddDays(-10)), dueDate = D(TestFinance.Today.AddDays(3)), accountId = account };
        Assert.Equal(HttpStatusCode.Forbidden, (await api.Client.SendAsync(Req(HttpMethod.Put, $"/api/finance/cheques/{id}", adder, JsonContent.Create(change)))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.Client.SendAsync(Req(HttpMethod.Put, $"/api/finance/cheques/{id}", changer, JsonContent.Create(change)))).StatusCode);

        // Whoever adds a cheque can attach its photo; taking a file off is a change.
        var form = new MultipartFormDataContent();
        var file = new ByteArrayContent("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n"u8.ToArray());
        file.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        form.Add(file, "files", "cheque.pdf");
        var uploaded = await api.Client.SendAsync(Req(HttpMethod.Post, $"/api/finance/cheques/{id}/files", adder, form));
        Assert.Equal(HttpStatusCode.OK, uploaded.StatusCode);
        var fileId = (await TestWorkers.ReadJsonAsync(uploaded)).GetProperty("files")[0].GetProperty("id").GetInt32();
        Assert.Equal(HttpStatusCode.Forbidden, (await api.Client.SendAsync(Req(HttpMethod.Delete, $"/api/finance/cheques/{id}/files/{fileId}", adder))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.Client.SendAsync(Req(HttpMethod.Delete, $"/api/finance/cheques/{id}/files/{fileId}", changer))).StatusCode);
        _ = manager;
    }

    [Fact]
    public async Task List_PagesKeepFilteredCommitmentsAndOverdueCount()
    {
        var token = await ManagerAsync();
        var account = await BankAsync();
        await IssueAsync(token, account, "PAGE-1", 100m, dueInDays: -1);
        await IssueAsync(token, account, "PAGE-2", 200m, dueInDays: 2);
        var response = await api.Client.SendAsync(Req(HttpMethod.Get, $"/api/finance/cheques?accountId={account}&page=2&pageSize=1", token));
        var body = await TestWorkers.ReadJsonAsync(response);
        Assert.Single(body.GetProperty("items").EnumerateArray());
        Assert.Equal("PAGE-2", body.GetProperty("items")[0].GetProperty("serial").GetString());
        Assert.Equal(2, body.GetProperty("count").GetInt32());
        Assert.Equal(300m, body.GetProperty("openIssued").GetDecimal());
        Assert.Equal(1, body.GetProperty("overdueCount").GetInt32());
        Assert.False(body.GetProperty("truncated").GetBoolean());
        Assert.Equal(HttpStatusCode.BadRequest, (await api.Client.SendAsync(Req(HttpMethod.Get, "/api/finance/cheques?page=0", token))).StatusCode);
    }

    private async Task<(HttpResponseMessage Response, JsonElement Body)> PostAsync(string token, string url, object body)
    {
        var response = await api.Client.SendAsync(Req(HttpMethod.Post, url, token, JsonContent.Create(body)));
        return (response, await TestWorkers.ReadJsonAsync(response));
    }

    private Task<(HttpResponseMessage Response, JsonElement Body)> IssueAsync(string token, int account, string serial, decimal amount, int dueInDays = 0, string party = "M S K Luxuries Properties") =>
        PostAsync(token, "/api/finance/cheques", new
        {
            direction = "Issued", serial, amount, partyName = party, issueDate = D(TestFinance.Today.AddDays(-10)), dueDate = D(TestFinance.Today.AddDays(dueInDays)), accountId = account,
        });

    [Fact]
    public async Task Issue_SavesTheCheque_AsIssued_AuditsIt_AndChangesNoBalance()
    {
        var token = await ManagerAsync();
        var account = await BankAsync();

        var (response, body) = await IssueAsync(token, account, "000004", 12_000m);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Equal("Issued", body.GetProperty("status").GetString());
        Assert.True(body.GetProperty("isOpen").GetBoolean());
        Assert.Equal(["Delivered", "Cancelled"], body.GetProperty("nextStatuses").EnumerateArray().Select(s => s.GetString()));
        Assert.Single(await TestFinance.AuditAsync(api.ConnectionString, "FinChequeCreated", body.GetProperty("id").GetInt32().ToString()));
        var accounts = await (await api.Client.SendAsync(Req(HttpMethod.Get, "/api/finance/accounts", token))).Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(30_000m, accounts.EnumerateArray().Single(a => a.GetProperty("id").GetInt32() == account).GetProperty("balance").GetDecimal());   // a cheque is not an expense
    }

    [Fact]
    public async Task Issue_RefusesBadFields_ACashAccount_AndARepeatedSerialOnTheSameAccount()
    {
        var token = await ManagerAsync();
        var account = await BankAsync();
        var cash = (await TestFinance.AddAccountAsync(api.ConnectionString, kind: "Cash")).Id;
        await IssueAsync(token, account, "777", 100m);

        Assert.Equal(HttpStatusCode.BadRequest, (await IssueAsync(token, account, "777", 100m)).Response.StatusCode);   // same book, same number
        var otherBank = await BankAsync();
        Assert.Equal(HttpStatusCode.Created, (await IssueAsync(token, otherBank, "777", 100m)).Response.StatusCode);   // another account may reuse it
        var (cashResponse, cashBody) = await IssueAsync(token, cash, "778", 100m);
        Assert.Equal(HttpStatusCode.BadRequest, cashResponse.StatusCode);
        Assert.True(cashBody.GetProperty("errors").TryGetProperty("accountId", out _));

        var (bad, badBody) = await PostAsync(token, "/api/finance/cheques", new { direction = "Issued", serial = "", amount = 0, partyName = "", issueDate = D(TestFinance.Today), dueDate = D(TestFinance.Today.AddDays(-1)), accountId = account });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        var errors = badBody.GetProperty("errors");
        foreach (var field in new[] { "serial", "amount", "partyName", "dueDate" }) Assert.True(errors.TryGetProperty(field, out _), field);
        Assert.Equal(HttpStatusCode.BadRequest, (await PostAsync(token, "/api/finance/cheques", new { direction = "Sideways" })).Response.StatusCode);
    }

    [Fact]
    public async Task IssuedFlow_ThroughDeliveredToCleared_AndFinalStatusesStayFinal()
    {
        var token = await ManagerAsync();
        var account = await BankAsync();
        var (_, cheque) = await IssueAsync(token, account, "F1", 500m);
        var id = cheque.GetProperty("id").GetInt32();

        Assert.Equal(HttpStatusCode.Conflict, (await PostAsync(token, $"/api/finance/cheques/{id}/status", new { status = "Cleared" })).Response.StatusCode);   // not handed over yet
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(token, $"/api/finance/cheques/{id}/status", new { status = "Delivered" })).Response.StatusCode);
        var (cleared, body) = await PostAsync(token, $"/api/finance/cheques/{id}/status", new { status = "Cleared", date = D(TestFinance.Today) });
        Assert.Equal(HttpStatusCode.OK, cleared.StatusCode);
        Assert.False(body.GetProperty("isOpen").GetBoolean());
        Assert.Empty(body.GetProperty("nextStatuses").EnumerateArray());
        Assert.Equal(HttpStatusCode.Conflict, (await PostAsync(token, $"/api/finance/cheques/{id}/status", new { status = "Bounced", note = "x" })).Response.StatusCode);
        var edit = await api.Client.SendAsync(Req(HttpMethod.Put, $"/api/finance/cheques/{id}", token, JsonContent.Create(new { })));
        Assert.Equal(HttpStatusCode.Conflict, edit.StatusCode);   // a cleared cheque is a record
        Assert.Equal(2, (await TestFinance.AuditAsync(api.ConnectionString, "FinChequeStatusChanged", id.ToString())).Count);
    }

    [Fact]
    public async Task BouncedAndCancelled_NeedAReason_AndReceivedChequesFollowTheirOwnFlow()
    {
        var token = await ManagerAsync();
        var account = await BankAsync();
        var (_, received) = await PostAsync(token, "/api/finance/cheques", new
        {
            direction = "Received", serial = "R-1", amount = 8_000m, partyName = "One by Binghatti", issueDate = D(TestFinance.Today), dueDate = D(TestFinance.Today.AddDays(10)), accountId = account,
        });
        var id = received.GetProperty("id").GetInt32();
        Assert.Equal("Received", received.GetProperty("status").GetString());

        Assert.Equal(HttpStatusCode.Conflict, (await PostAsync(token, $"/api/finance/cheques/{id}/status", new { status = "Delivered" })).Response.StatusCode);   // that is for issued cheques
        await PostAsync(token, $"/api/finance/cheques/{id}/status", new { status = "Deposited" });
        Assert.Equal(HttpStatusCode.BadRequest, (await PostAsync(token, $"/api/finance/cheques/{id}/status", new { status = "Bounced" })).Response.StatusCode);
        var (ok, body) = await PostAsync(token, $"/api/finance/cheques/{id}/status", new { status = "Bounced", note = "Insufficient funds" });
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        Assert.Equal("Insufficient funds", body.GetProperty("statusNote").GetString());
    }

    [Fact]
    public async Task ListAndSummary_ShowPostDatedCommitments_AndOverdueOnes()
    {
        var token = await ManagerAsync();
        var account = await BankAsync();
        await IssueAsync(token, account, "S-soon", 1_000m, dueInDays: 10);
        await IssueAsync(token, account, "S-late", 10_000m, dueInDays: 120);
        await IssueAsync(token, account, "S-over", 250m, dueInDays: -3);
        var (_, done) = await IssueAsync(token, account, "S-done", 9_999m, dueInDays: 5);
        var doneId = done.GetProperty("id").GetInt32();
        await PostAsync(token, $"/api/finance/cheques/{doneId}/status", new { status = "Cancelled", note = "Written twice" });

        var list = await (await api.Client.SendAsync(Req(HttpMethod.Get, $"/api/finance/cheques?direction=Issued&openOnly=true&accountId={account}", token))).Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(11_250m, list.GetProperty("openIssued").GetDecimal());   // the cancelled one is not a commitment
        var items = list.GetProperty("items").EnumerateArray().ToList();
        Assert.Equal(["S-over", "S-soon", "S-late"], items.Select(i => i.GetProperty("serial").GetString()));   // by due date
        Assert.True(items[0].GetProperty("isOverdue").GetBoolean());
        Assert.True(items[2].GetProperty("isPostDated").GetBoolean());

        var summary = await (await api.Client.SendAsync(Req(HttpMethod.Get, "/api/finance/cheques/summary", token))).Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(summary.GetProperty("dueSoonIssued").GetDecimal() >= 1_000m);
        Assert.True(summary.GetProperty("laterIssued").GetDecimal() >= 10_000m);
        Assert.True(summary.GetProperty("overdueCount").GetInt32() >= 1);
    }

    [Fact]
    public async Task Link_ToAnActiveExpense_Only_AndOnlyOnce()
    {
        var token = await ManagerAsync();
        var account = await BankAsync();
        var expense = await TestFinance.AddEntryAsync(api.ConnectionString, account, "Expense", 12_000m);
        var income = await TestFinance.AddEntryAsync(api.ConnectionString, account, "Income", 50m);
        var voided = await TestFinance.AddEntryAsync(api.ConnectionString, account, "Expense", 70m, status: "Voided");

        Assert.Equal(HttpStatusCode.BadRequest, (await PostAsync(token, "/api/finance/cheques", new { direction = "Issued", serial = "L1", amount = 1m, partyName = "x", issueDate = D(TestFinance.Today), dueDate = D(TestFinance.Today), accountId = account, entryId = income.Id })).Response.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await PostAsync(token, "/api/finance/cheques", new { direction = "Issued", serial = "L2", amount = 1m, partyName = "x", issueDate = D(TestFinance.Today), dueDate = D(TestFinance.Today), accountId = account, entryId = voided.Id })).Response.StatusCode);
        var (ok, body) = await PostAsync(token, "/api/finance/cheques", new { direction = "Issued", serial = "L3", amount = 12_000m, partyName = "x", issueDate = D(TestFinance.Today), dueDate = D(TestFinance.Today), accountId = account, entryId = expense.Id });
        Assert.Equal(HttpStatusCode.Created, ok.StatusCode);
        Assert.Equal(expense.EntryNo, body.GetProperty("entryNo").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, (await PostAsync(token, "/api/finance/cheques", new { direction = "Issued", serial = "L4", amount = 12_000m, partyName = "x", issueDate = D(TestFinance.Today), dueDate = D(TestFinance.Today), accountId = account, entryId = expense.Id })).Response.StatusCode);
    }

    [Fact]
    public async Task Update_FixesAnOpenCheque()
    {
        var token = await ManagerAsync();
        var account = await BankAsync();
        var (_, cheque) = await IssueAsync(token, account, "U1", 100m, dueInDays: 5);
        var id = cheque.GetProperty("id").GetInt32();

        var response = await api.Client.SendAsync(Req(HttpMethod.Put, $"/api/finance/cheques/{id}", token, JsonContent.Create(new
        {
            serial = "U1", amount = 150m, partyName = "Corrected Name", issueDate = D(TestFinance.Today.AddDays(-2)), dueDate = D(TestFinance.Today.AddDays(30)), accountId = account,
        })));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await TestWorkers.ReadJsonAsync(response);
        Assert.Equal(150m, body.GetProperty("amount").GetDecimal());
        Assert.Equal("Corrected Name", body.GetProperty("partyName").GetString());
        Assert.Single(await TestFinance.AuditAsync(api.ConnectionString, "FinChequeUpdated", id.ToString()));
    }

    [Fact]
    public async Task Access_ManagerWrites_PartnerReads_OthersAreRefused()
    {
        var partner = (await TestWorkers.SignInAsync(api, Roles.Viewer)).Token;
        Assert.Equal(HttpStatusCode.OK, (await api.Client.SendAsync(Req(HttpMethod.Get, "/api/finance/cheques", partner))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.Client.SendAsync(Req(HttpMethod.Get, "/api/finance/cheques/summary", partner))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(partner, "/api/finance/cheques", new { direction = "Issued" })).Response.StatusCode);
        var supervisor = (await TestWorkers.SignInAsync(api, Roles.Supervisor)).Token;
        Assert.Equal(HttpStatusCode.Forbidden, (await api.Client.SendAsync(Req(HttpMethod.Get, "/api/finance/cheques", supervisor))).StatusCode);
    }

    private static readonly byte[] ChequePdf = "%PDF-1.4 cheque copy"u8.ToArray();
    // The first bytes of a JPEG and a PNG: enough for the file to be recognised by its content.
    private static readonly byte[] ChequeJpeg = [0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01];
    private static readonly byte[] ChequePng = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D];

    private async Task<(HttpStatusCode Status, JsonElement Body)> UploadAsync(string token, int cheque, params (string Name, byte[] Bytes)[] files)
    {
        var content = new MultipartFormDataContent();
        foreach (var (name, bytes) in files) content.Add(new ByteArrayContent(bytes), "files", name);
        var response = await api.Client.SendAsync(Req(HttpMethod.Post, $"/api/finance/cheques/{cheque}/files", token, content));
        var text = await response.Content.ReadAsStringAsync();
        return (response.StatusCode, string.IsNullOrWhiteSpace(text) ? default : JsonDocument.Parse(text).RootElement);
    }

    [Fact]
    public async Task ThePhotoOrPdfOfACheque_CanBeKept_ListedWithIt_ReadBack_AndRemoved()
    {
        var token = await ManagerAsync();
        var account = await BankAsync();
        var cheque = (await IssueAsync(token, account, "FILE-1", 500m)).Body.GetProperty("id").GetInt32();
        Assert.Equal(0, (await TestWorkers.ReadJsonAsync(await api.Client.SendAsync(Req(HttpMethod.Get, $"/api/finance/cheques/{cheque}", token)))).GetProperty("files").GetArrayLength());

        var added = await UploadAsync(token, cheque, ("front.jpg", ChequeJpeg), ("scan.pdf", ChequePdf));
        Assert.Equal(HttpStatusCode.OK, added.Status);
        var files = added.Body.GetProperty("files").EnumerateArray().ToList();
        Assert.Equal(["front.jpg", "scan.pdf"], files.Select(f => f.GetProperty("fileName").GetString()));
        Assert.Equal(["image/jpeg", "application/pdf"], files.Select(f => f.GetProperty("contentType").GetString()));

        // The register lists the files with each cheque, so the screen needs no second call.
        var list = await TestWorkers.ReadJsonAsync(await api.Client.SendAsync(Req(HttpMethod.Get, $"/api/finance/cheques?accountId={account}", token)));
        Assert.Equal(2, list.GetProperty("items")[0].GetProperty("files").GetArrayLength());

        var fileId = files[1].GetProperty("id").GetInt32();
        var download = await api.Client.SendAsync(Req(HttpMethod.Get, $"/api/finance/cheques/files/{fileId}", token));
        Assert.Equal(HttpStatusCode.OK, download.StatusCode);
        Assert.Equal(ChequePdf, await download.Content.ReadAsByteArrayAsync());

        var removed = await TestWorkers.ReadJsonAsync(await api.Client.SendAsync(Req(HttpMethod.Delete, $"/api/finance/cheques/{cheque}/files/{fileId}", token)));
        Assert.Equal(1, removed.GetProperty("files").GetArrayLength());
        Assert.Equal(HttpStatusCode.NotFound, (await api.Client.SendAsync(Req(HttpMethod.Get, $"/api/finance/cheques/files/{fileId}", token))).StatusCode);
    }

    [Fact]
    public async Task AChequeFile_IsJudgedByItsBytes_LimitedInNumber_AndNotKeptOnACancelledCheque()
    {
        var token = await ManagerAsync();
        var account = await BankAsync();
        var cheque = (await IssueAsync(token, account, "FILE-2", 500m)).Body.GetProperty("id").GetInt32();

        var script = await UploadAsync(token, cheque, ("cheque.jpg", "<script>alert(1)</script>"u8.ToArray()));
        Assert.Equal(HttpStatusCode.BadRequest, script.Status);                       // not a picture, whatever it is called
        Assert.Equal(HttpStatusCode.BadRequest, (await UploadAsync(token, cheque)).Status);   // nothing chosen
        Assert.Equal(HttpStatusCode.BadRequest, (await UploadAsync(token, cheque, ("big.png", [.. ChequePng, .. new byte[6 * 1024 * 1024]]))).Status);
        Assert.Equal(HttpStatusCode.BadRequest, (await UploadAsync(token, cheque, [.. Enumerable.Range(0, 6).Select(i => ($"f{i}.pdf", ChequePdf))])).Status);
        Assert.Equal(HttpStatusCode.OK, (await UploadAsync(token, cheque, ("ok.png", ChequePng))).Status);

        var (_, cancelled) = await PostAsync(token, $"/api/finance/cheques/{cheque}/status", new { status = "Cancelled", date = D(TestFinance.Today), note = "Written twice" });
        Assert.Equal("Cancelled", cancelled.GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.Conflict, (await UploadAsync(token, cheque, ("late.pdf", ChequePdf))).Status);
    }

    [Fact]
    public async Task ChequeFiles_FollowTheChequePermissions()
    {
        var token = await ManagerAsync();
        var account = await BankAsync();
        var cheque = (await IssueAsync(token, account, "FILE-3", 500m)).Body.GetProperty("id").GetInt32();
        var fileId = (await UploadAsync(token, cheque, ("front.jpg", ChequeJpeg))).Body.GetProperty("files")[0].GetProperty("id").GetInt32();

        var supervisor = (await TestWorkers.SignInAsync(api, Roles.Supervisor)).Token;   // no finance access at all
        Assert.Equal(HttpStatusCode.Forbidden, (await UploadAsync(supervisor, cheque, ("x.jpg", ChequeJpeg))).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.Client.SendAsync(Req(HttpMethod.Get, $"/api/finance/cheques/files/{fileId}", supervisor))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.Client.SendAsync(Req(HttpMethod.Delete, $"/api/finance/cheques/{cheque}/files/{fileId}", supervisor))).StatusCode);
    }
}
