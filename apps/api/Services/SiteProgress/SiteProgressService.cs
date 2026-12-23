using System.Globalization;
using System.Text;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using Microsoft.EntityFrameworkCore;
using CompletionValues = HrPayroll.Api.Data.Entities.Completion;

namespace HrPayroll.Api.Services;

public sealed record SiteProgressResult(int StatusCode, object? Body = null, Dictionary<string, string[]>? Errors = null, string? Message = null);

/// <summary>
/// Daily site progress: aluminium frames, fixed glass and shutters per floor, with each floor's alignment, completion and Work
/// Inspection Request (WIR) status. A project has at most one report per date; a report is saved as a whole.
/// </summary>
public sealed class SiteProgressService(AppDbContext db, IAuditLogger audit, TimeProvider time, IHttpContextAccessor httpContext)
{
    public const int MaxNameLength = 120;
    public const int MaxFloorLength = 60;
    public const int MaxRemarksLength = 500;
    public const int MaxCount = 1_000_000;
    private static readonly TimeZoneInfo CompanyTimeZone = TimeZoneInfo.FindSystemTimeZoneById("Asia/Dubai");

    // --- projects -----------------------------------------------------------------------------------------------

    public async Task<IReadOnlyList<SiteProjectResponse>> ListProjectsAsync(bool includeInactive, CancellationToken ct) =>
        await db.SiteProjects.AsNoTracking().Where(p => includeInactive || p.IsActive).OrderBy(p => p.Name)
            .Select(p => new SiteProjectResponse(p.Id, p.Name, p.IsActive, p.IsBalustrade)).ToListAsync(ct);

    public async Task<SiteProgressResult> CreateProjectAsync(SiteProjectRequest request, CancellationToken ct)
    {
        var name = Clean(request.Name);
        var errors = ValidateName(name);
        if (errors.Count > 0) return new(400, Errors: errors);
        if (await db.SiteProjects.AnyAsync(p => p.Name == name, ct)) return DuplicateName();
        var project = new SiteProject { Name = name, IsActive = true, IsBalustrade = request.IsBalustrade ?? false };
        db.SiteProjects.Add(project);
        audit.Write("SiteProjectCreated", entityType: nameof(SiteProject), entityId: "new", details: new { name, balustrade = project.IsBalustrade });
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { return DuplicateName(); }
        return new(201, new SiteProjectResponse(project.Id, project.Name, project.IsActive, project.IsBalustrade));
    }

    public async Task<SiteProgressResult> UpdateProjectAsync(int id, SiteProjectRequest request, CancellationToken ct)
    {
        var project = await db.SiteProjects.SingleOrDefaultAsync(p => p.Id == id, ct);
        if (project is null) return new(404);
        var name = Clean(request.Name);
        var errors = ValidateName(name);
        if (request.IsActive is null) errors["isActive"] = ["Say whether the project is active."];
        if (errors.Count > 0) return new(400, Errors: errors);
        if (await db.SiteProjects.AnyAsync(p => p.Id != id && p.Name == name, ct)) return DuplicateName();
        var balustrade = request.IsBalustrade ?? project.IsBalustrade;
        if (balustrade != project.IsBalustrade && await TypeInUseAsync(id, project.IsBalustrade, ct) is { } inUse)
            return new(400, Errors: new() { ["isBalustrade"] = [inUse] });
        var changes = new Dictionary<string, FieldChange>();
        if (balustrade != project.IsBalustrade) { changes["isBalustrade"] = new FieldChange(project.IsBalustrade, balustrade); project.IsBalustrade = balustrade; }
        if (project.Name != name) { changes["name"] = new FieldChange(project.Name, name); project.Name = name; }
        if (project.IsActive != request.IsActive!.Value) { changes["isActive"] = new FieldChange(project.IsActive, request.IsActive.Value); project.IsActive = request.IsActive.Value; }
        if (changes.Count > 0)
        {
            audit.Write("SiteProjectUpdated", entityType: nameof(SiteProject), entityId: id.ToString(CultureInfo.InvariantCulture), details: changes);
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateException) { return DuplicateName(); }
        }
        return new(200, new SiteProjectResponse(project.Id, project.Name, project.IsActive, project.IsBalustrade));
    }

    /// <summary>Why a project can no longer change type, or null when nothing recorded depends on the type it has.</summary>
    private async Task<string?> TypeInUseAsync(int id, bool isBalustrade, CancellationToken ct)
    {
        var unit = isBalustrade ? ProgressUnits.LinearMetre : ProgressUnits.SquareMetre;
        if (await db.ProgressLpos.AnyAsync(l => l.ProjectId == id && l.Unit == unit, ct))
            return "This project has progress claim LPOs, so its type can no longer change.";
        if (isBalustrade && await db.SiteProgressReports.AnyAsync(r => r.ProjectId == id && r.Apartments.Any(), ct))
            return "Apartments are already recorded on this project, so it stays a balustrade project.";
        return null;
    }

    /// <summary>
    /// Deletes a project with every daily report saved for it. A project with LPOs stays, because its progress claims are
    /// checked against these floors; it can be marked inactive instead.
    /// </summary>
    public async Task<SiteProgressResult> DeleteProjectAsync(int id, CancellationToken ct)
    {
        var project = await db.SiteProjects.SingleOrDefaultAsync(p => p.Id == id, ct);
        if (project is null) return new(404);
        if (await db.ProgressLpos.AnyAsync(l => l.ProjectId == id, ct))
            return new(409, Message: "This project has progress claim LPOs, so it cannot be deleted. Mark it inactive instead.");
        var reports = await db.SiteProgressReports.Where(r => r.ProjectId == id).ToListAsync(ct);
        db.SiteProgressReports.RemoveRange(reports);
        db.SiteProjects.Remove(project);
        audit.Write("SiteProjectDeleted", entityType: nameof(SiteProject), entityId: id.ToString(CultureInfo.InvariantCulture),
            details: new { name = project.Name, reports = reports.Count });
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { return new(409, Message: "The project changed while it was being deleted. Reload and try again."); }
        return new(204);
    }

    // --- reports ------------------------------------------------------------------------------------------------

    /// <summary>Dates that have a saved report for the project, newest first.</summary>
    public async Task<SiteProgressResult> DatesAsync(int projectId, CancellationToken ct)
    {
        if (!await db.SiteProjects.AnyAsync(p => p.Id == projectId, ct)) return new(404);
        var dates = await db.SiteProgressReports.AsNoTracking().Where(r => r.ProjectId == projectId)
            .OrderByDescending(r => r.ReportDate).Select(r => r.ReportDate).ToListAsync(ct);
        return new(200, dates.Select(Label).ToArray());
    }

    /// <summary>
    /// What was recorded on each saved day of a month, found by comparing that day's report with the one saved before it.
    /// With no month, the current month (Dubai).
    /// </summary>
    public async Task<SiteProgressResult> HistoryAsync(int projectId, string? monthText, CancellationToken ct)
    {
        var today = Today();
        var first = new DateOnly(today.Year, today.Month, 1);
        if (!string.IsNullOrWhiteSpace(monthText)
            && !DateOnly.TryParseExact(monthText, "yyyy-MM", CultureInfo.InvariantCulture, DateTimeStyles.None, out first))
            return new(400, Errors: new() { ["month"] = ["Choose a month in YYYY-MM format."] });
        if (!await db.SiteProjects.AnyAsync(p => p.Id == projectId, ct)) return new(404);

        var reports = db.SiteProgressReports.AsNoTracking().Include(r => r.Floors).Include(r => r.Apartments).Where(r => r.ProjectId == projectId);
        var previous = await reports.Where(r => r.ReportDate < first).OrderByDescending(r => r.ReportDate).FirstOrDefaultAsync(ct);
        var next = first.AddMonths(1);
        var inMonth = await reports.Where(r => r.ReportDate >= first && r.ReportDate < next).OrderBy(r => r.ReportDate).ToListAsync(ct);

        var days = new List<SiteProgressDay>();
        foreach (var report in inMonth)
        {
            var floors = report.Floors.OrderBy(f => f.SortOrder).Select(ToResponse).ToList();
            var kpis = Compute(floors);
            var change = new SiteProgressDelta(0, 0, 0, 0, 0);
            IReadOnlyList<SiteProgressFloorChange> changed = [];
            if (previous is not null)
            {
                var before = previous.Floors.OrderBy(f => f.SortOrder).Select(ToResponse).ToList();
                var was = Compute(before);
                change = new(kpis.TotalFrames - was.TotalFrames, kpis.TotalGlass - was.TotalGlass, kpis.TotalShutters - was.TotalShutters,
                    kpis.CompletedFloors - was.CompletedFloors, kpis.ApprovedWir - was.ApprovedWir);
                changed = Changes(before, floors);
            }
            days.Add(new(Label(report.ReportDate), report.UpdatedBy, previous is null, change, kpis, changed,
                previous is null ? 0 : report.Apartments.Sum(a => a.GlassInstalled) - previous.Apartments.Sum(a => a.GlassInstalled)));
            previous = report;
        }

        var totals = new SiteProgressDelta(days.Sum(d => d.Change.Frames), days.Sum(d => d.Change.Glass), days.Sum(d => d.Change.Shutters),
            days.Sum(d => d.Change.CompletedFloors), days.Sum(d => d.Change.ApprovedWir));
        days.Reverse();
        return new(200, new SiteProgressHistoryResponse(projectId, first.ToString("yyyy-MM", CultureInfo.InvariantCulture), totals, days));
    }

    /// <summary>The floors that differ between two reports, matched by name: changed and added floors first, removed ones last.</summary>
    private static List<SiteProgressFloorChange> Changes(List<SiteProgressFloorResponse> before, List<SiteProgressFloorResponse> after)
    {
        var old = before.ToDictionary(f => f.Floor, StringComparer.OrdinalIgnoreCase);
        var result = new List<SiteProgressFloorChange>();
        foreach (var f in after)
        {
            if (!old.Remove(f.Floor, out var was))
            {
                result.Add(new(f.Floor, f.Frames, f.Glass, f.Shutters, f.Alignment, f.Completion, f.WirStatus, true, false, f.Remarks.Length > 0));
                continue;
            }
            var change = new SiteProgressFloorChange(f.Floor, f.Frames - was.Frames, f.Glass - was.Glass, f.Shutters - was.Shutters,
                f.Alignment == was.Alignment ? null : f.Alignment, f.Completion == was.Completion ? null : f.Completion,
                f.WirStatus == was.WirStatus ? null : f.WirStatus, false, false, f.Remarks != was.Remarks);
            if (change is not { Frames: 0, Glass: 0, Shutters: 0, Alignment: null, Completion: null, WirStatus: null, RemarksChanged: false })
                result.Add(change);
        }
        result.AddRange(before.Where(f => old.ContainsKey(f.Floor))
            .Select(f => new SiteProgressFloorChange(f.Floor, -f.Frames, -f.Glass, -f.Shutters, null, null, null, false, true, false)));
        return result;
    }

    /// <summary>
    /// The report for a date, or, when no date is given, the live report: the most recent one saved (empty when the
    /// project has none yet). Each day's last save is kept as that day's snapshot, so earlier dates stay readable.
    /// </summary>
    public async Task<SiteProgressResult> GetAsync(int projectId, string? dateText, CancellationToken ct)
    {
        var project = await db.SiteProjects.AsNoTracking().SingleOrDefaultAsync(p => p.Id == projectId, ct);
        if (string.IsNullOrWhiteSpace(dateText))
        {
            if (project is null) return new(404);
            var latest = await db.SiteProgressReports.AsNoTracking().Where(r => r.ProjectId == projectId)
                .OrderByDescending(r => r.ReportDate).Select(r => (DateOnly?)r.ReportDate).FirstOrDefaultAsync(ct);
            return new(200, await BuildAsync(project, latest ?? Today(), ct));
        }
        if (!TryDate(dateText, out var date, out var dateErrors)) return new(400, Errors: dateErrors);
        if (project is null) return new(404);
        return new(200, await BuildAsync(project, date, ct));
    }

    /// <summary>Saves the floors for a date; with no date, for today (Dubai), which is how the live report is updated.</summary>
    public async Task<SiteProgressResult> SaveAsync(int projectId, string? dateText, SiteProgressSaveRequest request, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(dateText)) dateText = Label(Today());
        if (!TryDate(dateText, out var date, out var errors)) return new(400, Errors: errors);
        var floors = request.Floors ?? [];
        errors = ValidateFloors(floors);
        if (request.Apartments is not null) foreach (var (k, v) in ValidateApartments(request.Apartments, floors)) errors[k] = v;
        if (errors.Count > 0) return new(400, Errors: errors);
        var project = await db.SiteProjects.SingleOrDefaultAsync(p => p.Id == projectId, ct);
        if (project is null) return new(404);
        if (!project.IsBalustrade && request.Apartments is { Count: > 0 })
            return new(400, Errors: new() { ["apartments"] = ["Apartments are only recorded on a balustrade project."] });
        var now = time.GetUtcNow().UtcDateTime;
        var actorUser = httpContext.HttpContext?.User;
        var actor = actorUser?.Identity?.Name ?? "";

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        try
        {
            var report = await db.SiteProgressReports.Include(r => r.Floors).Include(r => r.Apartments)
                .SingleOrDefaultAsync(r => r.ProjectId == projectId && r.ReportDate == date, ct);
            // Apartments as they stand before this save, for the locked floors and for carrying over when none are sent.
            var apartmentsBefore = (report?.Apartments ?? (await db.SiteProgressReports.AsNoTracking().Include(r => r.Apartments)
                    .Where(r => r.ProjectId == projectId && r.ReportDate < date).OrderByDescending(r => r.ReportDate).FirstOrDefaultAsync(ct))?.Apartments ?? [])
                .OrderBy(a => a.SortOrder).Select(a => new SiteProgressApartmentResponse(a.Floor, a.Apartment, a.GlassTotal, a.GlassInstalled, a.Metres)).ToList();
            // Floors as they stand before this save (for a new day, the report they are carried over from): the rows that are locked.
            var before = (report?.Floors ?? (await db.SiteProgressReports.AsNoTracking().Include(r => r.Floors)
                    .Where(r => r.ProjectId == projectId && r.ReportDate < date).OrderByDescending(r => r.ReportDate).FirstOrDefaultAsync(ct))?.Floors ?? [])
                .Select(f => new SiteProgressFloor
                {
                    Floor = f.Floor, Frames = f.Frames, Glass = f.Glass, Shutters = f.Shutters, Alignment = f.Alignment,
                    Completion = f.Completion, WirStatus = f.WirStatus, Remarks = f.Remarks, IsLocked = f.IsLocked,
                }).ToList();
            // An empty report is only for removing the last floor; with nothing to remove, or no list sent, it is a mistake.
            if (floors.Count == 0 && (request.Floors is null || before.Count == 0))
                return new(400, Errors: new() { ["floors"] = ["Add at least one floor."] });
            // Updating the glass installed is editing the report; setting apartments up (adding, removing, glass count, metres) is its own right,
            // because the metres decide what is invoiced.
            if (request.Apartments is not null && !actorUser.Can(Permissions.SiteProgress.Apartments) && ApartmentSetupChanged(apartmentsBefore, request.Apartments))
                return new(403, Message: "Updating the glass installed is allowed, but adding or removing apartments and changing their glass count or metres needs the \"Set up apartments\" right.");
            var canLock = actorUser.Can(Permissions.SiteProgress.Lock);
            if (!canLock)
            {
                foreach (var locked in before.Where(f => f.IsLocked))
                {
                    var sent = floors.Cast<SiteProgressFloorRequest>().FirstOrDefault(f => string.Equals(Clean(f.Floor), locked.Floor, StringComparison.OrdinalIgnoreCase));
                    if (sent is null || Clean(sent.Floor) != locked.Floor || sent.Frames != locked.Frames || sent.Glass != locked.Glass || sent.Shutters != locked.Shutters
                        || sent.Alignment != locked.Alignment || sent.Completion != locked.Completion || sent.WirStatus != locked.WirStatus || Clean(sent.Remarks) != locked.Remarks)
                        return new(409, Message: $"The floor \"{locked.Floor}\" is locked. Ask a manager to unlock it before changing it.");
                    if (request.Apartments is not null && ApartmentsOf(locked.Floor, apartmentsBefore) != ApartmentsOf(locked.Floor, request.Apartments.Where(a => a is not null)
                            .Select(a => new SiteProgressApartmentResponse(Clean(a!.Floor), Clean(a.Apartment), a.GlassTotal ?? 0, a.GlassInstalled ?? 0, a.Metres ?? 0))))
                        return new(409, Message: $"The floor \"{locked.Floor}\" is locked. Ask a manager to unlock it before changing its apartments.");
                }
            }
            bool LockFor(SiteProgressFloorRequest f)
            {
                var was = before.FirstOrDefault(x => string.Equals(x.Floor, Clean(f.Floor), StringComparison.OrdinalIgnoreCase))?.IsLocked ?? false;
                return canLock ? f.IsLocked ?? was : was;
            }

            if (report is null)
            {
                if (!project.IsActive) return new(409, Message: "This project is inactive. Reactivate it to add reports.");
                report = new SiteProgressReport { ProjectId = projectId, ReportDate = date };
                db.SiteProgressReports.Add(report);
            }
            else
            {
                // Replace the floors in two steps so a renamed floor never collides with the unique (report, floor) index.
                db.SiteProgressFloors.RemoveRange(report.Floors);
                db.SiteProgressApartments.RemoveRange(report.Apartments);
                await db.SaveChangesAsync(ct);
                report.Floors.Clear();
                report.Apartments.Clear();
            }

            report.UpdatedBy = actor;
            report.UpdatedUtc = now;
            var order = 0;
            foreach (var f in floors.Cast<SiteProgressFloorRequest>())
            {
                report.Floors.Add(new SiteProgressFloor
                {
                    SortOrder = order++, Floor = Clean(f.Floor), Frames = f.Frames!.Value, Glass = f.Glass!.Value,
                    Shutters = f.Shutters!.Value, Alignment = f.Alignment!, Completion = f.Completion!, WirStatus = f.WirStatus!, Remarks = Clean(f.Remarks), IsLocked = LockFor(f),
                });
            }
            // Apartments sent are saved as sent; with none sent, the ones already there stay, except on floors that are gone.
            var floorNames = floors.Cast<SiteProgressFloorRequest>().Select(f => Clean(f.Floor)).ToHashSet(StringComparer.OrdinalIgnoreCase);
            var apartments = request.Apartments is not null
                ? request.Apartments.Cast<SiteProgressApartmentRequest>()
                    .Select(a => new SiteProgressApartmentResponse(Clean(a.Floor), Clean(a.Apartment), a.GlassTotal!.Value, a.GlassInstalled!.Value, decimal.Round(a.Metres ?? 0, 3))).ToList()
                : apartmentsBefore.Where(a => floorNames.Contains(a.Floor)).ToList();
            var apartmentOrder = 0;
            foreach (var a in apartments)
                report.Apartments.Add(new SiteProgressApartment
                {
                    SortOrder = apartmentOrder++, Floor = a.Floor, Apartment = a.Apartment, GlassTotal = a.GlassTotal, GlassInstalled = a.GlassInstalled, Metres = a.Metres,
                });
            audit.Write("SiteProgressSaved", entityType: nameof(SiteProgressReport), entityId: $"{projectId}/{Label(date)}",
                details: new { project = project.Name, date = Label(date), floors = floors.Count, apartments = apartments.Count, locked = floors.Cast<SiteProgressFloorRequest>().Count(LockFor) });
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
        }
        catch (DbUpdateException)
        {
            return new(409, Message: "The report changed while you were saving. Reload and try again.");
        }
        return new(200, await BuildAsync(project, date, ct));
    }

    public async Task<SiteProgressResult> DeleteAsync(int projectId, string? dateText, CancellationToken ct)
    {
        if (!TryDate(dateText, out var date, out var errors)) return new(400, Errors: errors);
        var report = await db.SiteProgressReports.Include(r => r.Project).Include(r => r.Floors)
            .SingleOrDefaultAsync(r => r.ProjectId == projectId && r.ReportDate == date, ct);
        if (report is null) return new(404);
        audit.Write("SiteProgressDeleted", entityType: nameof(SiteProgressReport), entityId: $"{projectId}/{Label(date)}",
            details: new { project = report.Project.Name, date = Label(date), floors = report.Floors.Count });
        db.SiteProgressReports.Remove(report);
        await db.SaveChangesAsync(ct);
        return new(204);
    }

    /// <summary>The report as comma-separated text (UTF-8 with a byte-order mark so Excel opens it correctly).</summary>
    public async Task<SiteProgressResult> CsvAsync(int projectId, string? dateText, CancellationToken ct)
    {
        var result = await GetAsync(projectId, dateText, ct);
        if (result.StatusCode != 200) return result;
        var report = (SiteProgressResponse)result.Body!;
        if (!report.Exists) return new(404, Message: "There is no saved report for this date.");
        var csv = new StringBuilder();
        Row(csv, "Site progress report - current status");
        Row(csv, "Project", report.ProjectName);
        Row(csv, "Report date", report.Date);
        Row(csv, "Last saved by", report.UpdatedBy ?? "");
        Row(csv);
        Row(csv, "Floor", "Aluminium Frames", "Fixed Glass", "Shutters", "Alignment Status", "Completion Status", "WIR Status", "Site Remarks");
        foreach (var f in report.Floors)
            Row(csv, f.Floor, f.Frames, f.Glass, f.Shutters, AlignmentLabel(f.Alignment), CompletionLabel(f.Completion), WirLabel(f.WirStatus), f.Remarks);
        var k = report.Kpis;
        Row(csv, "TOTAL", k.TotalFrames, k.TotalGlass, k.TotalShutters, $"{k.AlignmentComplete} of {report.Floors.Count} aligned",
            $"{k.CompletedFloors} of {report.Floors.Count} completed", $"{k.ApprovedWir} of {report.Floors.Count} approved", $"Handover ready {k.HandoverReadyPercent}%");
        return new(200, CsvFile(csv, $"SiteProgress_{FileStem(report.ProjectName)}_{report.Date}.csv"));
    }

    /// <summary>The month's history as comma-separated text: the totals, a row per saved day, then a row per changed floor.</summary>
    public async Task<SiteProgressResult> HistoryCsvAsync(int projectId, string? month, CancellationToken ct)
    {
        var (result, history, name) = await MonthForExportAsync(projectId, month, ct);
        if (history is null) return result;
        var csv = new StringBuilder();
        Row(csv, "Site progress report - daily and monthly");
        Row(csv, "Project", name);
        Row(csv, "Month", history.Month);
        Row(csv);
        Row(csv, "Done this month", "Aluminium Frames", "Fixed Glass", "Shutters", "Floors Completed", "WIR Approved");
        var t = history.Totals;
        Row(csv, "Total", t.Frames, t.Glass, t.Shutters, t.CompletedFloors, t.ApprovedWir);
        Row(csv);
        Row(csv, "Day by day");
        Row(csv, "Date", "Aluminium Frames", "Fixed Glass", "Shutters", "Floors Completed", "WIR Approved", "Saved by", "Note");
        var oldestFirst = history.Days.Reverse().ToList();
        foreach (var d in oldestFirst)
            Row(csv, d.Date, d.Change.Frames, d.Change.Glass, d.Change.Shutters, d.Change.CompletedFloors, d.Change.ApprovedWir, d.UpdatedBy,
                d.IsOpening ? $"First report (starting figures: {d.Kpis.TotalFrames} frames, {d.Kpis.TotalGlass} glass, {d.Kpis.TotalShutters} shutters)"
                    : d.Floors.Count == 0 ? "Saved with no change" : "");
        Row(csv);
        Row(csv, "Floor changes");
        Row(csv, "Date", "Floor", "Aluminium Frames", "Fixed Glass", "Shutters", "New Alignment", "New Completion", "New WIR Status", "Remark");
        foreach (var d in oldestFirst)
            foreach (var f in d.Floors)
                Row(csv, d.Date, f.Floor, f.Frames, f.Glass, f.Shutters,
                    f.Alignment is null ? "" : AlignmentLabel(f.Alignment), f.Completion is null ? "" : CompletionLabel(f.Completion),
                    f.WirStatus is null ? "" : WirLabel(f.WirStatus),
                    f.Added ? "Floor added" : f.Removed ? "Floor removed" : f.RemarksChanged ? "Site note updated" : "");
        return new(200, CsvFile(csv, $"SiteProgress_{FileStem(name)}_{history.Month}.csv"));
    }

    public async Task<SiteProgressResult> HistoryPdfAsync(int projectId, string? month, SiteProgressPdf pdf, CancellationToken ct)
    {
        var (result, history, name) = await MonthForExportAsync(projectId, month, ct);
        if (history is null) return result;
        var bytes = pdf.GenerateMonth(history, name, await CompanyAsync(ct));
        return new(200, new SiteProgressFile(bytes, $"SiteProgress_{FileStem(name)}_{history.Month}.pdf", AttendanceExportService.PdfType));
    }

    private async Task<(SiteProgressResult Result, SiteProgressHistoryResponse? History, string ProjectName)> MonthForExportAsync(int projectId, string? month, CancellationToken ct)
    {
        var result = await HistoryAsync(projectId, month, ct);
        if (result.StatusCode != 200) return (result, null, "");
        var history = (SiteProgressHistoryResponse)result.Body!;
        if (history.Days.Count == 0) return (new(404, Message: "No report was saved in this month."), null, "");
        var name = await db.SiteProjects.AsNoTracking().Where(p => p.Id == projectId).Select(p => p.Name).SingleAsync(ct);
        return (result, history, name);
    }

    private async Task<PayrollCompany> CompanyAsync(CancellationToken ct)
    {
        var s = await db.PayrollSettings.AsNoTracking().SingleAsync(x => x.Id == PayrollSettings.SingletonId, ct);
        return new PayrollCompany(s.CompanyName, s.Tagline, s.ContactEmail, s.PreparedByLabel, s.ApprovedByLabel);
    }

    /// <summary>Numbers go in as numbers so spreadsheets can add them; text is quoted and made safe.</summary>
    private static void Row(StringBuilder csv, params object[] cells) =>
        csv.Append(string.Join(',', cells.Select(c => c is int n ? n.ToString(CultureInfo.InvariantCulture) : Csv((string)c)))).Append("\r\n");

    private static SiteProgressFile CsvFile(StringBuilder csv, string fileName) =>
        new(Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(csv.ToString())).ToArray(), fileName, "text/csv");

    public async Task<SiteProgressResult> PdfAsync(int projectId, string? dateText, SiteProgressPdf pdf, CancellationToken ct)
    {
        var result = await GetAsync(projectId, dateText, ct);
        if (result.StatusCode != 200) return result;
        var report = (SiteProgressResponse)result.Body!;
        if (!report.Exists) return new(404, Message: "There is no saved report for this date.");
        var bytes = pdf.Generate(report, await CompanyAsync(ct));
        return new(200, new SiteProgressFile(bytes, $"SiteProgress_{FileStem(report.ProjectName)}_{report.Date}.pdf", AttendanceExportService.PdfType));
    }

    // --- helpers ------------------------------------------------------------------------------------------------

    private async Task<SiteProgressResponse> BuildAsync(SiteProject project, DateOnly date, CancellationToken ct)
    {
        var report = await db.SiteProgressReports.AsNoTracking().Include(r => r.Floors).Include(r => r.Apartments)
            .SingleOrDefaultAsync(r => r.ProjectId == project.Id && r.ReportDate == date, ct);
        string? copiedFrom = null;
        if (report is null)
        {
            report = await db.SiteProgressReports.AsNoTracking().Include(r => r.Floors).Include(r => r.Apartments)
                .Where(r => r.ProjectId == project.Id && r.ReportDate < date).OrderByDescending(r => r.ReportDate).FirstOrDefaultAsync(ct);
            if (report is not null) copiedFrom = Label(report.ReportDate);
            var starting = (report?.Floors ?? []).OrderBy(f => f.SortOrder).Select(ToResponse).ToList();
            return new(project.Id, project.Name, Label(date), false, copiedFrom, null, null, starting, Compute(starting), ApartmentsOf(report));
        }
        var floors = report.Floors.OrderBy(f => f.SortOrder).Select(ToResponse).ToList();
        return new(project.Id, project.Name, Label(date), true, null, report.UpdatedBy, DateTime.SpecifyKind(report.UpdatedUtc, DateTimeKind.Utc), floors, Compute(floors), ApartmentsOf(report));
    }

    private static List<SiteProgressApartmentResponse> ApartmentsOf(SiteProgressReport? report) =>
        (report?.Apartments ?? []).OrderBy(a => a.SortOrder).Select(a => new SiteProgressApartmentResponse(a.Floor, a.Apartment, a.GlassTotal, a.GlassInstalled, a.Metres)).ToList();

    /// <summary>A floor's apartments as one comparable text, to tell whether a locked floor's apartments were touched.</summary>
    private static string ApartmentsOf(string floor, IEnumerable<SiteProgressApartmentResponse> apartments) =>
        string.Join("|", apartments.Where(a => string.Equals(a.Floor, floor, StringComparison.OrdinalIgnoreCase))
            .OrderBy(a => a.Apartment, StringComparer.OrdinalIgnoreCase)
            .Select(a => string.Create(CultureInfo.InvariantCulture, $"{a.Apartment}/{a.GlassTotal}/{a.GlassInstalled}/{a.Metres:0.###}")));

    /// <summary>True when the apartments sent differ from those saved in anything but the glass installed.</summary>
    private static bool ApartmentSetupChanged(IReadOnlyList<SiteProgressApartmentResponse> saved, List<SiteProgressApartmentRequest?> sent)
    {
        static string Key(string? floor, string? apartment) => $"{Clean(floor).ToLowerInvariant()}|{Clean(apartment).ToLowerInvariant()}";
        var before = saved.ToDictionary(a => Key(a.Floor, a.Apartment), a => (a.GlassTotal, Metres: decimal.Round(a.Metres, 3)));
        var after = new Dictionary<string, (int GlassTotal, decimal Metres)>();
        foreach (var a in sent.Where(a => a is not null))
            after[Key(a!.Floor, a.Apartment)] = (a.GlassTotal ?? 0, decimal.Round(a.Metres ?? 0, 3));
        return before.Count != after.Count || before.Any(b => !after.TryGetValue(b.Key, out var now) || now != b.Value);
    }

    private static SiteProgressFloorResponse ToResponse(SiteProgressFloor f) => new(f.Floor, f.Frames, f.Glass, f.Shutters, f.Alignment, f.Completion, f.WirStatus, f.Remarks, f.IsLocked);

    /// <summary>
    /// Approved WIR is Approved or Approved with Comments; Rejected stands alone; every other status is still pending.
    /// A floor is handover ready when it is Completed and its WIR is approved.
    /// </summary>
    public static SiteProgressKpis Compute(IEnumerable<SiteProgressFloorResponse> floors)
    {
        int frames = 0, glass = 0, shutters = 0, completed = 0, none = 0, pending = 0, approved = 0, rejected = 0;
        int alignNot = 0, alignUnder = 0, alignDone = 0, ready = 0, total = 0;
        foreach (var f in floors)
        {
            total++;
            frames += f.Frames;
            glass += f.Glass;
            shutters += f.Shutters;
            if (f.Completion == CompletionValues.Completed) completed++;
            if (f.Frames == 0 && f.Glass == 0 && f.Shutters == 0) none++;
            var isApproved = f.WirStatus is WirStatuses.Approved or WirStatuses.ApprovedWithComments;
            if (isApproved) approved++;
            else if (f.WirStatus == WirStatuses.Rejected) rejected++;
            else pending++;
            if (isApproved && f.Completion == CompletionValues.Completed) ready++;
            switch (f.Alignment)
            {
                case AlignmentStatuses.Complete: alignDone++; break;
                case AlignmentStatuses.UnderProcess: alignUnder++; break;
                default: alignNot++; break;
            }
        }
        var percent = total == 0 ? 0 : (int)Math.Round(ready * 100m / total, 0, MidpointRounding.AwayFromZero);
        return new(frames, glass, shutters, completed, none, pending, approved, rejected, alignNot, alignUnder, alignDone, percent);
    }

    private static Dictionary<string, string[]> ValidateFloors(List<SiteProgressFloorRequest?> floors)
    {
        var errors = new Dictionary<string, string[]>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i < floors.Count; i++)
        {
            var f = floors[i];
            var p = $"floors[{i}]";
            if (f is null) { errors[p] = ["Floor details are missing."]; continue; }
            var name = Clean(f.Floor);
            if (name.Length == 0) errors[$"{p}.floor"] = ["Enter the floor name."];
            else if (name.Length > MaxFloorLength) errors[$"{p}.floor"] = [$"Floor name must be {MaxFloorLength} characters or fewer."];
            else if (!seen.Add(name)) errors[$"{p}.floor"] = [$"The floor \"{name}\" appears more than once."];
            if (f.Frames is null or < 0 or > MaxCount) errors[$"{p}.frames"] = ["Enter the frames installed as a whole number of 0 or more."];
            if (f.Glass is null or < 0 or > MaxCount) errors[$"{p}.glass"] = ["Enter the fixed glass installed as a whole number of 0 or more."];
            if (f.Shutters is null or < 0 or > MaxCount) errors[$"{p}.shutters"] = ["Enter the shutters finished as a whole number of 0 or more."];
            if (f.Alignment is null || !AlignmentStatuses.All.Contains(f.Alignment)) errors[$"{p}.alignment"] = ["Choose an alignment status."];
            if (f.Completion is null || !CompletionValues.All.Contains(f.Completion)) errors[$"{p}.completion"] = ["Choose a completion status."];
            if (f.WirStatus is null || !WirStatuses.All.Contains(f.WirStatus)) errors[$"{p}.wirStatus"] = ["Choose a WIR status."];
            if (Clean(f.Remarks).Length > MaxRemarksLength) errors[$"{p}.remarks"] = [$"Remarks must be {MaxRemarksLength} characters or fewer."];
        }
        return errors;
    }

    public const int MaxApartmentLength = 20;
    public const int MaxApartments = 2000;
    public const decimal MaxMetres = 99_999.999m;

    private static Dictionary<string, string[]> ValidateApartments(List<SiteProgressApartmentRequest?> apartments, List<SiteProgressFloorRequest?> floors)
    {
        var errors = new Dictionary<string, string[]>();
        if (apartments.Count > MaxApartments) { errors["apartments"] = [$"A report can list at most {MaxApartments} apartments."]; return errors; }
        var floorNames = floors.Where(f => f is not null).Select(f => Clean(f!.Floor)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i < apartments.Count; i++)
        {
            var a = apartments[i];
            var p = $"apartments[{i}]";
            if (a is null) { errors[p] = ["Apartment details are missing."]; continue; }
            var floor = Clean(a.Floor);
            var name = Clean(a.Apartment);
            if (!floorNames.Contains(floor)) errors[$"{p}.floor"] = [$"Add the floor \"{floor}\" to the report before adding apartments to it."];
            if (name.Length == 0) errors[$"{p}.apartment"] = ["Enter the apartment number."];
            else if (name.Length > MaxApartmentLength) errors[$"{p}.apartment"] = [$"The apartment number must be {MaxApartmentLength} characters or fewer."];
            else if (!seen.Add(floor + "\u0001" + name)) errors[$"{p}.apartment"] = [$"Apartment \"{name}\" is listed twice on floor {floor}."];
            if (a.GlassTotal is null or < 1 or > 99_999) errors[$"{p}.glassTotal"] = ["Enter how many glass panels the apartment has, 1 or more."];
            if (a.GlassInstalled is null or < 0 || (a.GlassTotal is { } total && a.GlassInstalled > total))
                errors[$"{p}.glassInstalled"] = ["Installed glass can't be negative or more than the apartment's glass."];
            if (a.Metres is null or < 0 or > MaxMetres || decimal.Round(a.Metres.Value, 3) != a.Metres)
                errors[$"{p}.metres"] = ["Enter the running metres, with at most 3 decimal places."];
        }
        return errors;
    }

    private DateOnly Today() => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(time.GetUtcNow(), CompanyTimeZone).DateTime);

    /// <summary>Parses yyyy-MM-dd and refuses future dates (Dubai time).</summary>
    private bool TryDate(string? text, out DateOnly date, out Dictionary<string, string[]> errors)
    {
        errors = [];
        if (!DateOnly.TryParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out date))
        {
            errors["date"] = ["Choose a date in YYYY-MM-DD format."];
            return false;
        }
        if (date > Today())
        {
            errors["date"] = ["The report date cannot be in the future."];
            return false;
        }
        return true;
    }

    public static string Label(DateOnly d) => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    private static string Clean(string? value) => (value ?? "").Trim();
    private static string FileStem(string name) => System.Text.RegularExpressions.Regex.Replace(name.Trim(), "[^A-Za-z0-9-]+", "_").Trim('_');

    private static string Csv(string value)
    {
        // A leading = + - @ would be run as a formula by spreadsheets, so it is neutralised.
        if (value.Length > 0 && "=+-@\t\r".Contains(value[0])) value = "'" + value;
        return "\"" + value.Replace("\"", "\"\"") + "\"";
    }

    public static string CompletionLabel(string value) => value switch
    {
        CompletionValues.Completed => "Completed",
        CompletionValues.InProgress => "In Progress",
        _ => "Not Started",
    };

    public static string WirLabel(string value) => value switch
    {
        WirStatuses.Approved => "Approved",
        WirStatuses.ApprovedWithComments => "Approved with Comments",
        WirStatuses.Submitted => "Inspection Submitted",
        WirStatuses.Rejected => "Rejected",
        WirStatuses.AlignmentNotComplete => "WIR: Alignment Not Complete",
        WirStatuses.AlignmentUnderProcess => "WIR: Alignment Under Process",
        WirStatuses.AlignmentComplete => "WIR: Alignment Complete",
        _ => "Not Submitted",
    };

    public static string AlignmentLabel(string value) => value switch
    {
        AlignmentStatuses.Complete => "Alignment Complete",
        AlignmentStatuses.UnderProcess => "Alignment Under Process",
        _ => "Alignment Not Complete",
    };

    private static Dictionary<string, string[]> ValidateName(string name)
    {
        var errors = new Dictionary<string, string[]>();
        if (name.Length == 0) errors["name"] = ["Enter the project name."];
        else if (name.Length > MaxNameLength) errors["name"] = [$"Project name must be {MaxNameLength} characters or fewer."];
        return errors;
    }

    private static SiteProgressResult DuplicateName() => new(400, Errors: new() { ["name"] = ["A project with this name already exists."] });
}

public sealed record SiteProgressFile(byte[] Bytes, string FileName, string ContentType);
