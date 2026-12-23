using System.Net;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Tests.Helpers;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>
/// Progress claims against the One By Binghatti figures: LPO 4,250 m² at 120 AED/m², 15% alignment and 85% installation,
/// every shutter 2400 × 3300 mm (7.92 m²). October claimed 112 shutters (887.04 m²), November 248 (1,964.16 m²).
/// </summary>
public class ProgressClaimTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private static readonly string[] Codes = Enumerable.Range(1, 18).Select(i => $"CW{i:00}").ToArray();

    private sealed record Setup(int Lpo, string Manager);

    private async Task<Setup> SetupAsync()
    {
        var (_, manager) = await TestWorkers.SignInAsync(api, Roles.Manager);
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var project = await Json(await api.PostAsync("/api/site-projects", new { name = "One By Binghatti " + suffix }, manager));
        var projectId = project.GetProperty("id").GetInt32();
        var floors = new object[]
        {
            Floor("14", "Approved"), Floor("16", "ApprovedWithComments"), Floor("19", "Rejected"),
        };
        Assert.Equal(HttpStatusCode.OK, (await api.SendAsync(HttpMethod.Put, $"/api/site-progress/{projectId}/2026-11-03", new { floors }, manager)).StatusCode);
        var client = await Json(await api.PostAsync("/api/invoice-clients", new { name = "Advanced Innovative Industries " + suffix, trn = "100220994600003", address = "Dubai Silicon Oasis" }, manager));
        var created = await api.PostAsync("/api/progress-lpos", Lpo(projectId, client.GetProperty("id").GetInt32(), "AII-PO-" + suffix), manager);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        return new((await Json(created)).GetProperty("id").GetInt32(), manager);
    }

    private static object Floor(string name, string wir, int frames = 999, int shutters = 999) =>
        new { floor = name, frames, glass = frames, shutters, alignment = "Complete", completion = "Completed", wirStatus = wir, remarks = "" };

    private static object Lpo(int projectId, int clientId, string number, decimal rate = 120m, bool? isActive = null, decimal lpoQty = 4250m) => new
    {
        projectId, clientId, lpoNumber = number, lpoDate = "2026-10-19", sectionTitle = "SLIDING DOOR SHUTTER", scope = "Installation of Sliding Door Shutter",
        lpoQty, rate, stage1Label = "Alignment of outer frames", stage1Percent = 15m, stage2Label = "Installation of shutters with glass",
        defaultWidth = 2400, defaultHeight = 3300, reviewer = "Binghatti Project manager / Site team", isActive,
        itemTypes = Codes.Select(code => new { code, width = 2400, height = 3300 }).ToArray(),
    };

    private static object Line(string floor, string code, int aligned, int installed) => new { floor, itemCode = code, alignedQty = aligned, installedQty = installed };

    private async Task<int> NewClaimAsync(Setup s)
    {
        var created = await api.PostAsync("/api/progress-claims", new { lpoId = s.Lpo }, s.Manager);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        return (await Json(created)).GetProperty("id").GetInt32();
    }

    private Task<HttpResponseMessage> MarkAsync(Setup s, int claim, object[] lines, string month = "2026-10") =>
        api.SendAsync(HttpMethod.Put, $"/api/progress-claims/{claim}", new { claimDate = "2026-11-06", claimMonth = month, lines }, s.Manager);

    private Task<HttpResponseMessage> CertifyAsync(Setup s, int claim, decimal q1, decimal q2, string pc = "AII-PO-000019513-P1") =>
        api.PostAsync($"/api/progress-claims/{claim}/certify", new { pcRef = pc, certifiedDate = "2026-11-07", certifiedQty1 = q1, certifiedQty2 = q2 }, s.Manager);

    /// <summary>112 shutters on floor 14: CW01 to CW14, 8 of each.</summary>
    private static object[] October() => Codes.Take(14).Select(c => Line("14", c, 8, 8)).ToArray();

    /// <summary>248 shutters: CW15 to CW18 on floor 14 (10 each) and CW01 to CW13 on floor 16 (16 each).</summary>
    private static object[] November() =>
        Codes.Skip(14).Select(c => Line("14", c, 10, 10)).Concat(Codes.Take(13).Select(c => Line("16", c, 16, 16))).ToArray();

    [Fact]
    public async Task OctoberAndNovember_MatchTheClientsInvoices_AndTheTaxInvoiceIsForTheCertifiedAmount()
    {
        var s = await SetupAsync();

        var october = await NewClaimAsync(s);
        Assert.Equal(HttpStatusCode.OK, (await MarkAsync(s, october, October())).StatusCode);
        var submitted = await Json(await api.PostAsync($"/api/progress-claims/{october}/submit", new { }, s.Manager));
        Assert.Equal("Submitted", submitted.GetProperty("status").GetString());
        Assert.Equal("PI-00001", submitted.GetProperty("number").GetString());
        var f1 = submitted.GetProperty("figures");
        Assert.Equal(887.04m, f1.GetProperty("stage1").GetProperty("currentQty").GetDecimal());
        Assert.Equal(15966.72m, f1.GetProperty("stage1").GetProperty("currentAmount").GetDecimal());
        Assert.Equal(90478.08m, f1.GetProperty("stage2").GetProperty("currentAmount").GetDecimal());
        Assert.Equal(106444.80m, f1.GetProperty("subTotal").GetDecimal());
        Assert.Equal(5322.24m, f1.GetProperty("vat").GetDecimal());
        Assert.Equal(111767.04m, f1.GetProperty("total").GetDecimal());

        // November cannot start until October is certified.
        Assert.Equal(HttpStatusCode.Conflict, (await api.PostAsync("/api/progress-claims", new { lpoId = s.Lpo }, s.Manager)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await CertifyAsync(s, october, 887.04m, 887.04m)).StatusCode);
        var taxResponse = await api.PostAsync($"/api/progress-claims/{october}/tax-invoice", new { }, s.Manager);
        Assert.Equal(HttpStatusCode.Created, taxResponse.StatusCode);
        var tax = await Json(taxResponse);
        Assert.Equal("Draft", tax.GetProperty("status").GetString());
        Assert.Equal("AII-PO-000019513-P1", tax.GetProperty("pcRef").GetString());
        Assert.Equal(1, tax.GetProperty("lines").GetArrayLength());
        Assert.Equal(887.04m, tax.GetProperty("lines")[0].GetProperty("quantity").GetDecimal());
        Assert.Equal(120m, tax.GetProperty("lines")[0].GetProperty("rate").GetDecimal());
        Assert.Equal(111767.04m, tax.GetProperty("total").GetDecimal());
        Assert.Equal(HttpStatusCode.Conflict, (await api.PostAsync($"/api/progress-claims/{october}/tax-invoice", new { }, s.Manager)).StatusCode);

        // The progress invoice printed the number kept at submission, and the tax invoice is issued under that same number.
        var reserved = submitted.GetProperty("reservedInvoiceNumber").GetString();
        Assert.Matches(@"^INV-[0-9]{6}$", reserved);
        var issuedTax = await Json(await api.PostAsync($"/api/invoices/{tax.GetProperty("id").GetInt32()}/issue", new { }, s.Manager));
        Assert.Equal(reserved, issuedTax.GetProperty("number").GetString());

        var november = await NewClaimAsync(s);
        var marked = await Json(await MarkAsync(s, november, November(), "2026-11"));
        Assert.Equal("PI-00002", marked.GetProperty("number").GetString());
        var f2 = marked.GetProperty("figures");
        var stage1 = f2.GetProperty("stage1");
        Assert.Equal(887.04m, stage1.GetProperty("previousQty").GetDecimal());
        Assert.Equal(1964.16m, stage1.GetProperty("currentQty").GetDecimal());
        Assert.Equal(2851.20m, stage1.GetProperty("overallQty").GetDecimal());
        Assert.Equal(1398.80m, stage1.GetProperty("pendingQty").GetDecimal());
        Assert.Equal(15966.72m, stage1.GetProperty("paidAmount").GetDecimal());
        Assert.Equal(60533.28m, stage1.GetProperty("pendingAmount").GetDecimal());
        Assert.Equal(35354.88m, stage1.GetProperty("currentAmount").GetDecimal());
        Assert.Equal(200344.32m, f2.GetProperty("stage2").GetProperty("currentAmount").GetDecimal());
        Assert.Equal(510000m, f2.GetProperty("lpoAmount").GetDecimal());
        Assert.Equal(106444.80m, f2.GetProperty("paidAmount").GetDecimal());
        Assert.Equal(235699.20m, f2.GetProperty("subTotal").GetDecimal());
        Assert.Equal(11784.96m, f2.GetProperty("vat").GetDecimal());
        Assert.Equal(247484.16m, f2.GetProperty("total").GetDecimal());
        Assert.Equal(248, f2.GetProperty("installedUnits").GetInt32());
    }

    [Fact]
    public async Task ACertifiedClaim_CanBeLinked_ToTheTaxInvoiceAlreadyRaisedForIt()
    {
        var s = await SetupAsync();
        var lpo = await Json(await api.GetAsync($"/api/progress-lpos/{s.Lpo}", s.Manager));
        var clientId = lpo.GetProperty("clientId").GetInt32();
        var claim = await NewClaimAsync(s);
        Assert.Equal(HttpStatusCode.OK, (await MarkAsync(s, claim, October())).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.PostAsync($"/api/progress-claims/{claim}/submit", new { }, s.Manager)).StatusCode);

        async Task<int> InvoiceAsync(decimal qty)
        {
            var created = await api.PostAsync("/api/invoices", new
            {
                clientId, invoiceDate = "2026-11-13", dueDate = "2026-12-13", project = "One By Binghatti",
                lines = new[] { new { description = "Installation of Sliding Door Shutter", quantity = qty, rate = 120m } },
            }, s.Manager);
            Assert.Equal(HttpStatusCode.Created, created.StatusCode);
            return (await Json(created)).GetProperty("id").GetInt32();
        }
        var right = await InvoiceAsync(887.04m);
        var wrong = await InvoiceAsync(800m);
        Task<HttpResponseMessage> Link(int invoiceId) => api.PostAsync($"/api/progress-claims/{claim}/link-invoice", new { invoiceId }, s.Manager);

        // Not before the certificate.
        Assert.Equal(HttpStatusCode.Conflict, (await Link(right)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await CertifyAsync(s, claim, 887.04m, 887.04m)).StatusCode);
        // Not an invoice for another amount, and HR only reads.
        Assert.Equal(HttpStatusCode.Conflict, (await Link(wrong)).StatusCode);
        var (_, hr) = await TestWorkers.SignInAsync(api, Roles.HR);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.PostAsync($"/api/progress-claims/{claim}/link-invoice", new { invoiceId = right }, hr)).StatusCode);

        var linked = await Link(right);
        Assert.Equal(HttpStatusCode.OK, linked.StatusCode);
        Assert.Equal(right, (await Json(linked)).GetProperty("invoiceId").GetInt32());
        // Linked once: neither a second link nor a new invoice.
        Assert.Equal(HttpStatusCode.Conflict, (await Link(right)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await api.PostAsync($"/api/progress-claims/{claim}/tax-invoice", new { }, s.Manager)).StatusCode);
    }

    [Fact]
    public async Task Marking_IsRefused_OnAFloorWithoutAnApprovedWir_OrAnUnknownItem()
    {
        var s = await SetupAsync();
        var claim = await NewClaimAsync(s);

        var rejected = await MarkAsync(s, claim, [Line("19", "CW01", 1, 1)]);
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
        Assert.Contains("no approved WIR", await rejected.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.BadRequest, (await MarkAsync(s, claim, [Line("22", "CW01", 1, 1)])).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await MarkAsync(s, claim, [Line("14", "CW99", 1, 1)])).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await MarkAsync(s, claim, [Line("14", "CW01", 1, 1), Line("14", "cw01", 2, 2)])).StatusCode);

        var floors = await Json(await api.GetAsync($"/api/progress-lpos/{s.Lpo}/floors", s.Manager));
        Assert.Equal(["14", "16"], floors.GetProperty("approved").EnumerateArray().Select(f => f.GetProperty("floor").GetString()!).ToArray());
        Assert.Equal(["19"], floors.GetProperty("notApproved").EnumerateArray().Select(f => f.GetString()!).ToArray());

        // An empty claim cannot be submitted.
        Assert.Equal(HttpStatusCode.OK, (await MarkAsync(s, claim, [Line("14", "CW01", 0, 0)])).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await api.PostAsync($"/api/progress-claims/{claim}/submit", new { }, s.Manager)).StatusCode);
    }

    /// <summary>
    /// The claim screen sends a line for every floor x shutter type, blank boxes included, so a tall building with many
    /// types is well past a thousand lines.
    /// </summary>
    [Fact]
    public async Task ATallBuildingWithManyShutterTypes_CanBeSavedAsOneClaim()
    {
        var s = await SetupAsync();
        var lpo = await Json(await api.GetAsync($"/api/progress-lpos/{s.Lpo}", s.Manager));
        var projectId = lpo.GetProperty("projectId").GetInt32();
        var floorNames = Enumerable.Range(1, 40).Select(i => i.ToString()).ToArray();
        Assert.Equal(HttpStatusCode.OK, (await api.SendAsync(HttpMethod.Put, $"/api/site-progress/{projectId}/2026-11-04",
            new { floors = floorNames.Select(f => Floor(f, "Approved")).ToArray() }, s.Manager)).StatusCode);
        var codes = Enumerable.Range(1, 40).Select(i => $"SD{i:00}").ToArray();
        var body = JsonSerializer.SerializeToNode(Lpo(projectId, lpo.GetProperty("clientId").GetInt32(), "TALL-" + Guid.NewGuid().ToString("N")[..8]))!;
        body["itemTypes"] = JsonSerializer.SerializeToNode(codes.Select(code => new { code, width = 2400, height = 3300 }).ToArray());
        var tall = (await Json(await api.PostAsync("/api/progress-lpos", body, s.Manager))).GetProperty("id").GetInt32();
        var claim = await NewClaimAsync(s with { Lpo = tall });

        var lines = floorNames.SelectMany(f => codes.Select(c => Line(f, c, f == "1" ? 1 : 0, f == "1" ? 1 : 0))).ToArray();
        var saved = await MarkAsync(s, claim, lines);

        Assert.True(saved.StatusCode == HttpStatusCode.OK, await saved.Content.ReadAsStringAsync());
        var result = await Json(saved);
        Assert.Equal(1600, result.GetProperty("lines").GetArrayLength());
        Assert.Equal(40, result.GetProperty("figures").GetProperty("installedUnits").GetInt32());
    }

    [Fact]
    public async Task StagesAreClaimedSeparately_AndADifferentCertificateGivesOneInvoiceLinePerStage()
    {
        var s = await SetupAsync();
        var claim = await NewClaimAsync(s);
        // 10 frames aligned on floor 16, only 4 of them with shutters installed.
        var marked = await Json(await MarkAsync(s, claim, [Line("16", "CW06", 10, 4)]));
        Assert.Equal(79.20m, marked.GetProperty("figures").GetProperty("stage1").GetProperty("currentQty").GetDecimal());
        Assert.Equal(31.68m, marked.GetProperty("figures").GetProperty("stage2").GetProperty("currentQty").GetDecimal());
        Assert.Equal(HttpStatusCode.OK, (await api.PostAsync($"/api/progress-claims/{claim}/submit", new { }, s.Manager)).StatusCode);

        // The certificate cannot exceed the claim; Binghatti certifies less installation than was claimed.
        Assert.Equal(HttpStatusCode.BadRequest, (await CertifyAsync(s, claim, 80m, 31.68m)).StatusCode);
        var certified = await Json(await CertifyAsync(s, claim, 79.20m, 23.76m));
        Assert.Equal(79.20m * 18m + 23.76m * 102m, certified.GetProperty("certifiedAmount").GetDecimal());

        var tax = await Json(await api.PostAsync($"/api/progress-claims/{claim}/tax-invoice", new { }, s.Manager));
        var lines = tax.GetProperty("lines");
        Assert.Equal(2, lines.GetArrayLength());
        Assert.Equal(18m, lines[0].GetProperty("rate").GetDecimal());
        Assert.Equal(79.20m, lines[0].GetProperty("quantity").GetDecimal());
        Assert.Equal(102m, lines[1].GetProperty("rate").GetDecimal());
        Assert.Equal(23.76m, lines[1].GetProperty("quantity").GetDecimal());

        // The next claim counts only what was certified as "previous".
        var next = await NewClaimAsync(s);
        var figures = (await Json(await api.GetAsync($"/api/progress-claims/{next}", s.Manager))).GetProperty("figures");
        Assert.Equal(23.76m, figures.GetProperty("stage2").GetProperty("previousQty").GetDecimal());
    }

    [Fact]
    public async Task ASubmittedClaim_IsFrozen_FixesTheRate_AndCanBeReopened()
    {
        var s = await SetupAsync();
        var claim = await NewClaimAsync(s);
        await MarkAsync(s, claim, October());
        Assert.Equal(HttpStatusCode.OK, (await api.PostAsync($"/api/progress-claims/{claim}/submit", new { }, s.Manager)).StatusCode);

        Assert.Equal(HttpStatusCode.Conflict, (await MarkAsync(s, claim, October())).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await api.SendAsync(HttpMethod.Delete, $"/api/progress-claims/{claim}", null, s.Manager)).StatusCode);

        var lpo = await Json(await api.GetAsync($"/api/progress-lpos/{s.Lpo}", s.Manager));
        var changedRate = await api.SendAsync(HttpMethod.Put, $"/api/progress-lpos/{s.Lpo}",
            Lpo(lpo.GetProperty("projectId").GetInt32(), lpo.GetProperty("clientId").GetInt32(), lpo.GetProperty("lpoNumber").GetString()!, 125m, true), s.Manager);
        Assert.Equal(HttpStatusCode.BadRequest, changedRate.StatusCode);

        // One document: the landscape invoice page, the portrait payment application, then the portrait BOQ annex.
        var pdf = await api.GetAsync($"/api/progress-claims/{claim}/pdf", s.Manager);
        Assert.Equal("application/pdf", pdf.Content.Headers.ContentType?.MediaType);
        using (var document = UglyToad.PdfPig.PdfDocument.Open(await pdf.Content.ReadAsByteArrayAsync()))
        {
            Assert.True(document.NumberOfPages >= 3);
            var first = document.GetPage(1);
            Assert.True(first.Width > first.Height);
            var application = document.GetPage(2);
            Assert.True(application.Height > application.Width);
            Assert.Contains("PAYMENTAPPLICATION", application.Text.Replace(" ", ""), StringComparison.OrdinalIgnoreCase);
            Assert.Matches(@"InvoiceNo\.INV-[0-9]{6}", application.Text.Replace(" ", ""));
            Assert.DoesNotContain("PANo", application.Text.Replace(" ", ""), StringComparison.Ordinal);
            Assert.Contains("BOQ", string.Concat(document.GetPages().Skip(2).Select(p => p.Text)), StringComparison.OrdinalIgnoreCase);
            Assert.True(document.GetPage(3).Height > document.GetPage(3).Width);
        }
        Assert.Equal(HttpStatusCode.NotFound, (await api.GetAsync($"/api/progress-claims/{claim}/boq/pdf", s.Manager)).StatusCode);

        var reopened = await Json(await api.PostAsync($"/api/progress-claims/{claim}/reopen", new { }, s.Manager));
        Assert.Equal("Draft", reopened.GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.OK, (await MarkAsync(s, claim, October())).StatusCode);
    }

    [Fact]
    public async Task Supervisors_HaveNoAccess_AndHrOnlyReads()
    {
        var s = await SetupAsync();
        var (_, supervisor) = await TestWorkers.SignInAsync(api, Roles.Supervisor);
        var (_, hr) = await TestWorkers.SignInAsync(api, Roles.HR);

        Assert.Equal(HttpStatusCode.Forbidden, (await api.GetAsync("/api/progress-lpos", supervisor)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.GetAsync("/api/progress-lpos", hr)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.PostAsync("/api/progress-claims", new { lpoId = s.Lpo }, hr)).StatusCode);
    }

    /// <summary>The LPO as the client has it mid-contract: October claimed on paper, and floors 14 and 16 done on paper too.</summary>
    private static System.Text.Json.Nodes.JsonObject MidContract(object lpo, int firstNumber = 2, decimal opening = 887.04m)
    {
        var body = JsonSerializer.SerializeToNode(lpo)!.AsObject();
        body["openingQty1"] = opening;
        body["openingQty2"] = opening;
        body["firstNumber"] = firstNumber;
        // Each floor has 2 CW01 and 3 CW02; one of every other type.
        foreach (var type in body["itemTypes"]!.AsArray())
            type!["perFloor"] = type["code"]!.GetValue<string>() switch { "CW01" => 2, "CW02" => 3, _ => 1 };
        body["floors"] = JsonSerializer.SerializeToNode(new object[]
        {
            // Installed before the app: aligned before it too, though only "installed" is ticked.
            new { floor = "14", alignedBefore = false, installedBefore = true },
            new { floor = "16", alignedBefore = true, installedBefore = false },
        });
        return body;
    }

    [Fact]
    public async Task AnLpoTakenOverMidContract_CarriesOnFromThePaperClaims_AndKnowsWhatEachFloorHasLeft()
    {
        var s = await SetupAsync();
        var lpo = await Json(await api.GetAsync($"/api/progress-lpos/{s.Lpo}", s.Manager));
        var projectId = lpo.GetProperty("projectId").GetInt32();
        var clientId = lpo.GetProperty("clientId").GetInt32();
        var number = lpo.GetProperty("lpoNumber").GetString()!;
        var body = MidContract(Lpo(projectId, clientId, number, isActive: true));

        var saved = await Json(await api.SendAsync(HttpMethod.Put, $"/api/progress-lpos/{s.Lpo}", body, s.Manager));
        Assert.Equal(887.04m, saved.GetProperty("certifiedQty1").GetDecimal());
        Assert.Equal(106444.80m, saved.GetProperty("certifiedAmount").GetDecimal());
        Assert.Equal(2, saved.GetProperty("firstNumber").GetInt32());
        Assert.Equal([2, 3, 1], saved.GetProperty("itemTypes").EnumerateArray().Take(3).Select(t => t.GetProperty("perFloor").GetInt32()).ToArray());
        Assert.Equal(2, saved.GetProperty("floors").GetArrayLength());
        Assert.True(saved.GetProperty("floors").EnumerateArray().Single(x => x.GetProperty("floor").GetString() == "14").GetProperty("alignedBefore").GetBoolean());

        // The November claim is PI-00002, with October as its "previous", as on the client's paper invoice.
        var november = await NewClaimAsync(s);
        var marked = await Json(await MarkAsync(s, november, November(), "2026-11"));
        Assert.Equal("PI-00002", marked.GetProperty("number").GetString());
        var f = marked.GetProperty("figures");
        Assert.Equal(887.04m, f.GetProperty("stage1").GetProperty("previousQty").GetDecimal());
        Assert.Equal(1398.80m, f.GetProperty("stage1").GetProperty("pendingQty").GetDecimal());
        Assert.Equal(106444.80m, f.GetProperty("paidAmount").GetDecimal());
        Assert.Equal(247484.16m, f.GetProperty("total").GetDecimal());

        // What was claimed before, floor by floor: floor 14 whole, floor 16 aligned only; every type, as many as each floor has.
        var earlier = marked.GetProperty("earlier").EnumerateArray()
            .ToDictionary(e => e.GetProperty("floor").GetString() + "/" + e.GetProperty("itemCode").GetString(), e => (e.GetProperty("aligned").GetInt32(), e.GetProperty("installed").GetInt32()));
        Assert.Equal((2, 2), earlier["14/CW01"]);
        Assert.Equal((3, 3), earlier["14/CW02"]);
        Assert.Equal((1, 1), earlier["14/CW18"]);
        Assert.Equal((2, 0), earlier["16/CW01"]);
        Assert.Equal((1, 0), earlier["16/CW18"]);
        Assert.Equal(36, earlier.Count);

        // Claims are numbered now, and once one is submitted the paper quantities are its "previous": both are fixed.
        Assert.Equal(HttpStatusCode.BadRequest, (await api.SendAsync(HttpMethod.Put, $"/api/progress-lpos/{s.Lpo}", MidContract(Lpo(projectId, clientId, number, isActive: true), firstNumber: 5), s.Manager)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.PostAsync($"/api/progress-claims/{november}/submit", new { }, s.Manager)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await api.SendAsync(HttpMethod.Put, $"/api/progress-lpos/{s.Lpo}", MidContract(Lpo(projectId, clientId, number, isActive: true), opening: 900m), s.Manager)).StatusCode);

        // The next claim counts November's lines as earlier too.
        Assert.Equal(HttpStatusCode.OK, (await CertifyAsync(s, november, 1964.16m, 1964.16m)).StatusCode);
        var december = await Json(await api.GetAsync($"/api/progress-claims/{await NewClaimAsync(s)}", s.Manager));
        Assert.Equal("PI-00003", december.GetProperty("number").GetString());
        var next = december.GetProperty("earlier").EnumerateArray().Single(e => e.GetProperty("floor").GetString() == "16" && e.GetProperty("itemCode").GetString() == "CW01");
        Assert.Equal(16, next.GetProperty("installed").GetInt32());
    }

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
    public async Task EachClaimStep_FollowsItsOwnPermission()
    {
        var s = await SetupAsync();
        var claim = await NewClaimAsync(s);
        Assert.Equal(HttpStatusCode.OK, (await MarkAsync(s, claim, October())).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.PostAsync($"/api/progress-claims/{claim}/submit", new { }, s.Manager)).StatusCode);

        // Marking, submitting and reopening are separate permissions, and so is certifying.
        var marker = await RoleUserAsync("claims.view", "claims.edit", "claims.submit", "claims.reopen", "progress.view");
        Assert.Equal(HttpStatusCode.Forbidden, (await api.PostAsync($"/api/progress-claims/{claim}/certify", new { pcRef = "X", certifiedDate = "2026-11-07", certifiedQty1 = 1, certifiedQty2 = 1 }, marker)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.PostAsync($"/api/progress-claims/{claim}/reopen", new { }, marker)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.PostAsync($"/api/progress-claims/{claim}/submit", new { }, marker)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await CertifyAsync(s, claim, 887.04m, 887.04m)).StatusCode);

        // Certifying does not raise the tax invoice; that takes its own permission.
        var certifier = await RoleUserAsync("claims.view", "claims.certify");
        Assert.Equal(HttpStatusCode.Forbidden, (await api.PostAsync($"/api/progress-claims/{claim}/tax-invoice", new { }, certifier)).StatusCode);
        var finance = await RoleUserAsync("claims.view", "claims.invoice", "invoices.view", "invoices.create");
        Assert.Equal(HttpStatusCode.Created, (await api.PostAsync($"/api/progress-claims/{claim}/tax-invoice", new { }, finance)).StatusCode);
    }

    [Fact]
    public async Task MarkingSubmittingReopeningAndDeletingAClaim_AreFourPermissions()
    {
        var s = await SetupAsync();
        var editor = await RoleUserAsync("claims.view", "claims.edit", "progress.view");
        var claim = (await Json(await api.PostAsync("/api/progress-claims", new { lpoId = s.Lpo }, editor))).GetProperty("id").GetInt32();
        Assert.Equal(HttpStatusCode.OK, (await api.SendAsync(HttpMethod.Put, $"/api/progress-claims/{claim}", new { claimDate = "2026-11-06", claimMonth = "2026-10", lines = October() }, editor)).StatusCode);

        // Someone who may mark a claim cannot send it, take it back, or delete it.
        Assert.Equal(HttpStatusCode.Forbidden, (await api.PostAsync($"/api/progress-claims/{claim}/submit", new { }, editor)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.PostAsync($"/api/progress-claims/{claim}/reopen", new { }, editor)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.SendAsync(HttpMethod.Delete, $"/api/progress-claims/{claim}", null, editor)).StatusCode);

        var submitter = await RoleUserAsync("claims.view", "claims.edit", "claims.submit", "progress.view");
        Assert.Equal(HttpStatusCode.OK, (await api.PostAsync($"/api/progress-claims/{claim}/submit", new { }, submitter)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.PostAsync($"/api/progress-claims/{claim}/reopen", new { }, submitter)).StatusCode);
        var reopener = await RoleUserAsync("claims.view", "claims.edit", "claims.reopen", "progress.view");
        Assert.Equal(HttpStatusCode.OK, (await api.PostAsync($"/api/progress-claims/{claim}/reopen", new { }, reopener)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.SendAsync(HttpMethod.Delete, $"/api/progress-claims/{claim}", null, reopener)).StatusCode);
        var deleter = await RoleUserAsync("claims.view", "claims.edit", "claims.delete", "progress.view");
        Assert.Equal(HttpStatusCode.NoContent, (await api.SendAsync(HttpMethod.Delete, $"/api/progress-claims/{claim}", null, deleter)).StatusCode);
    }

    [Fact]
    public async Task AddingChangingAndDeletingAnLpo_AreThreePermissions()
    {
        var s = await SetupAsync();
        var lpo = await Json(await api.GetAsync($"/api/progress-lpos/{s.Lpo}", s.Manager));
        var projectId = lpo.GetProperty("projectId").GetInt32();
        var clientId = lpo.GetProperty("clientId").GetInt32();
        var keys = new[] { "claims.view", "progress.view", "invoices.view" };

        var changer = await RoleUserAsync([.. keys, "claims.lpos"]);
        var adder = await RoleUserAsync([.. keys, "claims.lpos.add"]);
        var deleter = await RoleUserAsync([.. keys, "claims.lpos.delete"]);
        var number = "AII-PO-" + Guid.NewGuid().ToString("N")[..8];

        // Changing needs the change right, adding the add right, deleting the delete right: none gives another.
        Assert.Equal(HttpStatusCode.Forbidden, (await api.PostAsync("/api/progress-lpos", Lpo(projectId, clientId, number), changer)).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await api.PostAsync("/api/progress-lpos", Lpo(projectId, clientId, number), adder)).StatusCode);
        var added = (await Json(await api.GetAsync("/api/progress-lpos", s.Manager))).EnumerateArray().Single(l => l.GetProperty("lpoNumber").GetString() == number).GetProperty("id").GetInt32();
        Assert.Equal(HttpStatusCode.Forbidden, (await api.SendAsync(HttpMethod.Put, $"/api/progress-lpos/{added}", Lpo(projectId, clientId, number, isActive: true), adder)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.SendAsync(HttpMethod.Put, $"/api/progress-lpos/{added}", Lpo(projectId, clientId, number, isActive: true), changer)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.SendAsync(HttpMethod.Delete, $"/api/progress-lpos/{added}", null, changer)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await api.SendAsync(HttpMethod.Delete, $"/api/progress-lpos/{added}", null, deleter)).StatusCode);
    }

    [Fact]
    public async Task RemovingASignIn_NeedsItsOwnPermission_ButAddingOneDoesNot()
    {
        var adder = await RoleUserAsync("staffAttendance.view", "staffAttendance.edit");
        var remover = await RoleUserAsync("staffAttendance.view", "staffAttendance.remove");
        var voidBody = new { reason = "Entered by mistake" };
        Assert.Equal(HttpStatusCode.Forbidden, (await api.PostAsync("/api/staff/punches/999999/void", voidBody, adder)).StatusCode);
        // Allowed in: it reaches the punch, which does not exist.
        Assert.NotEqual(HttpStatusCode.Forbidden, (await api.PostAsync("/api/staff/punches/999999/void", voidBody, remover)).StatusCode);
    }

    [Fact]
    public async Task AFloorClaimedBeforeTheApp_CanHaveItsOwnShutterTotal()
    {
        var s = await SetupAsync();
        var lpo = await Json(await api.GetAsync($"/api/progress-lpos/{s.Lpo}", s.Manager));
        var body = JsonSerializer.SerializeToNode(Lpo(lpo.GetProperty("projectId").GetInt32(), lpo.GetProperty("clientId").GetInt32(), lpo.GetProperty("lpoNumber").GetString()!, isActive: true))!.AsObject();
        // The usual floor has 18 shutters; floor 14 had 25 and floor 16 the usual number.
        body["floors"] = JsonSerializer.SerializeToNode(new object[]
        {
            new { floor = "14", alignedBefore = true, installedBefore = true, shutters = 25 },
            new { floor = "16", alignedBefore = true, installedBefore = true },
        });
        Assert.Equal(HttpStatusCode.OK, (await api.SendAsync(HttpMethod.Put, $"/api/progress-lpos/{s.Lpo}", body, s.Manager)).StatusCode);
        var claim = await Json(await api.PostAsync("/api/progress-claims", new { lpoId = s.Lpo }, s.Manager));
        var earlier = claim.GetProperty("earlier").EnumerateArray().ToList();
        int Installed(string floor) => earlier.Where(e => e.GetProperty("floor").GetString() == floor).Sum(e => e.GetProperty("installed").GetInt32());
        Assert.Equal(25, Installed("14"));
        Assert.Equal(18, Installed("16"));

        body["floors"]![0]!["shutters"] = 0;
        Assert.Equal(HttpStatusCode.BadRequest, (await api.SendAsync(HttpMethod.Put, $"/api/progress-lpos/{s.Lpo}", body, s.Manager)).StatusCode);
    }

    [Fact]
    public async Task AClaimPastTheLpoQuantity_CanBeSent_ButIsCertifiedOnlyUpToIt()
    {
        var s = await SetupAsync();
        var lpo = await Json(await api.GetAsync($"/api/progress-lpos/{s.Lpo}", s.Manager));
        var projectId = lpo.GetProperty("projectId").GetInt32();
        var clientId = lpo.GetProperty("clientId").GetInt32();
        var number = lpo.GetProperty("lpoNumber").GetString()!;
        Assert.Equal(HttpStatusCode.OK, (await api.SendAsync(HttpMethod.Put, $"/api/progress-lpos/{s.Lpo}", Lpo(projectId, clientId, number, isActive: true, lpoQty: 1000m), s.Manager)).StatusCode);

        var october = await NewClaimAsync(s);
        await MarkAsync(s, october, October());
        await api.PostAsync($"/api/progress-claims/{october}/submit", new { }, s.Manager);
        Assert.Equal(HttpStatusCode.OK, (await CertifyAsync(s, october, 887.04m, 887.04m)).StatusCode);

        // November claims 1,964.16 m², far past the 112.96 m² the LPO has left: it can still be sent to the client.
        var november = await NewClaimAsync(s);
        var marked = await Json(await MarkAsync(s, november, November(), "2026-11"));
        Assert.True(marked.GetProperty("figures").GetProperty("stage1").GetProperty("pendingQty").GetDecimal() < 0);
        Assert.Equal(HttpStatusCode.OK, (await api.PostAsync($"/api/progress-claims/{november}/submit", new { }, s.Manager)).StatusCode);

        // But the certificate can't go past the LPO quantity.
        var refused = await CertifyAsync(s, november, 1000m, 0m);
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.Contains("112.96", await refused.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.OK, (await CertifyAsync(s, november, 112.96m, 112.96m)).StatusCode);

        // Nor can the LPO shrink below what is certified on it.
        Assert.Equal(HttpStatusCode.BadRequest, (await api.SendAsync(HttpMethod.Put, $"/api/progress-lpos/{s.Lpo}", Lpo(projectId, clientId, number, isActive: true, lpoQty: 900m), s.Manager)).StatusCode);
    }

    [Fact]
    public async Task ShuttersPerFloor_AndFloors_AreChecked()
    {
        var s = await SetupAsync();
        var lpo = await Json(await api.GetAsync($"/api/progress-lpos/{s.Lpo}", s.Manager));
        System.Text.Json.Nodes.JsonObject Body() => MidContract(Lpo(lpo.GetProperty("projectId").GetInt32(), lpo.GetProperty("clientId").GetInt32(), lpo.GetProperty("lpoNumber").GetString()!, isActive: true));
        Task<HttpResponseMessage> Put(System.Text.Json.Nodes.JsonObject b) => api.SendAsync(HttpMethod.Put, $"/api/progress-lpos/{s.Lpo}", b, s.Manager);

        // A type left without a count has one per floor.
        Assert.Equal(1, lpo.GetProperty("itemTypes")[0].GetProperty("perFloor").GetInt32());

        var none = Body();
        none["itemTypes"]![0]!["perFloor"] = 0;
        Assert.Equal(HttpStatusCode.BadRequest, (await Put(none)).StatusCode);

        var tooMany = Body();
        tooMany["itemTypes"]![0]!["perFloor"] = 1000;
        Assert.Equal(HttpStatusCode.BadRequest, (await Put(tooMany)).StatusCode);

        var twice = Body();
        twice["floors"]![1]!["floor"] = "14";
        Assert.Equal(HttpStatusCode.BadRequest, (await Put(twice)).StatusCode);

        var tooMuch = Body();
        tooMuch["openingQty1"] = 5000m;
        Assert.Equal(HttpStatusCode.BadRequest, (await Put(tooMuch)).StatusCode);
    }

    [Fact]
    public async Task AFloor_IsClaimedOnlyUpTo_TheFramesAndShutters_SiteProgressCounts()
    {
        var s = await SetupAsync();
        var projectId = (await Json(await api.GetAsync($"/api/progress-lpos/{s.Lpo}", s.Manager))).GetProperty("projectId").GetInt32();
        Task<HttpResponseMessage> Report(string date, int frames, int shutters) => api.SendAsync(HttpMethod.Put, $"/api/site-progress/{projectId}/{date}",
            new { floors = new[] { Floor("14", "Approved", frames, shutters), Floor("16", "Approved") } }, s.Manager);
        Assert.Equal(HttpStatusCode.OK, (await Report("2026-11-10", 3, 2)).StatusCode);

        // The floor list carries the site counts, so the screen can fill up to them.
        var floors = await Json(await api.GetAsync($"/api/progress-lpos/{s.Lpo}/floors", s.Manager));
        var fourteen = floors.GetProperty("approved").EnumerateArray().Single(f => f.GetProperty("floor").GetString() == "14");
        Assert.Equal(3, fourteen.GetProperty("frames").GetInt32());
        Assert.Equal(2, fourteen.GetProperty("shutters").GetInt32());

        var claim = await NewClaimAsync(s);
        object[] Marks(int aligned, int installed) => Codes.Take(Math.Max(aligned, installed))
            .Select((code, i) => Line("14", code, i < aligned ? 1 : 0, i < installed ? 1 : 0)).ToArray();

        // Four frames aligned where the site counts three, or three shutters installed where it counts two: refused.
        var over = await MarkAsync(s, claim, Marks(4, 2));
        Assert.Equal(HttpStatusCode.BadRequest, over.StatusCode);
        Assert.Contains("3 frames", (await over.Content.ReadAsStringAsync()));
        Assert.Equal(HttpStatusCode.BadRequest, (await MarkAsync(s, claim, Marks(3, 3))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await MarkAsync(s, claim, Marks(3, 2))).StatusCode);

        // Site Progress corrected down after the marks were saved: the claim cannot be sent until they match again.
        Assert.Equal(HttpStatusCode.OK, (await Report("2026-11-11", 2, 2)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await api.PostAsync($"/api/progress-claims/{claim}/submit", new { }, s.Manager)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Report("2026-11-12", 3, 2)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.PostAsync($"/api/progress-claims/{claim}/submit", new { }, s.Manager)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await CertifyAsync(s, claim, 23.76m, 15.84m)).StatusCode);

        // The next month the site counts one more of each: the next claim can take exactly that one.
        Assert.Equal(HttpStatusCode.OK, (await Report("2026-12-01", 4, 3)).StatusCode);
        var next = await NewClaimAsync(s);
        Assert.Equal(HttpStatusCode.BadRequest, (await MarkAsync(s, next, [Line("14", "CW04", 1, 1), Line("14", "CW05", 1, 0)], "2026-11")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await MarkAsync(s, next, [Line("14", "CW04", 1, 1)], "2026-11")).StatusCode);
    }

    [Fact]
    public async Task AnLpoWithNoClaims_CanBeDeleted_AndOneWithClaimsCannot()
    {
        var s = await SetupAsync();
        var claim = await NewClaimAsync(s);

        // A claim, even a draft, keeps its LPO: the claims and tax invoices are records.
        var refused = await api.SendAsync(HttpMethod.Delete, $"/api/progress-lpos/{s.Lpo}", token: s.Manager);
        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.GetAsync($"/api/progress-lpos/{s.Lpo}", s.Manager)).StatusCode);

        // Once the draft claim is gone the LPO can go too, with its shutter types.
        Assert.Equal(HttpStatusCode.NoContent, (await api.SendAsync(HttpMethod.Delete, $"/api/progress-claims/{claim}", token: s.Manager)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await api.SendAsync(HttpMethod.Delete, $"/api/progress-lpos/{s.Lpo}", token: s.Manager)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await api.GetAsync($"/api/progress-lpos/{s.Lpo}", s.Manager)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await api.SendAsync(HttpMethod.Delete, $"/api/progress-lpos/{s.Lpo}", token: s.Manager)).StatusCode);
    }

    [Fact]
    public async Task DeletingAnLpo_NeedsTheLpoPermission()
    {
        var s = await SetupAsync();
        var viewer = await RoleUserAsync("claims.view", "claims.edit");
        Assert.Equal(HttpStatusCode.Forbidden, (await api.SendAsync(HttpMethod.Delete, $"/api/progress-lpos/{s.Lpo}", token: viewer)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.GetAsync($"/api/progress-lpos/{s.Lpo}", s.Manager)).StatusCode);
    }

    private static async Task<JsonElement> Json(HttpResponseMessage response) => await TestWorkers.ReadJsonAsync(response);
}
