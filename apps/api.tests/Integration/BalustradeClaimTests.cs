using System.Net;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Tests.Helpers;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>
/// Running-metre progress claims against the balustrade LPO: 6,000 LM at 110 AED, made of 85 (bracket with glass and top rail),
/// 15 (F bracket) and 10 (gasket and accessories); 660,000 net, 693,000 with VAT.
/// </summary>
public class BalustradeClaimTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private sealed record Setup(int Lpo, string Manager, int Project, int Client, string Number);

    private async Task<Setup> SetupAsync()
    {
        var (_, manager) = await TestWorkers.SignInAsync(api, Roles.Manager);
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var project = (await Json(await api.PostAsync("/api/site-projects", new { name = "Balustrade Tower " + suffix }, manager))).GetProperty("id").GetInt32();
        // Floor 2's shutter WIR is not approved: that says nothing about balustrade, so it can still be claimed.
        var floors = new object[] { Floor("1", "Approved"), Floor("2", "Rejected") };
        Assert.Equal(HttpStatusCode.OK, (await api.SendAsync(HttpMethod.Put, $"/api/site-progress/{project}/2026-11-03", new { floors }, manager)).StatusCode);
        var client = (await Json(await api.PostAsync("/api/invoice-clients", new { name = "AII " + suffix, trn = "100220994600003", address = "Dubai" }, manager))).GetProperty("id").GetInt32();
        var created = await api.PostAsync("/api/progress-lpos", Lpo(project, client, "AII-PO-" + suffix), manager);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        return new((await Json(created)).GetProperty("id").GetInt32(), manager, project, client, "AII-PO-" + suffix);
    }

    private static object Floor(string name, string wir) =>
        new { floor = name, frames = 4, glass = 4, shutters = 4, alignment = "Complete", completion = "Completed", wirStatus = wir, remarks = "" };

    private static object Lpo(int project, int client, string number, decimal? partRate2 = 15m, string stage3 = "Installation of gasket and accessories",
        bool? isActive = null) => new
    {
        projectId = project, clientId = client, lpoNumber = number, sectionTitle = "BALUSTRADE", scope = "Installation of balustrade",
        unit = "LM", lpoQty = 6000m, stage1Label = "Balustrade bracket with glass and top rail", stage2Label = "Installation of F bracket", stage3Label = stage3,
        partRate1 = 85m, partRate2, partRate3 = stage3.Length > 0 ? 10m : (decimal?)null, reviewer = "Site team", isActive,
    };

    private static object Line(string floor, decimal m1, decimal m2, decimal m3) => new { floor, metres1 = m1, metres2 = m2, metres3 = m3 };

    private async Task<int> NewClaimAsync(Setup s) =>
        (await Json(await api.PostAsync("/api/progress-claims", new { lpoId = s.Lpo }, s.Manager))).GetProperty("id").GetInt32();

    private Task<HttpResponseMessage> MarkAsync(Setup s, int claim, params object[] lines) =>
        api.SendAsync(HttpMethod.Put, $"/api/progress-claims/{claim}", new { claimDate = "2026-11-06", claimMonth = "2026-11", lines }, s.Manager);

    private Task<HttpResponseMessage> CertifyAsync(Setup s, int claim, decimal q1, decimal q2, decimal? q3) => api.PostAsync($"/api/progress-claims/{claim}/certify",
        new { pcRef = "PC-01", certifiedDate = "2026-11-07", certifiedQty1 = q1, certifiedQty2 = q2, certifiedQty3 = q3 }, s.Manager);

    [Fact]
    public async Task Lpo_AddsThePartsUp_AndOffersEveryFloor()
    {
        var s = await SetupAsync();

        var lpo = await Json(await api.GetAsync($"/api/progress-lpos/{s.Lpo}", s.Manager));
        Assert.Equal("LM", lpo.GetProperty("unit").GetString());
        Assert.Equal(110m, lpo.GetProperty("rate").GetDecimal());
        Assert.Equal(85m, lpo.GetProperty("rate1").GetDecimal());
        Assert.Equal(15m, lpo.GetProperty("rate2").GetDecimal());
        Assert.Equal(10m, lpo.GetProperty("rate3").GetDecimal());

        var floors = await Json(await api.GetAsync($"/api/progress-lpos/{s.Lpo}/floors", s.Manager));
        Assert.Equal(["1", "2"], floors.GetProperty("approved").EnumerateArray().Select(f => f.GetProperty("floor").GetString()!).Order());

        var missingRate = await api.PostAsync("/api/progress-lpos", Lpo(s.Project, s.Client, s.Number + "-B", partRate2: null), s.Manager);
        Assert.Equal(HttpStatusCode.BadRequest, missingRate.StatusCode);
        Assert.Contains("partRate2", await missingRate.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Claim_PricesEachPart_CertifiesAndInvoicesThem_AndPrints()
    {
        var s = await SetupAsync();
        var first = await NewClaimAsync(s);

        var marked = await MarkAsync(s, first, Line("1", 400m, 600m, 0m), Line("2", 100m, 100m, 50.5m));
        Assert.Equal(HttpStatusCode.OK, marked.StatusCode);
        var figures = (await Json(marked)).GetProperty("figures");
        Assert.Equal(660000m, figures.GetProperty("lpoAmount").GetDecimal());
        Assert.Equal(500m, figures.GetProperty("stage1").GetProperty("currentQty").GetDecimal());
        Assert.Equal(700m, figures.GetProperty("stage2").GetProperty("currentQty").GetDecimal());
        Assert.Equal(50.5m, figures.GetProperty("stage3").GetProperty("currentQty").GetDecimal());
        // 500 × 85 + 700 × 15 + 50.5 × 10
        Assert.Equal(53505m, figures.GetProperty("subTotal").GetDecimal());
        Assert.Equal(56180.25m, figures.GetProperty("total").GetDecimal());

        Assert.Equal(HttpStatusCode.OK, (await api.PostAsync($"/api/progress-claims/{first}/submit", new { }, s.Manager)).StatusCode);

        var pdf = await api.GetAsync($"/api/progress-claims/{first}/pdf", s.Manager);
        Assert.Equal("application/pdf", pdf.Content.Headers.ContentType?.MediaType);
        using (var document = UglyToad.PdfPig.PdfDocument.Open(await pdf.Content.ReadAsByteArrayAsync()))
        {
            var text = string.Join(" ", document.GetPages().SelectMany(p => p.GetWords()).Select(w => w.Text));
            Assert.Contains("Total Cost: 110 / LM", text);
            Assert.Contains("gasket", text);
            Assert.Contains("QTY (LM)", text);
            Assert.Contains("53,505.00", text);
            Assert.DoesNotContain("Weightage", text);
        }

        // The third part needs its figure too, and can't be more than was claimed.
        Assert.Equal(HttpStatusCode.BadRequest, (await CertifyAsync(s, first, 500m, 700m, null)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await CertifyAsync(s, first, 500m, 700m, 51m)).StatusCode);
        var certified = await Json(await CertifyAsync(s, first, 500m, 500m, 50m));
        Assert.Equal(50500m, certified.GetProperty("certifiedAmount").GetDecimal());

        var invoice = await Json(await api.PostAsync($"/api/progress-claims/{first}/tax-invoice", new { }, s.Manager));
        var lines = invoice.GetProperty("lines").EnumerateArray().ToList();
        Assert.Equal([85m, 15m, 10m], lines.Select(l => l.GetProperty("rate").GetDecimal()));
        Assert.Equal([500m, 500m, 50m], lines.Select(l => l.GetProperty("quantity").GetDecimal()));
        Assert.Equal(50500m, invoice.GetProperty("subTotal").GetDecimal());

        var lpo = await Json(await api.GetAsync($"/api/progress-lpos/{s.Lpo}", s.Manager));
        Assert.Equal(50m, lpo.GetProperty("certifiedQty3").GetDecimal());
        Assert.Equal(50500m, lpo.GetProperty("certifiedAmount").GetDecimal());

        // The next claim carries on from what was certified, and shows what each floor has had.
        var next = await Json(await api.GetAsync($"/api/progress-claims/{await NewClaimAsync(s)}", s.Manager));
        Assert.Equal(500m, next.GetProperty("figures").GetProperty("stage2").GetProperty("previousQty").GetDecimal());
        var floorOne = next.GetProperty("earlier").EnumerateArray().Single(e => e.GetProperty("floor").GetString() == "1");
        Assert.Equal(600m, floorOne.GetProperty("metres2").GetDecimal());
    }

    [Fact]
    public async Task Marks_AreChecked_AndTheUnitIsFixedOnceClaimsExist()
    {
        var s = await SetupAsync();
        var claim = await NewClaimAsync(s);

        Assert.Equal(HttpStatusCode.BadRequest, (await MarkAsync(s, claim, Line("1", -1m, 0m, 0m))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await MarkAsync(s, claim, Line("1", 1.234m, 0m, 0m))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await MarkAsync(s, claim, Line("1", 1m, 0m, 0m), Line("1", 1m, 0m, 0m))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await MarkAsync(s, claim, Line("1", 0m, 0m, 0m))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await api.PostAsync($"/api/progress-claims/{claim}/submit", new { }, s.Manager)).StatusCode);
        // A floor Site Progress does not list is kept as typed.
        Assert.Equal(HttpStatusCode.OK, (await MarkAsync(s, claim, Line("Roof", 12m, 0m, 0m))).StatusCode);

        var asSquareMetres = new
        {
            projectId = s.Project, clientId = s.Client, lpoNumber = s.Number, sectionTitle = "BALUSTRADE", scope = "Installation of balustrade",
            unit = "SQM", lpoQty = 6000m, rate = 110m, stage1Label = "A", stage1Percent = 50m, stage2Label = "B", defaultWidth = 1000, defaultHeight = 1000,
            isActive = true,
        };
        var changed = await api.SendAsync(HttpMethod.Put, $"/api/progress-lpos/{s.Lpo}", asSquareMetres, s.Manager);
        Assert.Equal(HttpStatusCode.BadRequest, changed.StatusCode);
        Assert.Contains("unit", await changed.Content.ReadAsStringAsync());
    }

    private static async Task<JsonElement> Json(HttpResponseMessage response) => await TestWorkers.ReadJsonAsync(response);
}
