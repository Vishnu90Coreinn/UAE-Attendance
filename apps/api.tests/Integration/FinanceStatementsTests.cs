using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using ClosedXML.Excel;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Tests.Helpers;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>Profit &amp; Loss and the Balance Sheet from the ledger, checked against the finance report and the account balances.</summary>
public class FinanceStatementsTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private static readonly SemaphoreSlim Gate = new(1, 1);
    private static readonly Dictionary<string, int> Seeded = [];

    private async Task<string> TokenAsync(string role = Roles.Manager) => (await TestWorkers.SignInAsync(api, role)).Token;

    private async Task<(HttpStatusCode Status, JsonElement Body)> GetAsync(string url, string? token = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, url);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token ?? await TokenAsync());
        var response = await api.Client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        return (response.StatusCode, string.IsNullOrWhiteSpace(text) ? default : JsonDocument.Parse(text).RootElement);
    }

    /// <summary>March 2009 in a company whose account opened with 10,000 and whose partner had put that in: every figure here is this class's alone.</summary>
    private async Task<int> SeedAsync()
    {
        await Gate.WaitAsync();
        try
        {
            if (Seeded.TryGetValue(api.ConnectionString, out var existing)) return existing;
            var account = await TestFinance.AddAccountAsync(api.ConnectionString, opening: 10_000m, openingDate: new DateOnly(2008, 12, 1));
            var partner = await TestFinance.AddPartnerAsync(api.ConnectionString, opening: 10_000m);
            var c = api.ConnectionString;
            await TestFinance.AddEntryAsync(c, account.Id, "Income", 30_000m, new DateOnly(2009, 3, 15), categoryId: 10);
            await TestFinance.AddEntryAsync(c, account.Id, "Expense", 12_000m, new DateOnly(2009, 3, 2), categoryId: 5);
            await TestFinance.AddEntryAsync(c, account.Id, "Expense", 600m, new DateOnly(2009, 3, 31), categoryId: 8);   // the last day of the period counts
            await TestFinance.AddEntryAsync(c, account.Id, "Expense", 400m, new DateOnly(2009, 3, 9), "Voided", categoryId: 1);
            await TestFinance.AddEntryAsync(c, account.Id, "Expense", 250m, new DateOnly(2009, 4, 2), categoryId: 1);   // outside March
            await TestFinance.AddCapitalAsync(c, account.Id, partner.Id, 20_000m, new DateOnly(2009, 3, 1));
            await TestFinance.AddCapitalAsync(c, account.Id, partner.Id, 2_000m, new DateOnly(2009, 3, 31), "CapitalOut");
            using var sync = new HttpRequestMessage(HttpMethod.Post, "/api/finance/ledger/sync");
            sync.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await TokenAsync());
            (await api.Client.SendAsync(sync)).EnsureSuccessStatusCode();
            Seeded[api.ConnectionString] = account.Id;
            return account.Id;
        }
        finally
        {
            Gate.Release();
        }
    }

    [Fact]
    public async Task ProfitAndLoss_ForAMonth_CountsOnlyThatMonthsActiveEntries_AndAgreesWithTheFinanceReport()
    {
        await SeedAsync();

        var pl = (await GetAsync("/api/finance/ledger/profit-and-loss?from=2009-03-01&to=2009-03-31")).Body;
        var report = (await GetAsync("/api/finance/reports/summary?from=2009-03-01&to=2009-03-31")).Body;

        Assert.Equal(30_000m, pl.GetProperty("totalRevenue").GetDecimal());
        Assert.Equal(12_600m, pl.GetProperty("totalExpenses").GetDecimal());   // the voided 400 and April's 250 are not here
        Assert.Equal(17_400m, pl.GetProperty("netProfit").GetDecimal());
        Assert.Equal(report.GetProperty("period").GetProperty("net").GetDecimal(), pl.GetProperty("netProfit").GetDecimal());   // the books and the finance report agree
        Assert.Equal(report.GetProperty("period").GetProperty("expense").GetDecimal(), pl.GetProperty("totalExpenses").GetDecimal());
        var lines = Blocks(pl).Values.SelectMany(b => b.GetProperty("lines").EnumerateArray()).ToDictionary(l => l.GetProperty("name").GetString()!, l => l.GetProperty("amount").GetDecimal());
        Assert.Equal(12_000m, lines["Worker accommodation rent"]);
        Assert.Equal(600m, lines["Insurance"]);
        Assert.Equal(0, pl.GetProperty("manualJournals").GetInt32());
        Assert.Equal(pl.GetProperty("totalExpenses").GetDecimal(), Blocks(pl).Values.Where(b => b.GetProperty("key").GetString() is "costOfRevenue" or "operating" or "financeCosts" or "incomeTax")
            .Sum(b => b.GetProperty("amount").GetDecimal()));
    }

    private static Dictionary<string, JsonElement> Blocks(JsonElement pl) => pl.GetProperty("blocks").EnumerateArray().ToDictionary(b => b.GetProperty("key").GetString()!);

    private static decimal Amount(JsonElement pl, string key) => Blocks(pl)[key].GetProperty("amount").GetDecimal();

    [Fact]
    public async Task ProfitAndLoss_IsInSteps_WorkerCostsAreDirectCosts_SoGrossProfitAndMarginShow()
    {
        await SeedAsync();
        var pl = (await GetAsync("/api/finance/ledger/profit-and-loss?from=2009-03-01&to=2009-03-31")).Body;

        Assert.Equal(["revenue", "costOfRevenue", "grossProfit", "operating", "operatingProfit", "netProfit"], Blocks(pl).Keys.ToArray());   // no other income, finance cost or tax this month
        Assert.Equal(30_000m, Amount(pl, "revenue"));
        Assert.Equal(12_000m, Amount(pl, "costOfRevenue"));    // worker accommodation is a direct cost
        Assert.Equal(18_000m, Amount(pl, "grossProfit"));
        Assert.Equal(600m, Amount(pl, "operating"));           // insurance stays an operating expense
        Assert.Equal(17_400m, Amount(pl, "operatingProfit"));
        Assert.Equal(17_400m, Amount(pl, "netProfit"));
        Assert.Equal(30_000m, pl.GetProperty("revenue").GetDecimal());
        Assert.Equal(18_000m, pl.GetProperty("grossProfit").GetDecimal());
        Assert.True(Blocks(pl)["revenue"].GetProperty("lines")[0].GetProperty("accountId").GetInt32() > 0);   // each line can open its ledger
        Assert.Equal(JsonValueKind.Null, pl.GetProperty("compareFrom").ValueKind);
        Assert.Equal(JsonValueKind.Null, pl.GetProperty("months").ValueKind);
    }

    [Fact]
    public async Task ProfitAndLoss_ComparesWithThePeriodBefore_OrTheSameDatesLastYear()
    {
        await SeedAsync();
        var april = (await GetAsync("/api/finance/ledger/profit-and-loss?from=2009-04-01&to=2009-04-30&columns=previous")).Body;
        Assert.Equal("2009-03-01", april.GetProperty("compareFrom").GetString());
        Assert.Equal("2009-03-31", april.GetProperty("compareTo").GetString());
        Assert.Equal(-250m, Amount(april, "netProfit"));
        Assert.Equal(17_400m, Blocks(april)["netProfit"].GetProperty("compare").GetDecimal());
        var rent = Blocks(april)["costOfRevenue"].GetProperty("lines").EnumerateArray().Single();
        Assert.Equal(0m, rent.GetProperty("amount").GetDecimal());          // shown because March had it
        Assert.Equal(12_000m, rent.GetProperty("compare").GetDecimal());

        var part = (await GetAsync("/api/finance/ledger/profit-and-loss?from=2009-03-10&to=2009-03-20&columns=previous")).Body;
        Assert.Equal("2009-02-27", part.GetProperty("compareFrom").GetString());   // eleven days just before
        Assert.Equal("2009-03-09", part.GetProperty("compareTo").GetString());

        var year = (await GetAsync("/api/finance/ledger/profit-and-loss?from=2010-01-01&to=2010-12-31&columns=lastYear")).Body;
        Assert.Equal("2009-01-01", year.GetProperty("compareFrom").GetString());
        Assert.Equal("2009-12-31", year.GetProperty("compareTo").GetString());
        Assert.Equal(17_150m, Blocks(year)["netProfit"].GetProperty("compare").GetDecimal());
    }

    [Fact]
    public async Task ProfitAndLoss_ByMonth_HasAColumnAMonth_UpToTwelve()
    {
        await SeedAsync();
        var pl = (await GetAsync("/api/finance/ledger/profit-and-loss?from=2009-01-01&to=2009-12-31&columns=monthly")).Body;
        Assert.Equal(12, pl.GetProperty("months").GetArrayLength());
        Assert.Equal("Mar 2009", pl.GetProperty("months")[2].GetProperty("label").GetString());
        var net = Blocks(pl)["netProfit"].GetProperty("months").EnumerateArray().Select(v => v.GetDecimal()).ToArray();
        Assert.Equal(17_400m, net[2]);
        Assert.Equal(-250m, net[3]);
        Assert.Equal(17_150m, net.Sum());
        Assert.Equal(17_150m, Amount(pl, "netProfit"));

        Assert.Equal(HttpStatusCode.BadRequest, (await GetAsync("/api/finance/ledger/profit-and-loss?from=2009-01-01&to=2010-01-31&columns=monthly")).Status);
        Assert.Equal(HttpStatusCode.BadRequest, (await GetAsync("/api/finance/ledger/profit-and-loss?from=2009-01-01&to=2009-01-31&columns=weekly")).Status);
    }

    [Fact]
    public async Task ProfitAndLoss_EstimatesCorporateTax_AboveAProRatedThreshold()
    {
        await SeedAsync();
        var year = (await GetAsync("/api/finance/ledger/profit-and-loss?from=2009-01-01&to=2009-12-31")).Body.GetProperty("taxEstimate");
        Assert.Equal(375_000m, year.GetProperty("threshold").GetDecimal());
        Assert.Equal(0m, year.GetProperty("estimate").GetDecimal());           // 17,150 is under the threshold

        var day = (await GetAsync("/api/finance/ledger/profit-and-loss?from=2009-03-15&to=2009-03-15")).Body.GetProperty("taxEstimate");
        Assert.Equal(30_000m, day.GetProperty("profitBeforeTax").GetDecimal());
        Assert.Equal(1_027.40m, day.GetProperty("threshold").GetDecimal());    // one day of 375,000 a year
        Assert.Equal(2_607.53m, day.GetProperty("estimate").GetDecimal());     // 9% of 28,972.60

        Assert.Equal(JsonValueKind.Null, (await GetAsync("/api/finance/ledger/profit-and-loss?from=2008-12-01&to=2009-01-31")).Body.GetProperty("taxEstimate").ValueKind);   // spans two years
    }

    [Fact]
    public async Task ProfitAndLoss_FollowsTheGroupChosenForEachAccount()
    {
        var token = (await TestWorkers.SignInAsync(api, Roles.Manager)).Token;
        async Task<(HttpStatusCode Status, JsonElement Body)> Send(HttpMethod method, string url, object? body = null)
        {
            var request = new HttpRequestMessage(method, url) { Content = body is null ? null : JsonContent.Create(body) };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            var response = await api.Client.SendAsync(request);
            var text = await response.Content.ReadAsStringAsync();
            return (response.StatusCode, string.IsNullOrWhiteSpace(text) ? default : JsonDocument.Parse(text).RootElement);
        }

        var income = await Send(HttpMethod.Post, "/api/finance/ledger/accounts", new { code = "4802", name = "Interest received 2006", type = "Revenue", pnlGroup = "OtherIncome" });
        var cost = await Send(HttpMethod.Post, "/api/finance/ledger/accounts", new { code = "5802", name = "Loan interest 2006", type = "Expense", pnlGroup = "FinanceCost" });
        Assert.Equal("OtherIncome", income.Body.GetProperty("pnlGroup").GetString());
        Assert.Equal("FinanceCost", cost.Body.GetProperty("pnlGroup").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, (await Send(HttpMethod.Post, "/api/finance/ledger/accounts", new { code = "4803", name = "Wrong", type = "Revenue", pnlGroup = "Operating" })).Status);
        Assert.Equal(HttpStatusCode.BadRequest, (await Send(HttpMethod.Post, "/api/finance/ledger/accounts", new { code = "1803", name = "Wrong", type = "Asset", pnlGroup = "Revenue" })).Status);

        var posted = await Send(HttpMethod.Post, "/api/finance/ledger/journals", new
        {
            date = "2006-05-31", description = "Interest",
            lines = new object[] { new { accountId = cost.Body.GetProperty("id").GetInt32(), debit = 300m }, new { accountId = income.Body.GetProperty("id").GetInt32(), credit = 1_000m }, new { accountId = cost.Body.GetProperty("id").GetInt32(), debit = 700m } },
        });
        Assert.Equal(HttpStatusCode.Created, posted.Status);

        var pl = (await Send(HttpMethod.Get, "/api/finance/ledger/profit-and-loss?from=2006-05-01&to=2006-05-31")).Body;
        Assert.Equal(1_000m, Amount(pl, "otherIncome"));
        Assert.Equal(1_000m, Amount(pl, "financeCosts"));
        Assert.Equal(0m, Amount(pl, "revenue"));
        Assert.False(Blocks(pl).ContainsKey("profitBeforeTax"));

        var moved = await Send(HttpMethod.Put, $"/api/finance/ledger/accounts/{cost.Body.GetProperty("id").GetInt32()}", new { pnlGroup = "IncomeTax" });
        Assert.Equal("IncomeTax", moved.Body.GetProperty("pnlGroup").GetString());
        pl = (await Send(HttpMethod.Get, "/api/finance/ledger/profit-and-loss?from=2006-05-01&to=2006-05-31")).Body;
        Assert.Equal(1_000m, Amount(pl, "profitBeforeTax"));
        Assert.Equal(1_000m, Amount(pl, "incomeTax"));
        Assert.Equal(0m, Amount(pl, "netProfit"));
        Assert.Equal(JsonValueKind.Null, pl.GetProperty("taxEstimate").ValueKind);   // the real tax is booked, so no estimate
    }

    [Fact]
    public async Task ProfitAndLoss_ForTheWholeYear_AddsAprilToo()
    {
        await SeedAsync();
        var pl = (await GetAsync("/api/finance/ledger/profit-and-loss?from=2009-01-01&to=2009-12-31")).Body;
        Assert.Equal(12_850m, pl.GetProperty("totalExpenses").GetDecimal());
        Assert.Equal(17_150m, pl.GetProperty("netProfit").GetDecimal());
    }

    [Fact]
    public async Task BalanceSheet_Balances_AgreesWithTheAccountBalance_AndShowsTheProfitRetained()
    {
        var accountId = await SeedAsync();

        var sheet = (await GetAsync("/api/finance/ledger/balance-sheet?asOf=2009-12-31")).Body;

        Assert.True(sheet.GetProperty("balanced").GetBoolean());
        Assert.Equal(45_150m, sheet.GetProperty("totalAssets").GetDecimal());   // 10,000 + 30,000 - 12,850 + 20,000 - 2,000
        Assert.Equal(17_150m, sheet.GetProperty("retainedProfit").GetDecimal());
        Assert.Equal(45_150m, sheet.GetProperty("totalEquity").GetDecimal());   // the partner's 28,000 plus the retained profit
        Assert.Equal(sheet.GetProperty("totalAssets").GetDecimal(), sheet.GetProperty("totalLiabilitiesAndEquity").GetDecimal());
        var accounts = (await GetAsync("/api/finance/accounts?includeInactive=true")).Body.EnumerateArray();
        Assert.Equal(sheet.GetProperty("totalAssets").GetDecimal(), accounts.Single(a => a.GetProperty("id").GetInt32() == accountId).GetProperty("balance").GetDecimal());
        var partnerLine = sheet.GetProperty("equity").EnumerateArray().Single(l => l.GetProperty("name").GetString()!.StartsWith("Capital:"));
        Assert.Equal(28_000m, partnerLine.GetProperty("amount").GetDecimal());
    }

    [Fact]
    public async Task BalanceSheet_AtAnEarlierDate_ShowsOnlyWhatExistedThen()
    {
        await SeedAsync();
        var sheet = (await GetAsync("/api/finance/ledger/balance-sheet?asOf=2009-02-28")).Body;
        Assert.True(sheet.GetProperty("balanced").GetBoolean());
        Assert.Equal(10_000m, sheet.GetProperty("totalAssets").GetDecimal());
        Assert.Equal(0m, sheet.GetProperty("retainedProfit").GetDecimal());
    }

    [Fact]
    public async Task Statements_RefuseBadDates_AndFollowTheAccessRules()
    {
        Assert.Equal(HttpStatusCode.BadRequest, (await GetAsync("/api/finance/ledger/profit-and-loss?from=nonsense")).Status);
        Assert.Equal(HttpStatusCode.BadRequest, (await GetAsync("/api/finance/ledger/profit-and-loss?from=2009-04-01&to=2009-03-01")).Status);
        Assert.Equal(HttpStatusCode.OK, (await GetAsync("/api/finance/ledger/balance-sheet", await TokenAsync(Roles.Viewer))).Status);   // the Partner reads the statements
        Assert.Equal(HttpStatusCode.OK, (await GetAsync("/api/finance/ledger/profit-and-loss", await TokenAsync(Roles.HR))).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await GetAsync("/api/finance/ledger/balance-sheet", await TokenAsync(Roles.Supervisor))).Status);
    }

    [Fact]
    public async Task Downloads_CarryTheSameFigures()
    {
        await SeedAsync();
        var token = await TokenAsync();
        async Task<byte[]> Get(string url)
        {
            var request = new HttpRequestMessage(HttpMethod.Get, url);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            var response = await api.Client.SendAsync(request);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return await response.Content.ReadAsByteArrayAsync();
        }

        using (var book = new XLWorkbook(new MemoryStream(await Get("/api/finance/ledger/profit-and-loss?from=2009-03-01&to=2009-03-31&format=xlsx"))))
        {
            var net = book.Worksheet("Profit and loss").RowsUsed().Single(r => r.Cell(2).GetString() == "Net profit");
            Assert.Equal(17_400m, (decimal)net.Cell(3).GetDouble());
            Assert.Contains(book.Worksheet("Profit and loss").RowsUsed(), r => r.Cell(2).GetString() == "Gross profit" && (decimal)r.Cell(3).GetDouble() == 18_000m);
        }

        var compared = System.Text.Encoding.UTF8.GetString(await Get("/api/finance/ledger/profit-and-loss?from=2009-04-01&to=2009-04-30&columns=previous&format=csv"));
        Assert.Contains(",Net loss,-250.00,17400.00,-17650.00,", compared);
        var monthly = System.Text.Encoding.UTF8.GetString(await Get("/api/finance/ledger/profit-and-loss?from=2009-01-01&to=2009-12-31&columns=monthly&format=csv"));
        Assert.Contains("Mar 2009", monthly);
        Assert.Equal(new byte[] { 0x25, 0x50, 0x44, 0x46 }, (await Get("/api/finance/ledger/profit-and-loss?from=2009-01-01&to=2009-12-31&columns=monthly&format=pdf"))[..4]);

        var csv = System.Text.Encoding.UTF8.GetString(await Get("/api/finance/ledger/balance-sheet?asOf=2009-12-31&format=csv"));
        Assert.Contains("Total assets,45150.00", csv);
        Assert.Contains("Total liabilities and equity,45150.00", csv);
        Assert.Equal(new byte[] { 0x25, 0x50, 0x44, 0x46 }, (await Get("/api/finance/ledger/balance-sheet?asOf=2009-12-31&format=pdf"))[..4]);
        using var sheet = new XLWorkbook(new MemoryStream(await Get("/api/finance/ledger/balance-sheet?asOf=2009-12-31&format=xlsx")));
        Assert.NotNull(sheet.Worksheet("Balance sheet"));
    }
}

/// <summary>A journal posted by hand moves the statements and still leaves the sheet balanced.</summary>
public class FinanceStatementsManualTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    [Fact]
    public async Task ManualJournal_ChangesTheProfitAndLoss_IsCountedAndTheSheetStillBalances()
    {
        var token = (await TestWorkers.SignInAsync(api, Roles.Manager)).Token;
        var account = await TestFinance.AddAccountAsync(api.ConnectionString, opening: 5_000m, openingDate: new DateOnly(2007, 1, 1));
        await TestFinance.AddEntryAsync(api.ConnectionString, account.Id, "Income", 1_000m, new DateOnly(2007, 6, 10), categoryId: 10);

        async Task<(HttpStatusCode Status, JsonElement Body)> Send(HttpMethod method, string url, object? body = null)
        {
            var request = new HttpRequestMessage(method, url) { Content = body is null ? null : JsonContent.Create(body) };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            var response = await api.Client.SendAsync(request);
            var text = await response.Content.ReadAsStringAsync();
            return (response.StatusCode, string.IsNullOrWhiteSpace(text) ? default : JsonDocument.Parse(text).RootElement);
        }

        await Send(HttpMethod.Post, "/api/finance/ledger/sync");
        var chart = (await Send(HttpMethod.Get, "/api/finance/ledger/accounts")).Body.EnumerateArray().ToList();
        var asset = chart.Single(a => a.GetProperty("name").GetString() == account.Name).GetProperty("id").GetInt32();
        var made = await Send(HttpMethod.Post, "/api/finance/ledger/accounts", new { code = "5801", name = "Depreciation 2007", type = "Expense" });
        var expense = made.Body.GetProperty("id").GetInt32();

        var before = (await Send(HttpMethod.Get, "/api/finance/ledger/profit-and-loss?from=2007-06-01&to=2007-06-30")).Body;
        Assert.Equal(1_000m, before.GetProperty("netProfit").GetDecimal());

        var posted = await Send(HttpMethod.Post, "/api/finance/ledger/journals", new
        {
            date = "2007-06-30", description = "Depreciation",
            lines = new object[] { new { accountId = expense, debit = 100m }, new { accountId = asset, credit = 100m } },
        });
        Assert.Equal(HttpStatusCode.Created, posted.Status);

        var after = (await Send(HttpMethod.Get, "/api/finance/ledger/profit-and-loss?from=2007-06-01&to=2007-06-30")).Body;
        Assert.Equal(900m, after.GetProperty("netProfit").GetDecimal());          // the adjustment lowers the profit
        Assert.Equal(1, after.GetProperty("manualJournals").GetInt32());           // and the statement says it includes one journal posted by hand
        var sheet = (await Send(HttpMethod.Get, "/api/finance/ledger/balance-sheet?asOf=2007-12-31")).Body;
        Assert.True(sheet.GetProperty("balanced").GetBoolean());
        Assert.Equal(5_900m, sheet.GetProperty("totalAssets").GetDecimal());       // 5,000 + 1,000 - 100
    }
}
