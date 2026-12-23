using System.Data;
using System.Globalization;
using System.Text.Json;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services;

/// <summary>
/// LPOs and their monthly progress claims: mark the shutters aligned and installed on WIR-approved floors (or, on a running-metre
/// LPO, type the metres of each part floor by floor), submit (freezes the
/// progress invoice), record the client's certificate, then raise the tax invoice for the certified amount.
/// Only one claim of an LPO is open (draft or submitted) at a time, so "previous" is always the certified claims before it.
/// </summary>
public sealed class ProgressClaimService(AppDbContext db, IAuditLogger audit, TimeProvider time, IHttpContextAccessor httpContext, InvoiceService invoices)
{
    /// <summary>The claim screen sends every floor x shutter type, blanks included: this allows 100 floors of 200 types.</summary>
    public const int MaxLines = 20_000;
    public const int MaxItemTypes = 200;
    public const int MaxUnits = 10_000;
    public const int MaxSize = 20_000;
    public const decimal MaxQty = 9_999_999.99m;
    public const int MaxFloors = 300;
    public const int MaxPerFloor = 999;
    public const int MaxFirstNumber = 99_999;
    private static readonly TimeZoneInfo CompanyTimeZone = TimeZoneInfo.FindSystemTimeZoneById("Asia/Dubai");
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private static readonly string[] ApprovedWir = [WirStatuses.Approved, WirStatuses.ApprovedWithComments];

    // ----- LPOs ---------------------------------------------------------------------------------------------

    public async Task<IReadOnlyList<ProgressLpoResponse>> ListLposAsync(bool includeInactive, CancellationToken ct)
    {
        var lpos = await LposQuery().Where(l => includeInactive || l.IsActive).OrderBy(l => l.LpoNumber).ToListAsync(ct);
        return lpos.Select(ToResponse).ToList();
    }

    public async Task<DocumentResult> GetLpoAsync(int id, CancellationToken ct)
    {
        var lpo = await LposQuery().SingleOrDefaultAsync(l => l.Id == id, ct);
        return lpo is null ? new(404) : new(200, ToResponse(lpo));
    }

    public async Task<DocumentResult> CreateLpoAsync(ProgressLpoRequest request, CancellationToken ct)
    {
        var lpo = new ProgressLpo { CreatedBy = Actor, CreatedUtc = Now, UpdatedUtc = Now, IsActive = true };
        var errors = await ApplyLpoAsync(lpo, request, creating: true, locked: false, hasClaims: false, ct);
        if (errors.Count > 0) return new(400, Errors: errors);
        db.ProgressLpos.Add(lpo);
        audit.Write("ProgressLpoCreated", entityType: nameof(ProgressLpo), entityId: "new", details: new { lpo.LpoNumber, lpo.LpoQty, lpo.Rate });
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { return DuplicateLpo(); }
        return await GetLpoCreatedAsync(lpo.Id, ct);
    }

    public async Task<DocumentResult> UpdateLpoAsync(int id, ProgressLpoRequest request, CancellationToken ct)
    {
        var lpo = await db.ProgressLpos.Include(l => l.ItemTypes).SingleOrDefaultAsync(l => l.Id == id, ct);
        if (lpo is null) return new(404);
        var locked = await db.ProgressClaims.AnyAsync(c => c.LpoId == id && c.Status != ProgressClaimStatuses.Draft, ct);
        var hasClaims = await db.ProgressClaims.AnyAsync(c => c.LpoId == id, ct);
        var errors = await ApplyLpoAsync(lpo, request, creating: false, locked, hasClaims, ct);
        if (errors.Count > 0) return new(400, Errors: errors);
        lpo.UpdatedUtc = Now;
        audit.Write("ProgressLpoUpdated", entityType: nameof(ProgressLpo), entityId: Id(id), details: new { lpo.LpoNumber, lpo.LpoQty, lpo.Rate, lpo.IsActive });
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { return DuplicateLpo(); }
        return await GetLpoAsync(id, ct);
    }

    /// <summary>
    /// Removes an LPO and its shutter types. An LPO that has any claim, draft or not, is kept: its claims and tax invoices are
    /// records, so it is closed instead (Edit LPO).
    /// </summary>
    public async Task<DocumentResult> DeleteLpoAsync(int id, CancellationToken ct)
    {
        var lpo = await db.ProgressLpos.SingleOrDefaultAsync(l => l.Id == id, ct);
        if (lpo is null) return new(404);
        if (await db.ProgressClaims.AnyAsync(c => c.LpoId == id, ct))
            return new(409, Message: "This LPO has claims, so it cannot be deleted. Delete its draft claims first, or close the LPO in Edit LPO if the work is finished.");
        db.ProgressLpos.Remove(lpo);
        audit.Write("ProgressLpoDeleted", entityType: nameof(ProgressLpo), entityId: Id(id), details: new { lpo.LpoNumber, lpo.LpoQty, lpo.Rate });
        await db.SaveChangesAsync(ct);
        return new(204);
    }

    private async Task<DocumentResult> GetLpoCreatedAsync(int id, CancellationToken ct)
    {
        var result = await GetLpoAsync(id, ct);
        return result with { StatusCode = 201 };
    }

    /// <summary>
    /// Validates the request and copies it onto <paramref name="lpo"/>. Once a claim is submitted the rate and stage split
    /// price that claim, so they can no longer change (<paramref name="locked"/>); nor can the opening quantities, which are its
    /// "previous". The first claim number is fixed once any claim exists (<paramref name="hasClaims"/>).
    /// </summary>
    private async Task<Dictionary<string, string[]>> ApplyLpoAsync(ProgressLpo lpo, ProgressLpoRequest r, bool creating, bool locked, bool hasClaims, CancellationToken ct)
    {
        var errors = new Dictionary<string, string[]>();
        var projectId = r.ProjectId ?? 0;
        var balustradeProject = await db.SiteProjects.Where(p => p.Id == projectId).Select(p => (bool?)p.IsBalustrade).SingleOrDefaultAsync(ct);
        if (balustradeProject is null)
            errors["projectId"] = ["Choose the Site Progress project."];
        if (r.ClientId is not { } clientId || !await db.InvoiceClients.AnyAsync(c => c.Id == clientId, ct))
            errors["clientId"] = ["Choose the client."];
        // The project's type decides the measure: a balustrade project in running metres, any other in square metres.
        var projectUnit = balustradeProject == true ? ProgressUnits.LinearMetre : ProgressUnits.SquareMetre;
        var unit = string.IsNullOrWhiteSpace(r.Unit) ? projectUnit : r.Unit.Trim().ToUpperInvariant();
        if (!ProgressUnits.All.Contains(unit)) errors["unit"] = ["Choose square metres or running metres."];
        else if (hasClaims && unit != lpo.Unit) errors["unit"] = ["Claims are already measured on this LPO, so its unit can no longer change."];
        // An LPO saved before projects had a type keeps what it has until its project or unit is changed.
        else if (balustradeProject is not null && unit != projectUnit && (creating || lpo.ProjectId != projectId || lpo.Unit != unit))
            errors["unit"] = [balustradeProject == true ? "A balustrade project's LPO is measured in running metres." : "Only a balustrade project's LPO is measured in running metres."];
        var metres = unit == ProgressUnits.LinearMetre;
        var unitName = UnitName(unit);
        var number = Text(r.LpoNumber, 80, "lpoNumber", "Enter the LPO number.", errors);
        var section = Text(r.SectionTitle, 80, "sectionTitle", "Enter the section title, for example SLIDING DOOR SHUTTER.", errors);
        var scope = Text(r.Scope, 120, "scope", "Enter the scope, for example Installation of Sliding Door Shutter.", errors);
        var stage1 = Text(r.Stage1Label, 120, "stage1Label", metres ? "Enter the first part, for example Bracket with glass and top rail." : "Enter the first stage, for example Alignment of outer frames.", errors);
        var stage2 = Text(r.Stage2Label, 120, "stage2Label", metres ? "Enter the second part, for example Installation of F bracket." : "Enter the second stage, for example Installation of shutters with glass.", errors);
        var stage3 = metres ? (r.Stage3Label ?? "").Trim() : "";
        var stage4 = metres ? (r.Stage4Label ?? "").Trim() : "";
        if (stage3.Length > 120) errors["stage3Label"] = ["Must be 120 characters or fewer."];
        if (stage4.Length > 120) errors["stage4Label"] = ["Must be 120 characters or fewer."];
        else if (stage4.Length > 0 && stage3.Length == 0) errors["stage3Label"] = ["Name the third part before the fourth."];
        var places = metres ? 3 : 2;
        var reviewer = (r.Reviewer ?? "").Trim();
        if (reviewer.Length > 120) errors["reviewer"] = ["Reviewer must be 120 characters or fewer."];
        if (r.LpoQty is not { } qty || qty <= 0 || qty > MaxQty || decimal.Round(qty, 2) != qty)
            errors["lpoQty"] = [$"Enter the LPO quantity in {unitName}, with at most 2 decimal places."];
        // A running-metre LPO prices each part; its rate per metre is the parts added up. An m² LPO has one rate and a split.
        decimal rate1 = 0, rate2 = 0, rate3 = 0, rate4 = 0, rate, percent;
        if (metres)
        {
            rate1 = PartRate(r.PartRate1, "partRate1", errors);
            rate2 = PartRate(r.PartRate2, "partRate2", errors);
            if (stage3.Length > 0) rate3 = PartRate(r.PartRate3, "partRate3", errors);
            else if (r.PartRate3 is > 0) errors["stage3Label"] = ["Name the third part, or clear its rate."];
            if (stage4.Length > 0) rate4 = PartRate(r.PartRate4, "partRate4", errors);
            else if (r.PartRate4 is > 0) errors["stage4Label"] = ["Name the fourth part, or clear its rate."];
            rate = rate1 + rate2 + rate3 + rate4;
            percent = rate > 0 ? Math.Clamp(Math.Round(rate1 * 100 / rate, 2), 0.01m, 99.99m) : 0;
        }
        else
        {
            rate = r.Rate ?? 0;
            percent = r.Stage1Percent ?? 0;
            if (rate <= 0 || rate > MaxQty || decimal.Round(rate, 2) != rate)
                errors["rate"] = ["Enter the rate per m², with at most 2 decimal places."];
            if (percent <= 0 || percent >= 100 || decimal.Round(percent, 2) != percent)
                errors["stage1Percent"] = ["Enter the first stage's share as a percent between 0 and 100."];
            if (r.DefaultWidth is not { } w || w <= 0 || w > MaxSize) errors["defaultWidth"] = [$"Enter a width in mm, up to {MaxSize}."];
            if (r.DefaultHeight is not { } h || h <= 0 || h > MaxSize) errors["defaultHeight"] = [$"Enter a height in mm, up to {MaxSize}."];
        }
        if (!creating && r.IsActive is null) errors["isActive"] = ["Say whether the LPO is active."];
        if (locked && errors.Count == 0 && (rate != lpo.Rate || percent != lpo.Stage1Percent
                || rate1 != lpo.PartRate1 || rate2 != lpo.PartRate2 || rate3 != lpo.PartRate3 || rate4 != lpo.PartRate4))
            errors[metres ? "partRate1" : "rate"] = ["The rate and stage split price the claims already submitted, so they can no longer change."];
        var opening1 = r.OpeningQty1 ?? 0;
        var opening2 = r.OpeningQty2 ?? 0;
        var firstNumber = r.FirstNumber ?? 1;
        CheckOpening(opening1, r.LpoQty, "openingQty1", unitName, places, errors);
        CheckOpening(opening2, r.LpoQty, "openingQty2", unitName, places, errors);
        if (firstNumber < 1 || firstNumber > MaxFirstNumber) errors["firstNumber"] = [$"Enter a number from 1 to {MaxFirstNumber}."];
        if (locked && (opening1 != lpo.OpeningQty1 || opening2 != lpo.OpeningQty2))
            errors["openingQty1"] = ["The quantities certified before the app are the \"previous\" of the claims already submitted, so they can no longer change."];
        if (hasClaims && firstNumber != lpo.FirstSequence)
            errors["firstNumber"] = ["Claims are already numbered on this LPO, so the first number can no longer change."];
        if (!creating && r.LpoQty is { } newQty && !errors.ContainsKey("lpoQty"))
        {
            // The LPO can't shrink below what the client has already certified on it.
            var certified = await db.ProgressClaims.Where(c => c.LpoId == lpo.Id && c.Status == ProgressClaimStatuses.Certified)
                .Select(c => new { c.CertifiedQty1, c.CertifiedQty2 }).ToListAsync(ct);
            var most = Math.Max(opening1 + certified.Sum(c => c.CertifiedQty1 ?? 0), opening2 + certified.Sum(c => c.CertifiedQty2 ?? 0));
            if (newQty < most) errors["lpoQty"] = [$"{M2(most)} {unitName} is already certified on this LPO, so its quantity can't be less."];
            if (hasClaims && metres && (stage3.Length != lpo.Stage3Label.Length || stage4.Length != lpo.Stage4Label.Length))
                errors["stage3Label"] = ["Claims are already made on these parts, so parts can no longer be added or removed."];
        }

        var types = new List<ProgressItemType>();
        var requested = metres ? [] : r.ItemTypes ?? [];
        if (requested.Count > MaxItemTypes) errors["itemTypes"] = [$"An LPO can have at most {MaxItemTypes} shutter types."];
        else
        {
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            for (var i = 0; i < requested.Count; i++)
            {
                var t = requested[i];
                var code = (t?.Code ?? "").Trim().ToUpperInvariant();
                if (code.Length == 0 || code.Length > 20) errors[$"itemTypes[{i}].code"] = ["Enter a code of up to 20 characters."];
                else if (!seen.Add(code)) errors[$"itemTypes[{i}].code"] = [$"{code} is listed twice."];
                if (t?.Width is not { } tw || tw <= 0 || tw > MaxSize) errors[$"itemTypes[{i}].width"] = [$"Enter a width in mm, up to {MaxSize}."];
                if (t?.Height is not { } th || th <= 0 || th > MaxSize) errors[$"itemTypes[{i}].height"] = [$"Enter a height in mm, up to {MaxSize}."];
                var perFloor = t?.PerFloor ?? 1;
                if (perFloor < 1 || perFloor > MaxPerFloor) errors[$"itemTypes[{i}].perFloor"] = [$"Enter how many each floor has, from 1 to {MaxPerFloor}."];
                types.Add(new ProgressItemType { SortOrder = i, Code = code, Width = t?.Width ?? 0, Height = t?.Height ?? 0, PerFloor = perFloor });
            }
        }
        var floorSetup = CheckFloors(r.Floors, errors);
        if (errors.Count > 0) return errors;

        lpo.ProjectId = r.ProjectId!.Value;
        lpo.ClientId = r.ClientId!.Value;
        lpo.LpoNumber = number;
        lpo.LpoDate = r.LpoDate;
        lpo.SectionTitle = section;
        lpo.Scope = scope;
        lpo.Unit = unit;
        lpo.LpoQty = r.LpoQty!.Value;
        lpo.Rate = rate;
        lpo.PartRate1 = rate1;
        lpo.PartRate2 = rate2;
        lpo.PartRate3 = rate3;
        lpo.PartRate4 = rate4;
        lpo.Stage3Label = stage3;
        lpo.Stage4Label = stage4;
        lpo.Stage1Label = stage1;
        lpo.Stage1Percent = percent;
        lpo.Stage2Label = stage2;
        // Sizes mean nothing on running metres; the usual shutter size stands so the row stays valid.
        lpo.DefaultWidth = metres ? 2400 : r.DefaultWidth!.Value;
        lpo.DefaultHeight = metres ? 3300 : r.DefaultHeight!.Value;
        lpo.Reviewer = reviewer;
        if (!creating) lpo.IsActive = r.IsActive!.Value;
        lpo.OpeningQty1 = opening1;
        lpo.OpeningQty2 = opening2;
        lpo.FirstSequence = firstNumber;
        lpo.FloorsJson = JsonSerializer.Serialize(floorSetup, JsonOptions);

        // Item types are matched by code so their rows are kept, and the claims already marked keep their own copied sizes.
        var byCode = lpo.ItemTypes.ToDictionary(t => t.Code, StringComparer.OrdinalIgnoreCase);
        foreach (var t in types)
        {
            if (byCode.Remove(t.Code, out var existing)) { existing.SortOrder = t.SortOrder; existing.Width = t.Width; existing.Height = t.Height; existing.PerFloor = t.PerFloor; }
            else lpo.ItemTypes.Add(t);
        }
        foreach (var gone in byCode.Values) { lpo.ItemTypes.Remove(gone); db.ProgressItemTypes.Remove(gone); }
        return errors;
    }

    private static decimal PartRate(decimal? value, string key, Dictionary<string, string[]> errors)
    {
        if (value is { } rate && rate > 0 && rate <= MaxQty && decimal.Round(rate, 2) == rate) return rate;
        errors[key] = ["Enter this part's rate per running metre, with at most 2 decimal places."];
        return 0;
    }

    private static void CheckOpening(decimal qty, decimal? lpoQty, string key, string unit, int places, Dictionary<string, string[]> errors)
    {
        if (qty < 0 || decimal.Round(qty, places) != qty) errors[key] = [$"Enter the {unit} certified before, with at most {places} decimal places."];
        else if (lpoQty is { } total && qty > total) errors[key] = ["This is more than the LPO quantity."];
    }

    private static List<ProgressFloorSetupDto> CheckFloors(List<ProgressFloorSetupDto?>? requested, Dictionary<string, string[]> errors)
    {
        var result = new List<ProgressFloorSetupDto>();
        requested ??= [];
        if (requested.Count > MaxFloors) { errors["floors"] = [$"An LPO can list at most {MaxFloors} floors."]; return result; }
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i < requested.Count; i++)
        {
            var f = requested[i];
            var floor = (f?.Floor ?? "").Trim();
            if (floor.Length == 0 || floor.Length > 60) { errors[$"floors[{i}].floor"] = ["Enter the floor name."]; continue; }
            if (!seen.Add(floor)) { errors[$"floors[{i}].floor"] = [$"{floor} is listed twice."]; continue; }
            if (!f!.AlignedBefore && !f.InstalledBefore) continue;
            // A shutter is aligned before it is installed, so a floor installed before the app was aligned before it too.
            if (f.Shutters is { } n && (n < 1 || n > MaxPerFloor * 40)) { errors[$"floors[{i}].shutters"] = [$"Enter how many shutters {floor} has, from 1 to {MaxPerFloor * 40}."]; continue; }
            result.Add(new(floor, true, f.InstalledBefore, f.Shutters));
        }
        return result;
    }

    /// <summary>
    /// Floors where this claim would take the shutters claimed past what Site Progress counts there: aligned past its frames,
    /// or installed past its shutters. A floor is only checked for a stage this claim marks on it, so a floor claimed in full
    /// before the app is not held against a lower site count.
    /// </summary>
    private static List<(string Floor, string Text)> OverSite(ProgressClaim claim, IEnumerable<ProgressClaimLine> lines, IEnumerable<ProgressClaim> others,
        ProgressFloorsResponse floors)
    {
        var earlier = Earlier(claim.Lpo, claim.Lpo.ItemTypes.ToList(), others, claim);
        var result = new List<(string, string)>();
        foreach (var group in lines.GroupBy(l => l.Floor, StringComparer.OrdinalIgnoreCase))
        {
            var site = floors.Approved.FirstOrDefault(f => string.Equals(f.Floor, group.Key, StringComparison.OrdinalIgnoreCase));
            if (site is null) continue;
            var before = earlier.Where(e => FloorKey(e.Floor) == FloorKey(group.Key)).ToList();
            var aligned = group.Sum(l => l.AlignedQty);
            var installed = group.Sum(l => l.InstalledQty);
            var alignedTotal = before.Sum(e => e.Aligned) + aligned;
            var installedTotal = before.Sum(e => e.Installed) + installed;
            if (aligned > 0 && alignedTotal > site.Frames)
                result.Add((site.Floor, $"{FloorName(site.Floor)}: Site Progress counts {site.Frames} frames, but {alignedTotal} would be aligned. Lower the marks or update Site Progress first."));
            if (installed > 0 && installedTotal > site.Shutters)
                result.Add((site.Floor, $"{FloorName(site.Floor)}: Site Progress counts {site.Shutters} shutters, but {installedTotal} would be installed. Lower the marks or update Site Progress first."));
        }
        return result;
    }

    /// <summary>
    /// A floor's name for matching: "Floor P1" and "P1" are the same floor (claims keep the name they were made under, and Site
    /// Progress has spelled some floors both ways), so a floor claimed under one spelling is not offered again under the other.
    /// </summary>
    private static string FloorKey(string floor)
    {
        var name = floor.Trim();
        if (name.StartsWith("Floor ", StringComparison.OrdinalIgnoreCase)) name = name[6..].Trim();
        return name.ToUpperInvariant();
    }

    /// <summary>"Floor 27" as Site Progress names it, or "Floor 14" for a floor named just "14".</summary>
    private static string FloorName(string floor) =>
        System.Text.RegularExpressions.Regex.IsMatch(floor.Trim(), @"^\d+[A-Za-z]?$") ? $"Floor {floor.Trim()}" : floor;

    private static List<ProgressFloorSetupDto> FloorSetup(ProgressLpo lpo) =>
        JsonSerializer.Deserialize<List<ProgressFloorSetupDto>>(lpo.FloorsJson, JsonOptions) ?? [];

    /// <summary>
    /// Shutters of each type on each floor claimed before <paramref name="claim"/>: on the earlier claims, plus whole floors
    /// marked as claimed before the app (every shutter type, as many as each floor has).
    /// </summary>
    private static List<ProgressEarlierCount> Earlier(ProgressLpo lpo, IReadOnlyList<ProgressItemType> types, IEnumerable<ProgressClaim> others, ProgressClaim claim)
    {
        if (lpo.Unit == ProgressUnits.LinearMetre)
            return others.Where(c => c.Sequence < claim.Sequence).SelectMany(c => c.Lines)
                .GroupBy(l => l.Floor, StringComparer.OrdinalIgnoreCase)
                .Select(g => new ProgressEarlierCount(g.Key, "", 0, 0, g.Sum(l => l.Metres))).ToList();
        var totals = new Dictionary<(string Floor, string Code), (int Aligned, int Installed)>();
        void Add(string floor, string code, int aligned, int installed)
        {
            var key = (FloorKey(floor), code.ToUpperInvariant());
            var (a, n) = totals.GetValueOrDefault(key);
            totals[key] = (a + aligned, n + installed);
        }
        var names = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var f in FloorSetup(lpo).Where(f => f.AlignedBefore || f.InstalledBefore))
        {
            names.TryAdd(FloorKey(f.Floor!), f.Floor!);
            if (f.Shutters is { } total && types.Count > 0)
            {
                // A floor with its own shutter total: spread it over the types, as no per-type split is kept for it.
                for (var i = 0; i < types.Count; i++)
                {
                    var share = total / types.Count + (i < total % types.Count ? 1 : 0);
                    if (share > 0) Add(f.Floor!, types[i].Code, share, f.InstalledBefore ? share : 0);
                }
            }
            else foreach (var t in types) Add(f.Floor!, t.Code, t.PerFloor, f.InstalledBefore ? t.PerFloor : 0);
        }
        foreach (var line in others.Where(c => c.Sequence < claim.Sequence).SelectMany(c => c.Lines))
        {
            names[FloorKey(line.Floor)] = line.Floor;
            Add(line.Floor, line.ItemCode, line.AlignedQty, line.InstalledQty);
        }
        return totals.Where(t => t.Value.Aligned > 0 || t.Value.Installed > 0)
            .Select(t => new ProgressEarlierCount(names[t.Key.Floor], t.Key.Code, t.Value.Aligned, t.Value.Installed)).ToList();
    }

    /// <summary>
    /// The floors a claim can be marked on: those whose WIR is approved, with or without comments, in the project's latest
    /// Site Progress report. The other floors are listed so the screen can say why they are missing.
    /// </summary>
    public async Task<DocumentResult> FloorsAsync(int lpoId, CancellationToken ct)
    {
        var lpo = await db.ProgressLpos.Where(l => l.Id == lpoId).Select(l => new { l.ProjectId, l.Unit, l.FloorsJson }).SingleOrDefaultAsync(ct);
        if (lpo is null) return new(404);
        if (lpo.Unit != ProgressUnits.LinearMetre) return new(200, await FloorsForProjectAsync(lpo.ProjectId, ct));
        var (date, balustrade) = await BalustradeFloorsAsync(lpoId, lpo.ProjectId, lpo.FloorsJson, ct);
        return new(200, new ProgressFloorsResponse(date, [], [], balustrade));
    }

    /// <summary>
    /// The floors of a running-metre LPO's project that have apartments in the latest Site Progress report, each with its
    /// apartments and metres. A floor need not be complete to be claimed: each apartment can be claimed for the share of its
    /// glass that is installed (metres x installed / total), less what earlier claims (not the draft being edited) already
    /// billed. A floor claimed on paper before the app counts as fully claimed.
    /// </summary>
    private async Task<(string? Date, List<ProgressBalustradeFloor> Floors)> BalustradeFloorsAsync(int lpoId, int projectId, string floorsJson, CancellationToken ct)
    {
        var report = await db.SiteProgressReports.AsNoTracking().Include(r => r.Floors).Include(r => r.Apartments)
            .Where(r => r.ProjectId == projectId).OrderByDescending(r => r.ReportDate).FirstOrDefaultAsync(ct);
        if (report is null) return (null, []);
        var paper = new HashSet<string>(
            (JsonSerializer.Deserialize<List<ProgressFloorSetupDto>>(floorsJson, JsonOptions) ?? []).Where(f => f.AlignedBefore || f.InstalledBefore).Select(f => f.Floor ?? ""),
            StringComparer.OrdinalIgnoreCase);
        var billed = (await db.ProgressClaimLines.AsNoTracking()
            .Where(l => l.Claim.LpoId == lpoId && l.Claim.Status != ProgressClaimStatuses.Draft).Select(l => new { l.Floor, l.ItemCode, l.Metres }).ToListAsync(ct))
            .GroupBy(l => (l.Floor.ToLowerInvariant(), l.ItemCode.ToLowerInvariant())).ToDictionary(g => g.Key, g => g.Sum(l => l.Metres));
        var order = report.Floors.OrderBy(f => f.SortOrder).Select(f => f.Floor).ToList();
        var floors = report.Apartments.GroupBy(a => a.Floor, StringComparer.OrdinalIgnoreCase)
            .OrderBy(g => { var i = order.FindIndex(f => string.Equals(f, g.Key, StringComparison.OrdinalIgnoreCase)); return i < 0 ? int.MaxValue : i; })
            .Select(g =>
            {
                var apartments = g.OrderBy(a => a.SortOrder).Select(a =>
                {
                    var share = a.GlassTotal <= 0 ? 1m : Math.Min(1m, (decimal)a.GlassInstalled / a.GlassTotal);
                    var installed = Math.Round(a.Metres * share, 3, MidpointRounding.AwayFromZero);
                    var before = paper.Contains(g.Key) ? a.Metres : billed.GetValueOrDefault((g.Key.ToLowerInvariant(), a.Apartment.ToLowerInvariant()));
                    return new ProgressBalustradeApartment(a.Apartment, a.GlassTotal, a.GlassInstalled, Math.Max(0m, installed - before), a.Metres, before);
                }).ToList();
                var total = apartments.Sum(a => a.TotalMetres);
                var claimedMetres = apartments.Sum(a => a.ClaimedMetres);
                var available = apartments.Sum(a => a.Metres);
                return new ProgressBalustradeFloor(g.Key, apartments.All(a => a.GlassInstalled >= a.GlassTotal), total > 0m && claimedMetres >= total, available, apartments, total, claimedMetres);
            }).ToList();
        return (report.ReportDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), floors);
    }

    private async Task<ProgressFloorsResponse> FloorsForProjectAsync(int projectId, CancellationToken ct)
    {
        var report = await db.SiteProgressReports.AsNoTracking().Include(r => r.Floors)
            .Where(r => r.ProjectId == projectId).OrderByDescending(r => r.ReportDate).FirstOrDefaultAsync(ct);
        if (report is null) return new(null, [], []);
        var floors = report.Floors.OrderBy(f => f.SortOrder).ToList();
        return new(report.ReportDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            floors.Where(f => ApprovedWir.Contains(f.WirStatus)).Select(f => new ProgressFloorOption(f.Floor, f.WirStatus, f.Frames, f.Shutters)).ToList(),
            floors.Where(f => !ApprovedWir.Contains(f.WirStatus)).Select(f => f.Floor).ToList());
    }

    // ----- claims: reading ----------------------------------------------------------------------------------

    public async Task<DocumentResult> ListClaimsAsync(int lpoId, CancellationToken ct)
    {
        var lpo = await db.ProgressLpos.AsNoTracking().SingleOrDefaultAsync(l => l.Id == lpoId, ct);
        if (lpo is null) return new(404);
        var claims = await db.ProgressClaims.AsNoTracking().Include(c => c.Lines).Include(c => c.Invoice)
            .Where(c => c.LpoId == lpoId).OrderByDescending(c => c.Sequence).ToListAsync(ct);
        var result = new List<ProgressClaimSummary>();
        foreach (var c in claims)
        {
            var figures = c.SnapshotJson is null ? LiveFigures(lpo, claims, c) : Snapshot(c).Figures;
            result.Add(new(c.Id, c.LpoId, Number(c.Sequence), c.Status, c.ClaimDate, Month(c.ClaimMonth), figures.Stage1.CurrentQty,
                figures.Stage2.CurrentQty, figures.SubTotal, figures.Total, c.PcRef, c.CertifiedQty1, c.CertifiedQty2, Certified(lpo, c),
                c.InvoiceId, c.Invoice?.Number, c.Invoice?.Status));
        }
        return new(200, result);
    }

    public async Task<DocumentResult> GetClaimAsync(int id, CancellationToken ct)
    {
        var claim = await db.ProgressClaims.AsNoTracking().Include(c => c.Lines).Include(c => c.Invoice).SingleOrDefaultAsync(c => c.Id == id, ct);
        return claim is null ? new(404) : new(200, await ToResponseAsync(claim, ct));
    }

    /// <summary>The claim and the logo and stamp to print it with (read from the current settings, like the tax invoice).</summary>
    public async Task<(ProgressClaimResponse? Claim, byte[]? Logo, byte[]? Seal)> ForPdfAsync(int id, CancellationToken ct)
    {
        var result = await GetClaimAsync(id, ct);
        if (result.Body is not ProgressClaimResponse claim) return (null, null, null);
        var images = await db.DocumentSettings.AsNoTracking().Where(s => s.Id == DocumentSettings.SingletonId)
            .Select(s => new { s.Logo, s.Seal }).SingleAsync(ct);
        return (claim, images.Logo, images.Seal);
    }

    // ----- claims: changing -------------------------------------------------------------------------------

    public async Task<DocumentResult> CreateClaimAsync(ProgressClaimCreateRequest request, CancellationToken ct)
    {
        if (request.LpoId is not { } lpoId) return new(400, Errors: new() { ["lpoId"] = ["Choose the LPO."] });
        var lpo = await db.ProgressLpos.AsNoTracking().SingleOrDefaultAsync(l => l.Id == lpoId, ct);
        if (lpo is null) return new(404);
        if (!lpo.IsActive) return new(409, Message: "This LPO is closed. Reopen it to start a new claim.");
        var open = await db.ProgressClaims.Where(c => c.LpoId == lpoId && c.Status != ProgressClaimStatuses.Certified)
            .Select(c => (int?)c.Sequence).FirstOrDefaultAsync(ct);
        if (open is { } openSequence)
            return new(409, Message: $"{Number(openSequence)} is not certified yet. Record its certificate before starting the next claim.");
        var last = await db.ProgressClaims.Where(c => c.LpoId == lpoId).MaxAsync(c => (int?)c.Sequence, ct);
        var sequence = last is { } n ? n + 1 : lpo.FirstSequence;
        var today = Today;
        var claim = new ProgressClaim
        {
            LpoId = lpoId, Sequence = sequence, Status = ProgressClaimStatuses.Draft, ClaimDate = today,
            ClaimMonth = new DateOnly(today.Year, today.Month, 1), CreatedBy = Actor, CreatedUtc = Now, UpdatedUtc = Now,
        };
        db.ProgressClaims.Add(claim);
        audit.Write("ProgressClaimCreated", entityType: nameof(ProgressClaim), entityId: "new", details: new { lpo.LpoNumber, number = Number(sequence) });
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { return new(409, Message: "Another claim was just started on this LPO. Reload and try again."); }
        return (await GetClaimAsync(claim.Id, ct)) with { StatusCode = 201 };
    }

    public async Task<DocumentResult> UpdateClaimAsync(int id, ProgressClaimUpdateRequest request, CancellationToken ct)
    {
        var claim = await db.ProgressClaims.Include(c => c.Lines).Include(c => c.Lpo).ThenInclude(l => l.ItemTypes).SingleOrDefaultAsync(c => c.Id == id, ct);
        if (claim is null) return new(404);
        if (claim.Status != ProgressClaimStatuses.Draft) return NotDraft(claim);

        var errors = new Dictionary<string, string[]>();
        if (request.ClaimDate is null) errors["claimDate"] = ["Enter the claim date."];
        DateOnly month = default;
        if (string.IsNullOrWhiteSpace(request.ClaimMonth)
            || !DateOnly.TryParseExact(request.ClaimMonth + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out month))
            errors["claimMonth"] = ["Choose the month the work was done in."];

        var metres = claim.Lpo.Unit == ProgressUnits.LinearMetre;
        var floors = await FloorsForProjectAsync(claim.Lpo.ProjectId, ct);
        var approved = floors.Approved.Select(f => f.Floor).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var types = claim.Lpo.ItemTypes.ToDictionary(t => t.Code, StringComparer.OrdinalIgnoreCase);
        var lines = new List<ProgressClaimLine>();
        var requested = request.Lines ?? [];
        if (requested.Count > MaxLines) errors["lines"] = [$"A claim can have at most {MaxLines} lines."];
        else if (metres) lines = await BalustradeLinesAsync(claim.Lpo, requested, errors, ct);
        else
        {
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            for (var i = 0; i < requested.Count; i++)
            {
                var l = requested[i];
                var floor = (l?.Floor ?? "").Trim();
                var code = (l?.ItemCode ?? "").Trim().ToUpperInvariant();
                if (floor.Length == 0) errors[$"lines[{i}].floor"] = ["Choose the floor."];
                else if (!approved.Contains(floor)) errors[$"lines[{i}].floor"] = [$"Floor {floor} has no approved WIR in Site Progress, so it cannot be claimed yet."];
                if (!types.TryGetValue(code, out var type)) errors[$"lines[{i}].itemCode"] = [$"{(code.Length == 0 ? "The item" : code)} is not a shutter type of this LPO."];
                else if (floor.Length > 0 && !seen.Add(floor + "\u0001" + code)) errors[$"lines[{i}].itemCode"] = [$"{code} on floor {floor} is listed twice."];
                if (l?.AlignedQty is not { } a || a < 0 || a > MaxUnits) errors[$"lines[{i}].alignedQty"] = [$"Enter a count from 0 to {MaxUnits}."];
                if (l?.InstalledQty is not { } n || n < 0 || n > MaxUnits) errors[$"lines[{i}].installedQty"] = [$"Enter a count from 0 to {MaxUnits}."];
                if (type is null || errors.Keys.Any(k => k.StartsWith($"lines[{i}].", StringComparison.Ordinal))) continue;
                // A floor name is kept as Site Progress spells it.
                var canonical = floors.Approved.First(f => string.Equals(f.Floor, floor, StringComparison.OrdinalIgnoreCase)).Floor;
                lines.Add(new ProgressClaimLine
                {
                    SortOrder = i, Floor = canonical, ItemCode = type.Code, AlignedQty = l!.AlignedQty!.Value, InstalledQty = l.InstalledQty!.Value,
                    Width = type.Width, Height = type.Height,
                });
            }
        }
        if (errors.Count == 0 && !metres)
        {
            var others = await db.ProgressClaims.AsNoTracking().Include(c => c.Lines).Where(c => c.LpoId == claim.LpoId && c.Id != id).ToListAsync(ct);
            var over = OverSite(claim, lines, others, floors);
            for (var i = 0; i < over.Count; i++) errors[$"site[{i}]"] = [over[i].Text];
        }
        if (errors.Count > 0) return new(400, Errors: errors);

        claim.ClaimDate = request.ClaimDate!.Value;
        claim.ClaimMonth = month;
        db.ProgressClaimLines.RemoveRange(claim.Lines);
        claim.Lines.Clear();
        claim.Lines.AddRange(lines);
        claim.UpdatedUtc = Now;
        audit.Write("ProgressClaimUpdated", entityType: nameof(ProgressClaim), entityId: Id(id),
            details: new { number = Number(claim.Sequence), lines = lines.Count, aligned = lines.Sum(l => l.AlignedQty), installed = lines.Sum(l => l.InstalledQty),
                metres = lines.Sum(l => l.Metres) });
        await db.SaveChangesAsync(ct);
        return await GetClaimAsync(id, ct);
    }

    /// <summary>
    /// A running-metre claim's lines: for each floor chosen, one line an apartment with its metres, copied from Site Progress.
    /// A floor need not be complete: each apartment is claimed for its installed share, less what earlier claims billed.
    /// </summary>
    private async Task<List<ProgressClaimLine>> BalustradeLinesAsync(ProgressLpo lpo, List<ProgressClaimLineRequest?> requested,
        Dictionary<string, string[]> errors, CancellationToken ct)
    {
        var (_, site) = await BalustradeFloorsAsync(lpo.Id, lpo.ProjectId, lpo.FloorsJson, ct);
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var lines = new List<ProgressClaimLine>();
        for (var i = 0; i < requested.Count; i++)
        {
            var name = (requested[i]?.Floor ?? "").Trim();
            var key = $"lines[{i}].floor";
            var floor = site.FirstOrDefault(f => string.Equals(f.Floor, name, StringComparison.OrdinalIgnoreCase));
            if (name.Length == 0) errors[key] = ["Choose the floor."];
            else if (!seen.Add(name)) errors[key] = [$"{FloorName(name)} is listed twice."];
            else if (floor is null) errors[key] = [$"{FloorName(name)} has no apartments in Site Progress, so it cannot be claimed."];
            else if (floor.Claimed) errors[key] = [$"{FloorName(floor.Floor)} has already been claimed."];
            else if (floor.TotalMetres <= 0) errors[key] = [$"{FloorName(floor.Floor)} has no metres entered in Site Progress."];
            else if (floor.Metres <= 0) errors[key] = [$"{FloorName(floor.Floor)} has no new glass installed to claim: everything installed so far was claimed before."];
            else
                foreach (var a in floor.Apartments.Where(a => a.Metres > 0m))
                    lines.Add(new ProgressClaimLine { SortOrder = lines.Count, Floor = floor.Floor, ItemCode = a.Apartment, Metres = a.Metres });
        }
        return lines;
    }

    public async Task<DocumentResult> DeleteClaimAsync(int id, CancellationToken ct)
    {
        var claim = await db.ProgressClaims.SingleOrDefaultAsync(c => c.Id == id, ct);
        if (claim is null) return new(404);
        if (claim.Status != ProgressClaimStatuses.Draft) return new(409, Message: "Only a draft claim can be deleted.");
        db.ProgressClaims.Remove(claim);
        audit.Write("ProgressClaimDeleted", entityType: nameof(ProgressClaim), entityId: Id(id), details: new { number = Number(claim.Sequence) });
        await db.SaveChangesAsync(ct);
        return new(204);
    }

    /// <summary>
    /// Sends the claim to the client: the WIR check is run again, then the figures, company details and signatory are frozen
    /// so the printed progress invoice never changes afterwards.
    /// </summary>
    public async Task<DocumentResult> SubmitClaimAsync(int id, CancellationToken ct)
    {
        var claim = await db.ProgressClaims.Include(c => c.Lines).Include(c => c.Lpo).ThenInclude(l => l.Project)
            .Include(c => c.Lpo).ThenInclude(l => l.Client).Include(c => c.Lpo).ThenInclude(l => l.ItemTypes).SingleOrDefaultAsync(c => c.Id == id, ct);
        if (claim is null) return new(404);
        if (claim.Status != ProgressClaimStatuses.Draft) return NotDraft(claim);
        var metres = claim.Lpo.Unit == ProgressUnits.LinearMetre;
        if (!claim.Lines.Any(l => l.AlignedQty > 0 || l.InstalledQty > 0 || l.Metres > 0))
            return new(409, Message: metres ? "Choose at least one complete floor before submitting." : "Mark at least one shutter as aligned or installed before submitting.");
        var floorsNow = await FloorsForProjectAsync(claim.Lpo.ProjectId, ct);
        var approved = floorsNow.Approved.Select(f => f.Floor).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var notApproved = claim.Lines.Select(l => l.Floor).Distinct(StringComparer.OrdinalIgnoreCase).Where(f => !approved.Contains(f)).ToList();
        if (!metres && notApproved.Count > 0)
            return new(409, Message: $"The WIR of floor {string.Join(", ", notApproved)} is no longer approved in Site Progress. Remove those lines or update the WIR first.");

        var others = await db.ProgressClaims.AsNoTracking().Include(c => c.Lines).Where(c => c.LpoId == claim.LpoId && c.Id != id).ToListAsync(ct);
        if (metres)
        {
            // Each line must still be within what is claimable now: glass can only have been taken back out of Site Progress, or another claim submitted, since it was saved.
            var (_, site) = await BalustradeFloorsAsync(claim.LpoId, claim.Lpo.ProjectId, claim.Lpo.FloorsJson, ct);
            var changed = claim.Lines.GroupBy(l => l.Floor, StringComparer.OrdinalIgnoreCase).Where(g =>
            {
                var now = site.FirstOrDefault(f => string.Equals(f.Floor, g.Key, StringComparison.OrdinalIgnoreCase));
                return now is null || g.Any(l => !now.Apartments.Any(a => string.Equals(a.Apartment, l.ItemCode, StringComparison.OrdinalIgnoreCase) && l.Metres <= a.Metres));
            }).Select(g => FloorName(g.Key)).ToList();
            if (changed.Count > 0)
                return new(409, Message: $"Site Progress has changed on {string.Join(", ", changed)} since this claim was saved (less glass is installed now, or another claim has billed it). Open the claim and save it again.");
        }
        var over = metres ? [] : OverSite(claim, claim.Lines, others, floorsNow);
        if (over.Count > 0) return new(409, Message: string.Join(" ", over.Select(o => o.Text)));
        var figures = LiveFigures(claim.Lpo, others.Append(claim).ToList(), claim);
        var settings = await db.DocumentSettings.AsNoTracking().SingleAsync(s => s.Id == DocumentSettings.SingletonId, ct);
        var parties = Parties(claim.Lpo, settings);
        claim.SnapshotJson = JsonSerializer.Serialize(new ClaimSnapshot(figures, parties), JsonOptions);
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        if (claim.ReservedInvoiceNumber is null)
        {
            // Keep the next tax invoice number now: the progress invoice prints it, and the tax invoice raised after the
            // certificate is issued under the same number. A reopened and resubmitted claim keeps its number.
            var counter = await db.DocumentSettings.FromSqlRaw("SELECT * FROM DocumentSettings WITH (UPDLOCK, HOLDLOCK) WHERE Id = 1").SingleAsync(ct);
            claim.ReservedInvoiceNumber = await InvoiceService.TakeNextNumberAsync(db, counter, ct);
        }
        claim.Status = ProgressClaimStatuses.Submitted;
        claim.SubmittedUtc = Now;
        claim.SubmittedBy = Actor;
        claim.UpdatedUtc = Now;
        audit.Write("ProgressClaimSubmitted", entityType: nameof(ProgressClaim), entityId: Id(id),
            details: new { number = Number(claim.Sequence), figures.SubTotal, figures.Vat, figures.Total, invoiceNumber = claim.ReservedInvoiceNumber });
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return await GetClaimAsync(id, ct);
    }

    /// <summary>Takes a submitted claim back to a draft, for a correction the client asked for before certifying.</summary>
    public async Task<DocumentResult> ReopenClaimAsync(int id, CancellationToken ct)
    {
        var claim = await db.ProgressClaims.SingleOrDefaultAsync(c => c.Id == id, ct);
        if (claim is null) return new(404);
        if (claim.Status != ProgressClaimStatuses.Submitted) return new(409, Message: "Only a submitted claim that is not certified yet can be reopened.");
        claim.Status = ProgressClaimStatuses.Draft;
        claim.SnapshotJson = null;
        claim.SubmittedUtc = null;
        claim.SubmittedBy = null;
        claim.UpdatedUtc = Now;
        audit.Write("ProgressClaimReopened", entityType: nameof(ProgressClaim), entityId: Id(id), details: new { number = Number(claim.Sequence) });
        await db.SaveChangesAsync(ct);
        return await GetClaimAsync(id, ct);
    }

    /// <summary>
    /// Records the client's Progress Payment Certificate. The certified m² of each stage is at most what was claimed; what is
    /// not certified stays pending and can be claimed again later.
    /// </summary>
    public async Task<DocumentResult> CertifyClaimAsync(int id, ProgressCertifyRequest request, CancellationToken ct)
    {
        var claim = await db.ProgressClaims.Include(c => c.Lpo).SingleOrDefaultAsync(c => c.Id == id, ct);
        if (claim is null) return new(404);
        if (claim.Status != ProgressClaimStatuses.Submitted)
            return new(409, Message: claim.Status == ProgressClaimStatuses.Draft ? "Submit the claim before recording its certificate." : "This claim is already certified.");
        var figures = Snapshot(claim).Figures;
        var errors = new Dictionary<string, string[]>();
        var pc = (request.PcRef ?? "").Trim();
        if (pc.Length == 0) errors["pcRef"] = ["Enter the certificate reference (PC ref)."];
        else if (pc.Length > 80) errors["pcRef"] = ["The PC ref must be 80 characters or fewer."];
        if (request.CertifiedDate is null) errors["certifiedDate"] = ["Enter the certificate date."];
        // The client certifies at most the LPO quantity of each stage, counting what was certified before.
        var others = await db.ProgressClaims.Where(c => c.LpoId == claim.LpoId && c.Id != id && c.Status == ProgressClaimStatuses.Certified)
            .Select(c => new { c.CertifiedQty1, c.CertifiedQty2 }).ToListAsync(ct);
        var lpo = claim.Lpo;
        var unit = UnitName(lpo.Unit);
        var metresLpo = lpo.Unit == ProgressUnits.LinearMetre;
        var places = metresLpo ? 3 : 2;
        CheckCertified(request.CertifiedQty1, figures.Stage1, lpo.LpoQty, lpo.OpeningQty1 + others.Sum(c => c.CertifiedQty1 ?? 0), unit, places, "certifiedQty1", errors);
        // A running-metre claim is certified in one quantity that every part follows; a shutter claim has a quantity a stage.
        if (!metresLpo)
            CheckCertified(request.CertifiedQty2, figures.Stage2, lpo.LpoQty, lpo.OpeningQty2 + others.Sum(c => c.CertifiedQty2 ?? 0), unit, places, "certifiedQty2", errors);
        if (errors.Count > 0) return new(400, Errors: errors);

        claim.PcRef = pc;
        claim.CertifiedDate = request.CertifiedDate;
        claim.CertifiedQty1 = request.CertifiedQty1;
        claim.CertifiedQty2 = metresLpo ? null : request.CertifiedQty2;
        claim.CertifiedUtc = Now;
        claim.CertifiedBy = Actor;
        claim.Status = ProgressClaimStatuses.Certified;
        claim.UpdatedUtc = Now;
        audit.Write("ProgressClaimCertified", entityType: nameof(ProgressClaim), entityId: Id(id),
            details: new { number = Number(claim.Sequence), pc, request.CertifiedQty1, request.CertifiedQty2, amount = Certified(claim.Lpo, claim) });
        await db.SaveChangesAsync(ct);
        return await GetClaimAsync(id, ct);
    }

    private static void CheckCertified(decimal? qty, ProgressStageFigures stage, decimal lpoQty, decimal certifiedBefore, string unit, int places, string key, Dictionary<string, string[]> errors)
    {
        var left = Math.Max(0, lpoQty - certifiedBefore);
        if (qty is not { } q || q < 0 || decimal.Round(q, places) != q) errors[key] = [$"Enter the certified {unit}, with at most {places} decimal places."];
        else if (q > stage.CurrentQty) errors[key] = [$"The certificate cannot be for more than the {M2(stage.CurrentQty)} {unit} claimed."];
        else if (q > left)
            errors[key] = [$"Only {M2(left)} {unit} of the LPO's {M2(lpoQty)} {unit} is left to certify. If the client agreed a variation, raise the LPO quantity first."];
    }

    private static string M2(decimal qty) => qty.ToString("N2", CultureInfo.InvariantCulture);
    private static string UnitName(string unit) => unit == ProgressUnits.LinearMetre ? "LM" : "m²";

    /// <summary>
    /// Creates a draft tax invoice for the certified amount: one line at the full rate when both stages were certified for the
    /// same m², otherwise one line per stage at its rate. A running-metre LPO always gets one line a part, as its LPO is written.
    /// It is issued from Tax Invoices as usual.
    /// </summary>
    public async Task<DocumentResult> CreateTaxInvoiceAsync(int id, CancellationToken ct)
    {
        var claim = await db.ProgressClaims.Include(c => c.Invoice).Include(c => c.Lpo).ThenInclude(l => l.Project).SingleOrDefaultAsync(c => c.Id == id, ct);
        if (claim is null) return new(404);
        if (claim.Status != ProgressClaimStatuses.Certified) return new(409, Message: "Record the certificate before creating the tax invoice.");
        if (claim.Invoice is { } existing && existing.Status != InvoiceStatuses.Cancelled)
            return new(409, Message: $"This claim already has tax invoice {existing.Number ?? "(draft)"}.");
        var lpo = claim.Lpo;
        var q1 = claim.CertifiedQty1 ?? 0;
        var q2 = claim.CertifiedQty2 ?? 0;
        if (q1 == 0 && q2 == 0) return new(409, Message: "Nothing was certified on this claim, so there is nothing to invoice.");
        var rates = Rates(lpo);
        var labels = new[] { lpo.Stage1Label, lpo.Stage2Label, lpo.Stage3Label, lpo.Stage4Label };
        var quantities = Quantities(lpo, q1, q2);
        // A running-metre LPO is invoiced a line a part, as the BOQ prints it; shutters a line, or a line a stage when they differ.
        var lines = lpo.Unit != ProgressUnits.LinearMetre && q1 == q2
            ? new List<InvoiceLineRequest> { new(lpo.Scope, q1, lpo.Rate) }
            : rates.Select((rate, i) => new InvoiceLineRequest($"{lpo.Scope}: {labels[i]}", quantities[i], rate)).Where(l => l.Quantity > 0).ToList();
        var today = Today;
        var notes = $"Progress claim {Number(claim.Sequence)}, {Month(claim.ClaimMonth)}.";
        var request = new InvoiceRequest(lpo.ClientId, null, null, null, today, today, null, lpo.LpoNumber, lpo.Project.Name, lpo.Scope, notes, lines, claim.PcRef);
        var created = await invoices.CreateAsync(request, ct);
        if (created.Body is not InvoiceResponse invoice) return created;
        claim.InvoiceId = invoice.Id;
        claim.UpdatedUtc = Now;
        audit.Write("ProgressClaimInvoiced", entityType: nameof(ProgressClaim), entityId: Id(id), details: new { number = Number(claim.Sequence), invoiceId = invoice.Id });
        await db.SaveChangesAsync(ct);
        return new(201, invoice);
    }

    /// <summary>
    /// Ties a certified claim to a tax invoice that was raised for it outside the claim (one made before claims were kept here):
    /// same client, not cancelled, not already another claim's, and for the certified amount before VAT.
    /// </summary>
    public async Task<DocumentResult> LinkTaxInvoiceAsync(int id, ProgressLinkInvoiceRequest request, CancellationToken ct)
    {
        var claim = await db.ProgressClaims.Include(c => c.Invoice).Include(c => c.Lpo).SingleOrDefaultAsync(c => c.Id == id, ct);
        if (claim is null) return new(404);
        if (claim.Status != ProgressClaimStatuses.Certified) return new(409, Message: "Record the certificate before linking the tax invoice.");
        if (claim.Invoice is { } existing && existing.Status != InvoiceStatuses.Cancelled)
            return new(409, Message: $"This claim already has tax invoice {existing.Number ?? "(draft)"}.");
        if (request.InvoiceId is not { } invoiceId)
            return new(400, Errors: new Dictionary<string, string[]> { ["invoiceId"] = ["Choose the tax invoice."] });
        var invoice = await db.Invoices.SingleOrDefaultAsync(i => i.Id == invoiceId, ct);
        if (invoice is null)
            return new(400, Errors: new Dictionary<string, string[]> { ["invoiceId"] = ["That tax invoice was not found."] });
        if (invoice.Status == InvoiceStatuses.Cancelled)
            return new(409, Message: $"Tax invoice {invoice.Number ?? "(draft)"} is cancelled.");
        if (invoice.ClientId is { } clientId && clientId != claim.Lpo.ClientId)
            return new(409, Message: $"Tax invoice {invoice.Number ?? "(draft)"} is for {invoice.ClientName}, not this LPO's client.");
        if (await db.ProgressClaims.AnyAsync(c => c.InvoiceId == invoiceId && c.Id != id, ct))
            return new(409, Message: $"Tax invoice {invoice.Number ?? "(draft)"} already belongs to another claim.");
        var lpo = claim.Lpo;
        var certified = Certified(lpo, claim)!.Value;
        if (Math.Abs(invoice.SubTotal - certified) > 0.01m)
            return new(409, Message: $"Tax invoice {invoice.Number ?? "(draft)"} is AED {invoice.SubTotal.ToString("N2", CultureInfo.InvariantCulture)} before VAT, but the certified amount is AED {certified.ToString("N2", CultureInfo.InvariantCulture)}.");
        claim.InvoiceId = invoice.Id;
        claim.UpdatedUtc = Now;
        audit.Write("ProgressClaimInvoiceLinked", entityType: nameof(ProgressClaim), entityId: Id(id), details: new { number = Number(claim.Sequence), invoiceId = invoice.Id });
        await db.SaveChangesAsync(ct);
        return await GetClaimAsync(id, ct);
    }

    // ----- figures ------------------------------------------------------------------------------------------

    private sealed record ClaimSnapshot(ProgressClaimFigures Figures, ProgressClaimParties Parties);

    private static ClaimSnapshot Snapshot(ProgressClaim claim) =>
        JsonSerializer.Deserialize<ClaimSnapshot>(claim.SnapshotJson!, JsonOptions)!;

    /// <summary>
    /// A draft's figures from its lines and what was certified before it (the claims before the app, then the certified claims
    /// here), at the LPO's current rates. A running-metre LPO has one quantity that all its parts follow.
    /// </summary>
    private static ProgressClaimFigures LiveFigures(ProgressLpo lpo, IReadOnlyList<ProgressClaim> claims, ProgressClaim claim)
    {
        var earlier = claims.Where(c => c.Sequence < claim.Sequence && c.Status == ProgressClaimStatuses.Certified).ToList();
        var rates = Rates(lpo);
        var metres = lpo.Unit == ProgressUnits.LinearMetre;
        var previous = Quantities(lpo, lpo.OpeningQty1 + earlier.Sum(c => c.CertifiedQty1 ?? 0), lpo.OpeningQty2 + earlier.Sum(c => c.CertifiedQty2 ?? 0));
        decimal current1, current2;
        if (metres) current1 = current2 = claim.Lines.Sum(l => l.Metres);
        else (current1, current2) = ProgressClaimCalculator.Areas(claim.Lines.Select(l => (l.AlignedQty, l.InstalledQty, l.Width, l.Height)));
        var current = Quantities(lpo, current1, current2);
        var labels = new[] { lpo.Stage1Label, lpo.Stage2Label, lpo.Stage3Label, lpo.Stage4Label };
        decimal Share(int i) => metres ? (lpo.Rate > 0 ? Math.Round(rates[i] * 100 / lpo.Rate, 2) : 0) : i == 0 ? lpo.Stage1Percent : 100m - lpo.Stage1Percent;
        var parts = rates.Select((rate, i) => new ProgressClaimCalculator.Part(labels[i], Share(i), rate, previous[i], current[i])).ToList();
        return ProgressClaimCalculator.Compute(lpo.LpoQty, lpo.Unit, parts, claim.Lines.Sum(l => l.AlignedQty), claim.Lines.Sum(l => l.InstalledQty));
    }

    /// <summary>The AED rate of each stage or part: the percent split of an m² LPO, or the parts a running-metre LPO lists.</summary>
    private static IReadOnlyList<decimal> Rates(ProgressLpo lpo)
    {
        if (lpo.Unit != ProgressUnits.LinearMetre)
        {
            var (rate1, rate2) = ProgressClaimCalculator.StageRates(lpo.Rate, lpo.Stage1Percent);
            return [rate1, rate2];
        }
        var rates = new List<decimal> { lpo.PartRate1, lpo.PartRate2 };
        if (lpo.Stage3Label.Length > 0) rates.Add(lpo.PartRate3);
        if (lpo.Stage4Label.Length > 0) rates.Add(lpo.PartRate4);
        return rates;
    }

    /// <summary>The quantity each rate applies to: a running-metre LPO's parts all follow the first; shutters have one a stage.</summary>
    private static IReadOnlyList<decimal> Quantities(ProgressLpo lpo, decimal first, decimal second) =>
        lpo.Unit == ProgressUnits.LinearMetre ? Rates(lpo).Select(_ => first).ToList() : [first, second];

    private static decimal? Certified(ProgressLpo lpo, ProgressClaim c) =>
        c.Status == ProgressClaimStatuses.Certified
            ? ProgressClaimCalculator.CertifiedAmount(Rates(lpo), Quantities(lpo, c.CertifiedQty1 ?? 0, c.CertifiedQty2 ?? 0).ToArray())
            : null;

    private static ProgressClaimParties Parties(ProgressLpo lpo, DocumentSettings s) => new(
        s.CompanyName, Or(s.FinanceMobile, s.Mobile), Or(s.FinanceEmail, s.Email),
        string.Join(", ", new[] { s.Address1, s.Address2 }.Where(a => !string.IsNullOrWhiteSpace(a))), s.Trn,
        s.SignerName, s.SignerTitle, lpo.Reviewer, lpo.Client.Name, lpo.Project.Name, lpo.LpoNumber, lpo.SectionTitle, lpo.Scope,
        s.CompanySubtitle, lpo.Client.Trn, lpo.Client.Address, lpo.LpoDate);

    private async Task<ProgressClaimResponse> ToResponseAsync(ProgressClaim claim, CancellationToken ct)
    {
        var lpo = await db.ProgressLpos.AsNoTracking().Include(l => l.Project).Include(l => l.Client).Include(l => l.ItemTypes).SingleAsync(l => l.Id == claim.LpoId, ct);
        var earlierClaims = await db.ProgressClaims.AsNoTracking().Include(c => c.Lines)
            .Where(c => c.LpoId == claim.LpoId && c.Sequence < claim.Sequence).ToListAsync(ct);
        var earlier = Earlier(lpo, lpo.ItemTypes, earlierClaims, claim);
        ProgressClaimFigures figures;
        ProgressClaimParties parties;
        if (claim.SnapshotJson is not null)
        {
            var snapshot = Snapshot(claim);
            figures = snapshot.Figures;
            var settings = await db.DocumentSettings.AsNoTracking().SingleAsync(s => s.Id == DocumentSettings.SingletonId, ct);
            parties = snapshot.Parties.WithMissing(Parties(lpo, settings));
        }
        else
        {
            var others = await db.ProgressClaims.AsNoTracking().Where(c => c.LpoId == claim.LpoId && c.Id != claim.Id).ToListAsync(ct);
            figures = LiveFigures(lpo, others.Append(claim).ToList(), claim);
            var settings = await db.DocumentSettings.AsNoTracking().SingleAsync(s => s.Id == DocumentSettings.SingletonId, ct);
            parties = Parties(lpo, settings);
        }
        var lines = claim.Lines.OrderBy(l => l.SortOrder)
            .Select(l => new ProgressClaimLineResponse(l.Floor, l.ItemCode, l.AlignedQty, l.InstalledQty, l.Width, l.Height, ProgressClaimCalculator.UnitArea(l.Width, l.Height),
                l.Metres))
            .ToList();
        return new(claim.Id, claim.LpoId, Number(claim.Sequence), claim.Status, claim.ClaimDate, Month(claim.ClaimMonth), lines, figures, parties,
            claim.SubmittedUtc, claim.SubmittedBy, claim.PcRef, claim.CertifiedDate, claim.CertifiedQty1, claim.CertifiedQty2, Certified(lpo, claim),
            claim.InvoiceId, claim.Invoice?.Number, claim.Invoice?.Status, claim.CreatedBy, claim.UpdatedUtc, earlier, claim.ReservedInvoiceNumber);
    }

    private IQueryable<ProgressLpo> LposQuery() =>
        db.ProgressLpos.AsNoTracking().Include(l => l.Project).Include(l => l.Client).Include(l => l.ItemTypes).Include(l => l.Claims);

    private static ProgressLpoResponse ToResponse(ProgressLpo l)
    {
        var rates = Rates(l);
        var certified = l.Claims.Where(c => c.Status == ProgressClaimStatuses.Certified).ToList();
        var q1 = l.OpeningQty1 + certified.Sum(c => c.CertifiedQty1 ?? 0);
        var q2 = l.OpeningQty2 + certified.Sum(c => c.CertifiedQty2 ?? 0);
        var amount = ProgressClaimCalculator.CertifiedAmount(rates, Quantities(l, l.OpeningQty1, l.OpeningQty2).ToArray())
            + certified.Sum(c => Certified(l, c)!.Value);
        return new(l.Id, l.ProjectId, l.Project.Name, l.ClientId, l.Client.Name, l.LpoNumber, l.LpoDate, l.SectionTitle, l.Scope, l.LpoQty, l.Rate,
            l.Stage1Label, l.Stage1Percent, l.Stage2Label, rates[0], rates[1], l.DefaultWidth, l.DefaultHeight, l.Reviewer, l.IsActive,
            l.ItemTypes.OrderBy(t => t.SortOrder).Select(t => new ProgressItemTypeResponse(t.Code, t.Width, t.Height, t.PerFloor)).ToList(),
            l.Claims.Count, q1, q2, amount,
            l.Claims.Any(c => c.Status != ProgressClaimStatuses.Draft),
            l.Claims.Where(c => c.Status != ProgressClaimStatuses.Certified).Select(c => (int?)c.Id).FirstOrDefault(),
            l.OpeningQty1, l.OpeningQty2, l.FirstSequence, FloorSetup(l),
            l.Unit, l.Stage3Label, l.Stage4Label, rates.Count > 2 ? rates[2] : 0, rates.Count > 3 ? rates[3] : 0);
    }

    // ----- helpers ------------------------------------------------------------------------------------------

    public static string Number(int sequence) => "PI-" + sequence.ToString("D5", CultureInfo.InvariantCulture);
    public static string Month(DateOnly month) => month.ToString("yyyy-MM", CultureInfo.InvariantCulture);

    private static string Text(string? value, int max, string key, string missing, Dictionary<string, string[]> errors)
    {
        var text = (value ?? "").Trim();
        if (text.Length == 0) errors[key] = [missing];
        else if (text.Length > max) errors[key] = [$"Must be {max} characters or fewer."];
        return text;
    }

    private static DocumentResult NotDraft(ProgressClaim claim) =>
        new(409, Message: $"{Number(claim.Sequence)} is {claim.Status.ToLowerInvariant()}. Only a draft claim can be changed.");

    private static DocumentResult DuplicateLpo() => new(409, Message: "Another LPO already has this number.");
    private static string Or(string value, string fallback) => value.Length > 0 ? value : fallback;
    private static string Id(int id) => id.ToString(CultureInfo.InvariantCulture);
    private string Actor => httpContext.HttpContext?.User.Identity?.Name ?? "";
    private DateTime Now => time.GetUtcNow().UtcDateTime;
    private DateOnly Today => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(time.GetUtcNow(), CompanyTimeZone).DateTime);
}
