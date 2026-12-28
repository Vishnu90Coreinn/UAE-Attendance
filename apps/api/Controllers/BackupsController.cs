using System.Globalization;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Net.Http.Headers;

namespace HrPayroll.Api.Controllers;

public sealed record BackupSettingsDto(string? Folder, bool ScheduleEnabled, string Frequency, int DayOfWeek, string Time, string Contents, int Keep);
public sealed record BackupLastRun(DateTime AtUtc, string? FileName, string? Error);
public sealed record BackupListResponse(string Folder, bool FolderExists, IReadOnlyList<BackupFile> Files, string DefaultFolder, BackupRun? Run,
    BackupSettingsDto Settings, DateTime? NextRunUtc, BackupLastRun? LastScheduled);
public sealed record BackupStartRequest(string? Contents);
public sealed record BackupLinkResponse(string Url);

/// <summary>
/// Backups hold everything, pay and passwords included, so only an Administrator or a Manager may list, make or fetch
/// them, and only an Administrator says when and where they are made. The download itself is a plain link the browser can
/// resume: the person first asks for it, and gets a cookie good for that one file for a short while.
/// </summary>
[ApiController]
[Route("api/backups")]
public sealed class BackupsController(BackupStore store, BackupRunner runner, BackupTicket tickets, AppDbContext db, IAuditLogger audit, TimeProvider time) : ControllerBase
{
    [HttpGet]
    [Authorize(Roles = AdministratorOrManager)]
    public async Task<ActionResult<BackupListResponse>> List(CancellationToken ct) => await ListingAsync(ct);

    private async Task<BackupListResponse> ListingAsync(CancellationToken ct)
    {
        var settings = await store.SettingsAsync(db, ct);
        var folder = store.FolderOf(settings);
        // The run is read first: one that has just finished is then already in the list of files.
        var run = runner.Latest;
        return new(folder, Directory.Exists(folder), store.List(folder), store.DefaultFolder, run,
            new(settings.Folder, settings.ScheduleEnabled, settings.Frequency, settings.DayOfWeek, settings.Time.ToString("HH:mm", CultureInfo.InvariantCulture), settings.Contents, settings.Keep),
            settings.ScheduleEnabled ? BackupScheduler.NextDue(settings, time.GetUtcNow().UtcDateTime) : null,
            settings.LastRunUtc is { } at ? new(DateTime.SpecifyKind(at, DateTimeKind.Utc), settings.LastRunFile, settings.LastRunError) : null);
    }

    /// <summary>Starts a backup now. It carries on by itself; the list says how it went.</summary>
    [HttpPost("run")]
    [Authorize(Roles = AdministratorOrManager)]
    public async Task<ActionResult<BackupListResponse>> Run(BackupStartRequest request, CancellationToken ct)
    {
        var contents = request.Contents ?? BackupContents.Full;
        if (!BackupContents.All.Contains(contents)) return Invalid("contents", "Choose what to back up.");
        var folder = await store.FolderAsync(db, ct);
        if (!runner.Start(folder, contents, User.Identity!.Name!)) return Problem(statusCode: 409, title: "A backup is already running.");
        return Accepted(await ListingAsync(ct));
    }

    /// <summary>The folder and the schedule. A blank folder goes back to the default; files already made stay where they are.</summary>
    [HttpPut("settings")]
    [Authorize(Roles = Roles.Administrator)]
    public async Task<ActionResult<BackupListResponse>> Save(BackupSettingsDto request, CancellationToken ct)
    {
        if (!BackupFrequencies.All.Contains(request.Frequency)) return Invalid("frequency", "Choose daily or weekly.");
        if (request.DayOfWeek is < 0 or > 6) return Invalid("dayOfWeek", "Choose a day.");
        if (!TimeOnly.TryParseExact(request.Time, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var at)) return Invalid("time", "Enter the time as hours and minutes.");
        if (!BackupContents.All.Contains(request.Contents)) return Invalid("contents", "Choose what to back up.");
        if (request.Keep is < 1 or > BackupSettings.MaxKeep) return Invalid("keep", $"Keep from 1 to {BackupSettings.MaxKeep} backups.");

        var settings = await db.BackupSettings.SingleOrDefaultAsync(s => s.Id == BackupSettings.SingletonId, ct);
        if (settings is null) db.BackupSettings.Add(settings = new BackupSettings { Id = BackupSettings.SingletonId });

        var folder = string.IsNullOrWhiteSpace(request.Folder) ? null : request.Folder.Trim();
        if (folder != settings.Folder && folder is not null)
        {
            if (runner.Latest is { Running: true }) return Problem(statusCode: 409, title: "Wait for the backup to finish before changing the folder.");
            (folder, var error) = store.Prepare(folder);
            if (error is not null) return Invalid("folder", error);
        }

        audit.Write("BackupSettingsChanged", details: new { folder, request.ScheduleEnabled, request.Frequency, request.DayOfWeek, request.Time, request.Contents, request.Keep });
        // A new time starts from now: it must not set off a backup for a time of day that has already gone by.
        var rescheduled = settings.ScheduledThroughUtc is null || settings.Time != at || settings.Frequency != request.Frequency
            || settings.DayOfWeek != request.DayOfWeek || settings.ScheduleEnabled != request.ScheduleEnabled;
        if (rescheduled) settings.ScheduledThroughUtc = time.GetUtcNow().UtcDateTime;
        (settings.Folder, settings.ScheduleEnabled, settings.Frequency, settings.DayOfWeek, settings.Time, settings.Contents, settings.Keep) =
            (folder, request.ScheduleEnabled, request.Frequency, request.DayOfWeek, at, request.Contents, request.Keep);
        await db.SaveChangesAsync(ct);
        return await ListingAsync(ct);
    }

    private const string AdministratorOrManager = Roles.Administrator + "," + Roles.Manager;

    private ActionResult Invalid(string field, string message) =>
        ValidationProblem(new ValidationProblemDetails(new Dictionary<string, string[]> { [field] = [message] }));

    [HttpPost("{name}/link")]
    [Authorize(Roles = AdministratorOrManager)]
    public async Task<ActionResult<BackupLinkResponse>> Link(string name, CancellationToken ct)
    {
        if (store.Find(await store.FolderAsync(db, ct), name) is not { } file) return Problem(statusCode: 404, title: "That backup is not available.");
        var userId = int.Parse(User.FindFirst("sub")!.Value, CultureInfo.InvariantCulture);
        var user = await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId, ct);
        audit.Write("BackupDownloadStarted", details: new { file = file.Name, size = file.Length });
        await db.SaveChangesAsync(ct);

        // The address does not end in the file's extension, which IIS request filtering may refuse.
        var path = $"{Request.PathBase}/api/backups/download/{Uri.EscapeDataString(file.Name)}/content";
        Response.Cookies.Append(BackupTicket.CookieName, tickets.Create(user, file.Name), new CookieOptions
        {
            HttpOnly = true, Secure = Request.IsHttps, SameSite = Microsoft.AspNetCore.Http.SameSiteMode.Strict, Path = path, MaxAge = BackupTicket.Lifetime,
        });
        return new BackupLinkResponse(path);
    }

    /// <summary>Anonymous only in that no sign-in token is sent: the cookie is checked, and so is the account behind it.</summary>
    [HttpGet("download/{name}/content")]
    [AllowAnonymous]
    public async Task<IActionResult> Download(string name, CancellationToken ct)
    {
        if (await tickets.ReadAsync(Request.Cookies[BackupTicket.CookieName], name) is not { } holder) return Unauthorized();
        var allowed = await db.Users.AnyAsync(u => u.Id == holder.UserId && u.SecurityStamp == holder.Stamp && u.IsActive
            && !u.MustChangePassword && (u.Role == Roles.Administrator || u.Role == Roles.Manager), ct);
        if (!allowed) return Unauthorized();
        if (store.Find(await store.FolderAsync(db, ct), name) is not { } file) return Problem(statusCode: 404, title: "That backup is not available.");

        Response.Headers.CacheControl = "no-store";
        var tag = new EntityTagHeaderValue($"\"{file.Length:x}-{file.LastWriteTimeUtc.Ticks:x}\"");
        // Range support is what lets an interrupted download carry on; the tag stops it joining two different files.
        return PhysicalFile(file.FullName, "application/octet-stream", file.Name, file.LastWriteTimeUtc, tag, enableRangeProcessing: true);
    }
}
