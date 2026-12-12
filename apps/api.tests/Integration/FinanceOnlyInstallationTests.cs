using System.Net;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Tests.Helpers;

namespace HrPayroll.Api.Tests.Integration;

public sealed class FinanceOnlyFixture : ApiFixture
{
    protected override IReadOnlyDictionary<string, string?> ExtraConfig => new Dictionary<string, string?>
    {
        ["Installation:Name"] = "Test Ayurveda Centre",
        ["Installation:FinanceOnly"] = "true",
        ["Installation:Profile"] = "ayurveda",
        ["Installation:QuantityLabel"] = "Qty",
        ["Installation:JobReferences"] = "false",
    };
}

/// <summary>A finance-only site offers no HR screen to any role, and starts with the facility's own categories.</summary>
public class FinanceOnlyInstallationTests(FinanceOnlyFixture api) : IClassFixture<FinanceOnlyFixture>
{
    private async Task<JsonElement> JsonAsync(string path, string? token = null)
    {
        var response = await api.GetAsync(path, token!);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
    }

    [Fact]
    public async Task EvenTheAdministrator_ReachesFinanceAndInvoicesOnly()
    {
        var token = (await TestWorkers.SignInAsync(api, Roles.Administrator)).Token;

        foreach (var path in new[] { "/api/workers", "/api/payroll?year=2026&month=1", "/api/leave", "/api/site-projects", "/api/progress-lpos" })
            Assert.Equal(HttpStatusCode.Forbidden, (await api.GetAsync(path, token)).StatusCode);
        foreach (var path in new[] { "/api/finance/accounts", "/api/invoices", "/api/users", "/api/documents/settings" })
            Assert.Equal(HttpStatusCode.OK, (await api.GetAsync(path, token)).StatusCode);

        var keys = (await JsonAsync("/api/auth/me", token)).GetProperty("permissions").EnumerateArray().Select(k => k.GetString()!).ToList();
        Assert.Contains("finance.books.view", keys);
        Assert.DoesNotContain("dashboard.view", keys);
        Assert.DoesNotContain("settings.staff", keys);
        var offered = (await JsonAsync("/api/roles/catalogue", token)).EnumerateArray().Select(p => p.GetProperty("key").GetString()!).ToList();
        Assert.DoesNotContain(offered, k => k.StartsWith("workers."));
    }

    [Fact]
    public async Task TheWebAppIsToldTheInstallation_BeforeSignIn()
    {
        var branding = await JsonAsync("/api/branding");
        Assert.Equal("Test Ayurveda Centre", branding.GetProperty("name").GetString());
        Assert.True(branding.GetProperty("financeOnly").GetBoolean());
        Assert.Equal("Qty", branding.GetProperty("quantityLabel").GetString());
    }

    [Fact]
    public async Task ANewSite_StartsWithTheFacilitysCategoriesAndNameAndBalancedBooks()
    {
        var token = (await TestWorkers.SignInAsync(api, Roles.Manager)).Token;

        var names = (await JsonAsync("/api/finance/categories", token)).EnumerateArray().Select(c => c.GetProperty("name").GetString()).ToList();
        Assert.Contains("Medicines and herbs", names);
        Assert.Contains("Treatment fees", names);
        Assert.DoesNotContain("Worker Accommodation Rent", names);
        Assert.DoesNotContain("Commission for Labor", names);

        var settings = await JsonAsync("/api/documents/settings", token);
        Assert.Equal("Test Ayurveda Centre", settings.GetProperty("companyName").GetString());
        Assert.Equal("", settings.GetProperty("email").GetString());
        Assert.Equal(1, settings.GetProperty("nextInvoiceNumber").GetInt32());

        var chart = (await JsonAsync("/api/finance/ledger/accounts", token)).EnumerateArray().Select(a => a.GetProperty("name").GetString()).ToList();
        Assert.DoesNotContain("Worker transportation", chart);
        Assert.Equal(chart.Count, chart.Distinct().Count());
        Assert.True((await JsonAsync("/api/finance/ledger/check", token)).GetProperty("allAgree").GetBoolean());
    }
}
