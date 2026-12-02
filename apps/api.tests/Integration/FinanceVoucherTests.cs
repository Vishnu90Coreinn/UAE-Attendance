using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Tests.Helpers;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>Receipt and payment vouchers: issued by themselves for money and cheques, one per piece of money, never deleted.</summary>
public class FinanceVoucherTests(ReceiptsFixture api) : IClassFixture<ReceiptsFixture>
{
    private static string D(DateOnly date) => date.ToString("yyyy-MM-dd");
    private async Task<string> ManagerAsync() => (await TestWorkers.SignInAsync(api, Roles.Manager)).Token;

    private async Task<(HttpStatusCode Status, JsonElement Body)> SendAsync(HttpMethod method, string url, string token, object? body = null, HttpContent? content = null)
    {
        var request = new HttpRequestMessage(method, url) { Content = content ?? (body is null ? null : JsonContent.Create(body)) };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var response = await api.Client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        return (response.StatusCode, text.Length == 0 ? default : JsonDocument.Parse(text).RootElement.Clone());
    }

    private async Task<int> AccountAsync(string kind = FinAccountKinds.Bank) => (await TestFinance.AddAccountAsync(api.ConnectionString, opening: 90_000m, kind: kind)).Id;

    private static MultipartFormDataContent Form(int account, decimal amount, string party, int category, string? notes)
    {
        var form = new MultipartFormDataContent
        {
            { new StringContent(D(TestFinance.Today)), "entryDate" },
            { new StringContent(category.ToString()), "categoryId" },
            { new StringContent(account.ToString()), "accountId" },
            { new StringContent(amount.ToString(System.Globalization.CultureInfo.InvariantCulture)), "amount" },
            { new StringContent(party), "party" },
        };
        if (notes is not null) form.Add(new StringContent(notes), "notes");
        var file = new ByteArrayContent("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n"u8.ToArray());
        file.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        form.Add(file, "files", "r.pdf");
        return form;
    }

    private async Task<int> EntryAsync(string token, string kind, int account, decimal amount, string party, string? notes = "Glass works")
    {
        var (status, body) = await SendAsync(HttpMethod.Post, $"/api/finance/{kind}", token, content: Form(account, amount, party, kind == "income" ? 10 : 1, notes));
        Assert.True(status == HttpStatusCode.Created, body.ToString());
        return body.GetProperty("id").GetInt32();
    }

    private async Task<int> ChequeAsync(string token, string direction, int account, string serial, decimal amount, int? entryId = null, string party = "Al Noor Trading")
    {
        var (status, body) = await SendAsync(HttpMethod.Post, "/api/finance/cheques", token, new
        {
            direction, serial, amount, partyName = party, issueDate = D(TestFinance.Today), dueDate = D(TestFinance.Today.AddDays(30)), accountId = account, entryId,
            drawerBank = direction == "Received" ? "Emirates NBD" : null,
        });
        Assert.True(status == HttpStatusCode.Created, body.ToString());
        return body.GetProperty("id").GetInt32();
    }

    private async Task<List<JsonElement>> VouchersAsync(string token, string query)
    {
        var (status, body) = await SendAsync(HttpMethod.Get, $"/api/finance/vouchers?{query}", token);
        Assert.Equal(HttpStatusCode.OK, status);
        return body.GetProperty("items").EnumerateArray().ToList();
    }

    private static string? S(JsonElement e, string name) => e.GetProperty(name).GetString();
    private static int N(JsonElement e) => e.GetProperty("number").GetInt32();
    private static bool Live(JsonElement e) => e.GetProperty("voidKind").ValueKind == JsonValueKind.Null;

    [Fact]
    public async Task ExpenseAndIncome_EachGetAVoucher_NumberedInTheirOwnRun()
    {
        var token = await ManagerAsync();
        var cash = await AccountAsync(FinAccountKinds.Cash);
        var bank = await AccountAsync();

        var first = await EntryAsync(token, "expenses", cash, 120.50m, "Royal Palm");
        var second = await EntryAsync(token, "expenses", bank, 80m, "DEWA", notes: null);
        var received = await EntryAsync(token, "income", bank, 500m, "One by Binghatti");

        var payment = Assert.Single(await VouchersAsync(token, $"entryId={first}"));
        Assert.Equal("Payment", S(payment, "type"));
        Assert.Equal("Cash", S(payment, "method"));
        Assert.Equal("Glass works", S(payment, "purpose"));
        Assert.Equal("Royal Palm", S(payment, "party"));
        Assert.Equal(120.50m, payment.GetProperty("amount").GetDecimal());
        Assert.Equal("One Hundred Twenty Dirhams and Fifty Fils", S(payment, "amountInWords"));
        Assert.StartsWith("PV-", S(payment, "code"));

        var next = Assert.Single(await VouchersAsync(token, $"entryId={second}"));
        Assert.Equal(N(payment) + 1, N(next));
        Assert.Equal("Bank transfer", S(next, "method"));
        Assert.Equal("Company expenses", S(next, "purpose"));

        var receipt = Assert.Single(await VouchersAsync(token, $"entryId={received}"));
        Assert.Equal("Receipt", S(receipt, "type"));

        var (status, document) = await SendAsync(HttpMethod.Get, $"/api/finance/vouchers/{receipt.GetProperty("id").GetInt32()}", token);
        Assert.Equal(HttpStatusCode.OK, status);
        Assert.False(string.IsNullOrEmpty(S(document.GetProperty("company"), "companyName")));
    }

    [Fact]
    public async Task SalaryAndAdvanceVouchers_CanBeListedApart_WithTheirOwnTotals()
    {
        var token = await ManagerAsync();
        var bank = await AccountAsync();
        var party = "Cat " + Guid.NewGuid().ToString("N")[..8];
        var salary = await EntryAsync(token, "expenses", bank, 300m, party);
        var advance = await EntryAsync(token, "expenses", bank, 100m, party);
        var other = await EntryAsync(token, "expenses", bank, 50m, party);
        await VouchersAsync(token, $"q={Uri.EscapeDataString(party)}");   // issues them
        await using (var db = TestUsers.NewContext(api.ConnectionString))
        {
            (await db.FinEntries.FindAsync(salary))!.CategoryId = 4;   // Monthly Salary
            (await db.FinEntries.FindAsync(advance))!.CategoryId = 3;  // Salary Advance
            await db.SaveChangesAsync();
        }

        foreach (var (category, entry, total, kind) in new (string, int, decimal, string?)[] { ("Salary", salary, 300m, "Salary"), ("Advance", advance, 100m, "Advance"), ("Other", other, 50m, null) })
        {
            var (status, body) = await SendAsync(HttpMethod.Get, $"/api/finance/vouchers?q={Uri.EscapeDataString(party)}&category={category}", token);
            Assert.Equal(HttpStatusCode.OK, status);
            var item = Assert.Single(body.GetProperty("items").EnumerateArray());
            Assert.Equal(entry, item.GetProperty("entryId").GetInt32());
            Assert.Equal(kind, S(item, "salaryKind"));
            Assert.Equal(total, body.GetProperty("paymentTotal").GetDecimal());
        }
    }

    [Fact]
    public async Task VoidingAnExpense_VoidsItsVoucher_AndKeepsTheNumber()
    {
        var token = await ManagerAsync();
        var account = await AccountAsync();
        var entry = await EntryAsync(token, "expenses", account, 60m, "Taxi");
        var before = Assert.Single(await VouchersAsync(token, $"entryId={entry}"));

        Assert.Equal(HttpStatusCode.OK, (await SendAsync(HttpMethod.Post, $"/api/finance/expenses/{entry}/void", token, new { reason = "Entered twice" })).Status);

        var after = Assert.Single(await VouchersAsync(token, $"entryId={entry}"));
        Assert.Equal(N(before), N(after));
        Assert.Equal("Voided", S(after, "voidKind"));
        Assert.Equal("Entered twice", S(after, "voidReason"));
        var update = await SendAsync(HttpMethod.Put, $"/api/finance/vouchers/{after.GetProperty("id").GetInt32()}", token, new { purpose = "x", method = "Cash" });
        Assert.Equal(HttpStatusCode.Conflict, update.Status);
        var next = await EntryAsync(token, "expenses", account, 60m, "Taxi");
        Assert.Equal(N(after) + 1, N(Assert.Single(await VouchersAsync(token, $"entryId={next}"))));
    }

    [Fact]
    public async Task ReceivedCheque_GetsAReceiptVoucher_MarkedBouncedWhenItBounces()
    {
        var token = await ManagerAsync();
        var account = await AccountAsync();
        var cheque = await ChequeAsync(token, "Received", account, "RC-100", 8_000m);

        var voucher = Assert.Single(await VouchersAsync(token, $"chequeId={cheque}"));
        Assert.Equal("Receipt", S(voucher, "type"));
        Assert.Equal("Cheque", S(voucher, "method"));
        Assert.Equal("RC-100", S(voucher, "chequeNo"));
        Assert.Equal("Emirates NBD", S(voucher, "bankName"));
        Assert.Equal(D(TestFinance.Today.AddDays(30)), S(voucher, "chequeDate"));
        Assert.Equal("Al Noor Trading", S(voucher, "party"));

        await SendAsync(HttpMethod.Post, $"/api/finance/cheques/{cheque}/status", token, new { status = "Deposited" });
        Assert.True(Live(Assert.Single(await VouchersAsync(token, $"chequeId={cheque}"))));
        await SendAsync(HttpMethod.Post, $"/api/finance/cheques/{cheque}/status", token, new { status = "Bounced", note = "No funds" });

        var bounced = Assert.Single(await VouchersAsync(token, $"chequeId={cheque}"));
        Assert.Equal("Bounced", S(bounced, "voidKind"));
        Assert.Contains("No funds", S(bounced, "voidReason"));
    }

    [Fact]
    public async Task ChequeAddedForARecordedExpense_SharesItsVoucher()
    {
        var token = await ManagerAsync();
        var account = await AccountAsync();
        var entry = await EntryAsync(token, "expenses", account, 1_000m, "Gulf Glass");
        var before = Assert.Single(await VouchersAsync(token, $"entryId={entry}"));

        var cheque = await ChequeAsync(token, "Issued", account, "000321", 1_000m, entry, "Gulf Glass");

        var after = Assert.Single(await VouchersAsync(token, $"entryId={entry}"));
        Assert.Equal(before.GetProperty("id").GetInt32(), after.GetProperty("id").GetInt32());
        Assert.Equal("Cheque", S(after, "method"));
        Assert.Equal("000321", S(after, "chequeNo"));
        Assert.Single(await VouchersAsync(token, $"chequeId={cheque}"));
    }

    [Fact]
    public async Task LinkingAnEarlierChequeToItsIncome_LeavesOneLiveVoucher_TheOlderOne()
    {
        var token = await ManagerAsync();
        var account = await AccountAsync();
        var cheque = await ChequeAsync(token, "Received", account, "RC-200", 750m);
        var original = Assert.Single(await VouchersAsync(token, $"chequeId={cheque}"));
        var entry = await EntryAsync(token, "income", account, 750m, "Al Noor Trading");

        var (status, body) = await SendAsync(HttpMethod.Put, $"/api/finance/cheques/{cheque}", token, new
        {
            serial = "RC-200", amount = 750m, partyName = "Al Noor Trading", issueDate = D(TestFinance.Today), dueDate = D(TestFinance.Today.AddDays(30)), accountId = account, entryId = entry, drawerBank = "Emirates NBD",
        });
        Assert.True(status == HttpStatusCode.OK, body.ToString());

        var all = await VouchersAsync(token, $"entryId={entry}");
        var live = Assert.Single(all, Live);
        Assert.Equal(N(original), N(live));
        var duplicate = Assert.Single(all, v => !Live(v));
        Assert.Contains(S(live, "code")!, S(duplicate, "voidReason"));
    }

    [Fact]
    public async Task EditingAChequeAmount_VoidsTheOldVoucher_AndIssuesAnother()
    {
        var token = await ManagerAsync();
        var account = await AccountAsync();
        var cheque = await ChequeAsync(token, "Issued", account, "000500", 300m);
        object Edit(decimal amount) => new { serial = "000500", amount, partyName = "Al Noor Trading", issueDate = D(TestFinance.Today), dueDate = D(TestFinance.Today.AddDays(30)), accountId = account };

        await SendAsync(HttpMethod.Put, $"/api/finance/cheques/{cheque}", token, Edit(300m));
        Assert.Single(await VouchersAsync(token, $"chequeId={cheque}"));   // nothing changed, nothing reissued
        await SendAsync(HttpMethod.Put, $"/api/finance/cheques/{cheque}", token, Edit(350m));

        var all = await VouchersAsync(token, $"chequeId={cheque}");
        Assert.Equal(2, all.Count);
        Assert.Equal(350m, Assert.Single(all, Live).GetProperty("amount").GetDecimal());
    }

    [Fact]
    public async Task Totals_CountLiveVouchersOfBothTypes_WhicheverTypeIsListed()
    {
        var token = await ManagerAsync();
        var account = await AccountAsync();
        var party = "Totals " + Guid.NewGuid().ToString("N")[..8];
        await EntryAsync(token, "expenses", account, 40m, party);
        var voided = await EntryAsync(token, "expenses", account, 25m, party);
        await EntryAsync(token, "income", account, 100m, party);
        await SendAsync(HttpMethod.Post, $"/api/finance/expenses/{voided}/void", token, new { reason = "Mistake" });

        var (_, body) = await SendAsync(HttpMethod.Get, $"/api/finance/vouchers?type=Payment&q={Uri.EscapeDataString(party)}", token);

        Assert.Equal(2, body.GetProperty("count").GetInt32());
        Assert.Equal(40m, body.GetProperty("paymentTotal").GetDecimal());
        Assert.Equal(1, body.GetProperty("paymentCount").GetInt32());
        Assert.Equal(100m, body.GetProperty("receiptTotal").GetDecimal());
        Assert.Equal(1, body.GetProperty("receiptCount").GetInt32());
    }

    [Fact]
    public async Task OldAndImportedEntries_GetNoVoucher()
    {
        var token = await ManagerAsync();
        var account = await AccountAsync();
        var old = await TestFinance.AddEntryAsync(api.ConnectionString, account, FinEntryKinds.Expense, 10m);
        await using (var db = TestUsers.NewContext(api.ConnectionString))
        {
            var row = db.FinEntries.Single(e => e.Id == old.Id);
            row.CreatedUtc = DateTime.UtcNow.AddYears(-1);
            await db.SaveChangesAsync();
        }

        await EntryAsync(token, "expenses", account, 5m, "Anything");   // any change brings the vouchers up to date

        Assert.Empty(await VouchersAsync(token, $"entryId={old.Id}"));
    }

    [Fact]
    public async Task Numbering_CarriesOnFromTheBooks_RefusesUsedNumbers_AndThePartnerOnlyReads()
    {
        var token = await ManagerAsync();
        var account = await AccountAsync();

        var (status, _) = await SendAsync(HttpMethod.Put, "/api/finance/vouchers/settings", token, new { nextReceiptNo = 900, nextPaymentNo = 800 });
        Assert.Equal(HttpStatusCode.OK, status);
        var entry = await EntryAsync(token, "expenses", account, 15m, "Courier");
        Assert.Equal("PV-0800", S(Assert.Single(await VouchersAsync(token, $"entryId={entry}")), "code"));
        Assert.Single(await VouchersAsync(token, "q=PV-0800"));
        var used = await SendAsync(HttpMethod.Put, "/api/finance/vouchers/settings", token, new { nextReceiptNo = 900, nextPaymentNo = 800 });
        Assert.Equal(HttpStatusCode.BadRequest, used.Status);
        Assert.True(used.Body.GetProperty("errors").TryGetProperty("nextPaymentNo", out _));

        var viewer = (await TestWorkers.SignInAsync(api, Roles.Viewer)).Token;
        Assert.Equal(HttpStatusCode.OK, (await SendAsync(HttpMethod.Get, "/api/finance/vouchers", viewer)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await SendAsync(HttpMethod.Put, "/api/finance/vouchers/settings", viewer, new { nextReceiptNo = 5000, nextPaymentNo = 5000 })).Status);
        var supervisor = (await TestWorkers.SignInAsync(api, Roles.Supervisor)).Token;
        Assert.Equal(HttpStatusCode.Forbidden, (await SendAsync(HttpMethod.Get, "/api/finance/vouchers", supervisor)).Status);
    }
}
