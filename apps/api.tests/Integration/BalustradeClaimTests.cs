using System.Net;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Tests.Helpers;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>
/// Balustrade on the client's sheet (balustrade2.xlsx): apartments are created in Site Progress with their glass and metres, a
/// floor is claimed once every apartment is complete, and all four parts (F Brackets 15, Gasket 10, Glass 75, Top Rail 10, so
/// 110 per LM) are claimed together. Floor 25 comes to 153.048 LM, AED 16,835.28 before VAT.
/// </summary>
public class BalustradeClaimTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private sealed record Setup(int Lpo, string Manager, int Project, int Client, string Number);

    private static readonly (string Apartment, decimal Metres)[] Floor25 =
    [
        ("1", 9.52m), ("2", 23.882m), ("3", 23.882m), ("4&5", 9.92m), ("6", 9.52m),
        ("7", 9.52m), ("8&9", 23.882m), ("9&10", 23.882m), ("11&12", 9.52m), ("13", 9.52m),
    ];

    private static object Flr(string name) => new { floor = name, frames = 0, glass = 0, shutters = 0, alignment = "NotComplete", completion = "InProgress", wirStatus = "Pending", remarks = "" };

    private static object Apt(string floor, string apartment, int installed, decimal metres, int total = 20) =>
        new { floor, apartment, glassTotal = total, glassInstalled = installed, metres };

    private static object[] Apartments25(int installedOfLast = 20, bool allDone = true) =>
        Floor25.Select((a, i) => Apt("25", a.Apartment, i == Floor25.Length - 1 ? installedOfLast : allDone ? 20 : 0, a.Metres)).ToArray();

    private Task<HttpResponseMessage> SaveSiteAsync(Setup s, object[] floors, object[]? apartments, string date = "2026-12-01") =>
        api.SendAsync(HttpMethod.Put, $"/api/site-progress/{s.Project}/{date}", apartments is null ? new { floors } : new { floors, apartments }, s.Manager);

    private async Task<Setup> SetupAsync(int installedOfLast = 20)
    {
        var (_, manager) = await TestWorkers.SignInAsync(api, Roles.Manager);
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var project = (await Json(await api.PostAsync("/api/site-projects", new { name = "Balustrade Tower " + suffix, isBalustrade = true }, manager))).GetProperty("id").GetInt32();
        var client = (await Json(await api.PostAsync("/api/invoice-clients", new { name = "AII " + suffix, trn = "100220994600003", address = "Dubai" }, manager))).GetProperty("id").GetInt32();
        var number = "AII-PO-" + suffix;
        var created = await api.PostAsync("/api/progress-lpos", Lpo(project, client, number), manager);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var s = new Setup((await Json(created)).GetProperty("id").GetInt32(), manager, project, client, number);
        var apartments = Apartments25(installedOfLast).Concat([Apt("26", "1", 5, 9.52m)]).ToArray();
        Assert.Equal(HttpStatusCode.OK, (await SaveSiteAsync(s, [Flr("25"), Flr("26")], apartments)).StatusCode);
        return s;
    }

    private static object Lpo(int project, int client, string number, decimal? partRate4 = 10m) => new
    {
        projectId = project, clientId = client, lpoNumber = number, sectionTitle = "BALUSTRADE", scope = "Installation of balustrade",
        unit = "LM", lpoQty = 6000m, stage1Label = "F Brackets", stage2Label = "Gasket", stage3Label = "Glass", stage4Label = "Top Rail",
        partRate1 = 15m, partRate2 = 10m, partRate3 = 75m, partRate4, reviewer = "Site team",
    };

    private static object Floor(string floor) => new { floor };

    private async Task<int> NewClaimAsync(Setup s) =>
        (await Json(await api.PostAsync("/api/progress-claims", new { lpoId = s.Lpo }, s.Manager))).GetProperty("id").GetInt32();

    private Task<HttpResponseMessage> MarkAsync(Setup s, int claim, params object[] lines) =>
        api.SendAsync(HttpMethod.Put, $"/api/progress-claims/{claim}", new { claimDate = "2026-12-06", claimMonth = "2026-12", lines }, s.Manager);

    private Task<HttpResponseMessage> CertifyAsync(Setup s, int claim, decimal metres) => api.PostAsync($"/api/progress-claims/{claim}/certify",
        new { pcRef = "PC-01", certifiedDate = "2026-12-07", certifiedQty1 = metres }, s.Manager);

    [Fact]
    public async Task ProjectType_DecidesApartmentsAndTheClaimMeasure()
    {
        var s = await SetupAsync();
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var created = await Json(await api.PostAsync("/api/site-projects", new { name = "Glass Tower " + suffix }, s.Manager));
        Assert.False(created.GetProperty("isBalustrade").GetBoolean());
        var glass = s with { Project = created.GetProperty("id").GetInt32() };

        // No apartments and no running-metre LPO on an ordinary project, and no square-metre LPO on a balustrade one.
        Assert.Equal(HttpStatusCode.BadRequest, (await SaveSiteAsync(glass, [Flr("1")], [Apt("1", "1", 0, 1m)])).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SaveSiteAsync(glass, [Flr("1")], [])).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await api.PostAsync("/api/progress-lpos", Lpo(glass.Project, s.Client, s.Number + "-G"), s.Manager)).StatusCode);

        // A project whose apartments and LPOs depend on its type keeps it; an unused one can be switched.
        async Task<HttpStatusCode> SetType(int id, string name, bool balustrade) =>
            (await api.SendAsync(HttpMethod.Put, $"/api/site-projects/{id}", new { name, isActive = true, isBalustrade = balustrade }, s.Manager)).StatusCode;
        Assert.Equal(HttpStatusCode.BadRequest, await SetType(s.Project, "Balustrade renamed " + suffix, false));
        Assert.Equal(HttpStatusCode.OK, await SetType(glass.Project, "Glass Tower " + suffix, true));
        Assert.Equal(HttpStatusCode.Created, (await api.PostAsync("/api/progress-lpos", Lpo(glass.Project, s.Client, s.Number + "-H"), s.Manager)).StatusCode);
    }

    [Fact]
    public async Task SiteProgress_KeepsApartmentsEachDay_AndChecksThem()
    {
        var s = await SetupAsync();

        var report = await Json(await api.GetAsync($"/api/site-progress/{s.Project}?date=2026-12-01", s.Manager));
        var saved = report.GetProperty("apartments").EnumerateArray().ToList();
        Assert.Equal(11, saved.Count);
        Assert.Equal(23.882m, saved[1].GetProperty("metres").GetDecimal());

        // A later day starts from the day before; saving only floors keeps the apartments.
        var next = await Json(await SaveSiteAsync(s, [Flr("25"), Flr("26")], null, "2026-12-02"));
        Assert.Equal(11, next.GetProperty("apartments").GetArrayLength());
        // ...except on a floor that was taken out.
        var without26 = await Json(await SaveSiteAsync(s, [Flr("25")], null, "2026-12-03"));
        Assert.Equal(10, without26.GetProperty("apartments").GetArrayLength());

        async Task<HttpResponseMessage> Try(params object[] apartments) => await SaveSiteAsync(s, [Flr("25")], apartments, "2026-12-04");
        Assert.Equal(HttpStatusCode.BadRequest, (await Try(Apt("40", "1", 0, 1m))).StatusCode);          // floor not in the report
        Assert.Equal(HttpStatusCode.BadRequest, (await Try(Apt("25", "1", 0, 1m), Apt("25", "1", 0, 2m))).StatusCode); // twice
        Assert.Equal(HttpStatusCode.BadRequest, (await Try(Apt("25", "1", 21, 1m))).StatusCode);         // more than it has
        Assert.Equal(HttpStatusCode.BadRequest, (await Try(Apt("25", "1", 0, 1.2345m))).StatusCode);     // 4 decimals
        Assert.Equal(HttpStatusCode.OK, (await Try(Apt("25", "1", 0, 1.234m))).StatusCode);
    }

    [Fact]
    public async Task Lpo_HasFourParts_AndOffersTheFloorsWithApartments()
    {
        var s = await SetupAsync(installedOfLast: 19);

        var lpo = await Json(await api.GetAsync($"/api/progress-lpos/{s.Lpo}", s.Manager));
        Assert.Equal("LM", lpo.GetProperty("unit").GetString());
        Assert.Equal(110m, lpo.GetProperty("rate").GetDecimal());
        Assert.Equal([15m, 10m, 75m, 10m], new[] { "rate1", "rate2", "rate3", "rate4" }.Select(k => lpo.GetProperty(k).GetDecimal()));

        var floors = (await Json(await api.GetAsync($"/api/progress-lpos/{s.Lpo}/floors", s.Manager))).GetProperty("balustrade").EnumerateArray().ToList();
        var f25 = floors.Single(f => f.GetProperty("floor").GetString() == "25");
        Assert.False(f25.GetProperty("complete").GetBoolean());   // the last apartment has 19 of 20 glass
        Assert.Equal(153.048m, f25.GetProperty("totalMetres").GetDecimal());
        Assert.Equal(152.572m, f25.GetProperty("metres").GetDecimal());   // claimable now: the last apartment has 19 of 20 glass, so 9.044 of its 9.52
        Assert.Equal(10, f25.GetProperty("apartments").GetArrayLength());

        var noPart4Rate = await api.PostAsync("/api/progress-lpos", Lpo(s.Project, s.Client, s.Number + "-B", partRate4: null), s.Manager);
        Assert.Equal(HttpStatusCode.BadRequest, noPart4Rate.StatusCode);
        Assert.Contains("partRate4", await noPart4Rate.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task AFloor_IsClaimedWithAllFourPartsTogether_AndAnIncompleteOneBillsOnlyWhatIsInstalled()
    {
        var s = await SetupAsync(installedOfLast: 19);
        var claim = await NewClaimAsync(s);

        // An incomplete floor can be claimed: each apartment bills its installed share.
        var part = await Json(await MarkAsync(s, claim, Floor("25"), Floor("26")));
        var partLines = part.GetProperty("lines").EnumerateArray().ToList();
        Assert.Equal(11, partLines.Count);
        Assert.Equal(152.572m + 2.38m, partLines.Sum(l => l.GetProperty("metres").GetDecimal()));   // floor 25 less 1/20 of apartment 13; floor 26 is 5 of 20 glass
        Assert.Equal(HttpStatusCode.BadRequest, (await MarkAsync(s, claim, Floor("99"))).StatusCode);   // no apartments

        // The last glass goes in: the floor is claimed whole.
        Assert.Equal(HttpStatusCode.OK, (await SaveSiteAsync(s, [Flr("25"), Flr("26")], Apartments25().Concat([Apt("26", "1", 5, 9.52m)]).ToArray(), "2026-12-05")).StatusCode);
        var marked = await Json(await MarkAsync(s, claim, Floor("25")));
        var lines = marked.GetProperty("lines").EnumerateArray().ToList();
        Assert.Equal(10, lines.Count);                       // a line an apartment
        Assert.Equal("4&5", lines[3].GetProperty("itemCode").GetString());
        var figures = marked.GetProperty("figures");
        Assert.Equal(6000m * 110m, figures.GetProperty("lpoAmount").GetDecimal());
        var stages = new[] { "stage1", "stage2", "stage3", "stage4" }.Select(k => figures.GetProperty(k)).ToList();
        Assert.Equal([153.048m, 153.048m, 153.048m, 153.048m], stages.Select(x => x.GetProperty("currentQty").GetDecimal()));
        Assert.Equal([2295.72m, 1530.48m, 11478.60m, 1530.48m], stages.Select(x => x.GetProperty("currentAmount").GetDecimal()));
        Assert.Equal(16835.28m, figures.GetProperty("subTotal").GetDecimal());
        Assert.Equal(841.76m, figures.GetProperty("vat").GetDecimal());
        Assert.Equal(17677.04m, figures.GetProperty("total").GetDecimal());

        // What Site Progress shows after the claim was saved changes it: the claim can't be sent until it is saved again.
        Assert.Equal(HttpStatusCode.OK, (await SaveSiteAsync(s, [Flr("25"), Flr("26")],
            Floor25.Select((a, i) => Apt("25", a.Apartment, 20, i == 1 ? 20m : a.Metres)).Concat([Apt("26", "1", 5, 9.52m)]).ToArray(), "2026-12-06")).StatusCode);
        var stale = await api.PostAsync($"/api/progress-claims/{claim}/submit", new { }, s.Manager);
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        Assert.Contains("Site Progress has changed", await stale.Content.ReadAsStringAsync());
        var remarked = await Json(await MarkAsync(s, claim, Floor("25")));
        Assert.Equal(149.166m * 110m, remarked.GetProperty("figures").GetProperty("subTotal").GetDecimal(), 2);
    }

    [Fact]
    public async Task APartClaim_LeavesTheRestOfTheFloor_ForALaterClaim()
    {
        var s = await SetupAsync(installedOfLast: 10);   // the last apartment is half done
        var first = await NewClaimAsync(s);
        var marked = await Json(await MarkAsync(s, first, Floor("25")));
        Assert.Equal(153.048m - 4.76m, marked.GetProperty("lines").EnumerateArray().Sum(l => l.GetProperty("metres").GetDecimal()));
        Assert.Equal(HttpStatusCode.OK, (await api.PostAsync($"/api/progress-claims/{first}/submit", new { }, s.Manager)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await CertifyAsync(s, first, 100m)).StatusCode);   // the next claim starts once this one is certified

        async Task<JsonElement> Floor25State() => (await Json(await api.GetAsync($"/api/progress-lpos/{s.Lpo}/floors", s.Manager)))
            .GetProperty("balustrade").EnumerateArray().Single(f => f.GetProperty("floor").GetString() == "25");

        // Nothing new is installed, so there is nothing to claim yet; the floor is not "claimed" because it is not all billed.
        var waiting = await Floor25State();
        Assert.Equal(0m, waiting.GetProperty("metres").GetDecimal());
        Assert.False(waiting.GetProperty("claimed").GetBoolean());
        var idle = await NewClaimAsync(s);
        var nothing = await MarkAsync(s, idle, Floor("25"));
        Assert.Equal(HttpStatusCode.BadRequest, nothing.StatusCode);
        Assert.Contains("no new glass", await nothing.Content.ReadAsStringAsync());

        // The rest of the glass goes in: only that apartment's remaining half is claimable, and then the floor is fully claimed.
        Assert.Equal(HttpStatusCode.OK, (await SaveSiteAsync(s, [Flr("25"), Flr("26")], Apartments25().Concat([Apt("26", "1", 5, 9.52m)]).ToArray(), "2026-12-05")).StatusCode);
        Assert.Equal(4.76m, (await Floor25State()).GetProperty("metres").GetDecimal());
        var rest = await Json(await MarkAsync(s, idle, Floor("25")));
        var line = Assert.Single(rest.GetProperty("lines").EnumerateArray());
        Assert.Equal("13", line.GetProperty("itemCode").GetString());
        Assert.Equal(4.76m, line.GetProperty("metres").GetDecimal());
        Assert.Equal(HttpStatusCode.OK, (await api.PostAsync($"/api/progress-claims/{idle}/submit", new { }, s.Manager)).StatusCode);
        Assert.True((await Floor25State()).GetProperty("claimed").GetBoolean());
    }

    [Fact]
    public async Task Claim_IsCertifiedInOneQuantity_InvoicedAPart_AndPrinted()
    {
        var s = await SetupAsync();
        var claim = await NewClaimAsync(s);
        Assert.Equal(HttpStatusCode.OK, (await MarkAsync(s, claim, Floor("25"))).StatusCode);
        var submitted = await Json(await api.PostAsync($"/api/progress-claims/{claim}/submit", new { }, s.Manager));
        Assert.Equal("Submitted", submitted.GetProperty("status").GetString());

        var pdf = await api.GetAsync($"/api/progress-claims/{claim}/pdf", s.Manager);
        Assert.Equal("application/pdf", pdf.Content.Headers.ContentType?.MediaType);
        using (var document = UglyToad.PdfPig.PdfDocument.Open(await pdf.Content.ReadAsByteArrayAsync()))
        {
            var text = string.Join(" ", document.GetPages().SelectMany(p => p.GetWords()).Select(w => w.Text));
            Assert.Contains("Total Cost: 110 / LM", text);
            Assert.Contains("QTY LM", text);
            Assert.Contains("Aprt", text);
            Assert.Contains("23.882", text);
            Assert.Contains("153.048", text);
            Assert.Contains("16,835.28", text);
            Assert.DoesNotContain("Weightage", text);
        }

        // One quantity for all four parts, up to what was claimed.
        Assert.Equal(HttpStatusCode.BadRequest, (await CertifyAsync(s, claim, 153.049m)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await CertifyAsync(s, claim, 100.0001m)).StatusCode);
        var certified = await Json(await CertifyAsync(s, claim, 100m));
        Assert.Equal(11000m, certified.GetProperty("certifiedAmount").GetDecimal());

        var tax = await Json(await api.PostAsync($"/api/progress-claims/{claim}/tax-invoice", new { }, s.Manager));
        var lines = tax.GetProperty("lines").EnumerateArray().ToList();
        Assert.Equal([15m, 10m, 75m, 10m], lines.Select(l => l.GetProperty("rate").GetDecimal()));
        Assert.Equal([100m, 100m, 100m, 100m], lines.Select(l => l.GetProperty("quantity").GetDecimal()));
        Assert.Equal(11000m, tax.GetProperty("subTotal").GetDecimal());

        var lpo = await Json(await api.GetAsync($"/api/progress-lpos/{s.Lpo}", s.Manager));
        Assert.Equal(100m, lpo.GetProperty("certifiedQty1").GetDecimal());
        Assert.Equal(11000m, lpo.GetProperty("certifiedAmount").GetDecimal());

        // Floor 25 is claimed now, whatever was certified; floor 26 isn't complete.
        var next = await NewClaimAsync(s);
        var again = await MarkAsync(s, next, Floor("25"));
        Assert.Equal(HttpStatusCode.BadRequest, again.StatusCode);
        Assert.Contains("already been claimed", await again.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task ThreeDecimalQuantities_AreInvoicedExactly()
    {
        var s = await SetupAsync();
        var claim = await NewClaimAsync(s);
        Assert.Equal(HttpStatusCode.OK, (await MarkAsync(s, claim, Floor("25"))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.PostAsync($"/api/progress-claims/{claim}/submit", new { }, s.Manager)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await CertifyAsync(s, claim, 153.048m)).StatusCode);
        var tax = await Json(await api.PostAsync($"/api/progress-claims/{claim}/tax-invoice", new { }, s.Manager));
        Assert.Equal(153.048m, tax.GetProperty("lines")[0].GetProperty("quantity").GetDecimal());
        Assert.Equal(16835.28m, tax.GetProperty("subTotal").GetDecimal());
        Assert.Equal(17677.04m, tax.GetProperty("total").GetDecimal());
    }

    [Fact]
    public async Task TheUnit_IsFixedOnceClaimsExist()
    {
        var s = await SetupAsync();
        await NewClaimAsync(s);
        var asSquareMetres = new
        {
            projectId = s.Project, clientId = s.Client, lpoNumber = s.Number, sectionTitle = "X", scope = "X", unit = "SQM", lpoQty = 6000m, rate = 110m,
            stage1Label = "A", stage1Percent = 50m, stage2Label = "B", defaultWidth = 1000, defaultHeight = 1000, isActive = true,
        };
        var changed = await api.SendAsync(HttpMethod.Put, $"/api/progress-lpos/{s.Lpo}", asSquareMetres, s.Manager);
        Assert.Equal(HttpStatusCode.BadRequest, changed.StatusCode);
        Assert.Contains("unit", await changed.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task ASupervisor_CanUpdateApartments_ButNotOnAFloorAManagerLocked()
    {
        var s = await SetupAsync();
        var (_, supervisor) = await TestWorkers.SignInAsync(api, Roles.Supervisor);
        object Floor25(bool locked) => new { floor = "25", frames = 0, glass = 0, shutters = 0, alignment = "NotComplete", completion = "InProgress", wirStatus = "Pending", remarks = "", isLocked = locked };
        object[] Apartments(int installedFirstOnFloor25, int installedOnFloor26) =>
            Floor25Apartments(installedFirstOnFloor25).Concat([Apt("26", "1", installedOnFloor26, 9.52m)]).ToArray();
        Task<HttpResponseMessage> Save(string token, object[] apartments) =>
            api.SendAsync(HttpMethod.Put, $"/api/site-progress/{s.Project}/2026-12-02", new { floors = new[] { Floor25(true), Flr("26") }, apartments }, token);

        // The manager locks floor 25 and saves its apartments as they are.
        Assert.Equal(HttpStatusCode.OK, (await Save(s.Manager, Apartments(20, 5))).StatusCode);

        // A supervisor can update the other floor...
        Assert.Equal(HttpStatusCode.OK, (await Save(supervisor, Apartments(20, 12))).StatusCode);
        // ...but not touch the locked one, however small the change.
        var refused = await Save(supervisor, Apartments(19, 12));
        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Contains("locked", await refused.Content.ReadAsStringAsync());
        // The manager still can.
        Assert.Equal(HttpStatusCode.OK, (await Save(s.Manager, Apartments(19, 12))).StatusCode);
    }

    private static object[] Floor25Apartments(int installedFirst) =>
        Floor25.Select((a, i) => Apt("25", a.Apartment, i == 0 ? installedFirst : 20, a.Metres)).ToArray();

    [Fact]
    public async Task SettingApartmentsUp_NeedsItsOwnRight_ButUpdatingGlassDoesNot()
    {
        var s = await SetupAsync();
        var (_, supervisor) = await TestWorkers.SignInAsync(api, Roles.Supervisor);
        Task<HttpResponseMessage> Save(string token, object[] apartments) =>
            api.SendAsync(HttpMethod.Put, $"/api/site-progress/{s.Project}/2026-12-03", new { floors = new[] { Flr("25"), Flr("26") }, apartments }, token);
        object[] With(Func<(string Apartment, decimal Metres), object> floor25, params object[] more) => Floor25.Select(floor25).Concat(more).ToArray();
        object Same((string Apartment, decimal Metres) a) => Apt("25", a.Apartment, 20, a.Metres);
        var floor26 = Apt("26", "1", 5, 9.52m);

        // Glass installed is the supervisor's daily job.
        Assert.Equal(HttpStatusCode.OK, (await Save(supervisor, With(a => Apt("25", a.Apartment, 7, a.Metres), floor26))).StatusCode);
        // Metres, glass count, adding and removing are setup.
        foreach (var attempt in new[]
                 {
                     With(a => Apt("25", a.Apartment, 20, a.Metres + 1), floor26),
                     With(a => Apt("25", a.Apartment, 20, a.Metres, total: 25), floor26),
                     With(Same, floor26, Apt("25", "99", 0, 5m)),
                     Floor25.Skip(1).Select(Same).Concat([floor26]).ToArray(),
                 })
        {
            var refused = await Save(supervisor, attempt);
            Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
            Assert.Contains("Set up apartments", await refused.Content.ReadAsStringAsync());
        }
        // Saving the report with the same apartments (a new day carries them over) is not setup.
        Assert.Equal(HttpStatusCode.OK, (await Save(supervisor, With(Same, floor26))).StatusCode);
        // A manager has the right.
        Assert.Equal(HttpStatusCode.OK, (await Save(s.Manager, With(a => Apt("25", a.Apartment, 20, a.Metres + 1), floor26))).StatusCode);
    }

    [Fact]
    public async Task ABalustradeLpo_CanBeDeleted_UntilItHasClaims()
    {
        var s = await SetupAsync();
        var claim = await NewClaimAsync(s);
        Assert.Equal(HttpStatusCode.Conflict, (await api.SendAsync(HttpMethod.Delete, $"/api/progress-lpos/{s.Lpo}", null, s.Manager)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await api.SendAsync(HttpMethod.Delete, $"/api/progress-claims/{claim}", null, s.Manager)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await api.SendAsync(HttpMethod.Delete, $"/api/progress-lpos/{s.Lpo}", null, s.Manager)).StatusCode);
    }

    private static async Task<JsonElement> Json(HttpResponseMessage response) => await TestWorkers.ReadJsonAsync(response);
}
