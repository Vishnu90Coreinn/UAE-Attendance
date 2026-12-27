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

public sealed record BackupListResponse(string Folder, bool FolderExists, IReadOnlyList<BackupFile> Files, string DefaultFolder, BackupRun? Run);
public sealed record BackupFolderRequest(string? Folder);
public sealed record BackupLinkResponse(string Url);

/// <summary>
/// Backups hold everything, pay and passwords included, so only an Administrator may list or fetch them. The download
/// itself is a plain link the browser can resume: the Administrator first asks for it, and gets a cookie good for that
/// one file for a short while.
/// </summary>
[ApiController]
[Route("api/backups")]
public sealed class BackupsController(BackupStore store, BackupRunner runner, BackupTicket tickets, AppDbContext db, IAuditLogger audit) : ControllerBase
{
    [HttpGet]
    [Authorize(Roles = Roles.Administrator)]
    public async Task<ActionResult<BackupListResponse>> List(CancellationToken ct) => await ListingAsync(ct);

    private async Task<BackupListResponse> ListingAsync(CancellationToken ct)
    {
        var folder = await store.FolderAsync(db, ct);
        // The run is read first: one that has just finished is then already in the list of files.
        var run = runner.Latest;
        return new(folder, Directory.Exists(folder), store.List(folder), store.DefaultFolder, run);
    }

    /// <summary>Starts a backup of the database and receipts. It carries on by itself; the list says how it went.</summary>
    [HttpPost("run")]
    [Authorize(Roles = Roles.Administrator)]
    public async Task<ActionResult<BackupListResponse>> Run(CancellationToken ct)
    {
        var folder = await store.FolderAsync(db, ct);
        if (!runner.Start(folder, User.Identity!.Name!)) return Problem(statusCode: 409, title: "A backup is already running.");
        return Accepted(await ListingAsync(ct));
    }

    /// <summary>Changes where backups are kept; a blank folder goes back to the default. Files already made stay where they are.</summary>
    [HttpPut("folder")]
    [Authorize(Roles = Roles.Administrator)]
    public async Task<ActionResult<BackupListResponse>> SetFolder(BackupFolderRequest request, CancellationToken ct)
    {
        if (runner.Latest is { Running: true }) return Problem(statusCode: 409, title: "Wait for the backup to finish.");
        string? folder = null;
        if (!string.IsNullOrWhiteSpace(request.Folder))
        {
            (folder, var error) = store.Prepare(request.Folder);
            if (error is not null) return ValidationProblem(new ValidationProblemDetails(new Dictionary<string, string[]> { ["folder"] = [error] }));
        }
        var settings = await db.BackupSettings.SingleOrDefaultAsync(s => s.Id == BackupSettings.SingletonId, ct);
        if (settings is null) db.BackupSettings.Add(settings = new BackupSettings { Id = BackupSettings.SingletonId });
        audit.Write("BackupFolderChanged", details: new { from = settings.Folder, to = folder });
        settings.Folder = folder;
        await db.SaveChangesAsync(ct);
        return await ListingAsync(ct);
    }

    [HttpPost("{name}/link")]
    [Authorize(Roles = Roles.Administrator)]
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
            && !u.MustChangePassword && u.Role == Roles.Administrator, ct);
        if (!allowed) return Unauthorized();
        if (store.Find(await store.FolderAsync(db, ct), name) is not { } file) return Problem(statusCode: 404, title: "That backup is not available.");

        Response.Headers.CacheControl = "no-store";
        var tag = new EntityTagHeaderValue($"\"{file.Length:x}-{file.LastWriteTimeUtc.Ticks:x}\"");
        // Range support is what lets an interrupted download carry on; the tag stops it joining two different files.
        return PhysicalFile(file.FullName, "application/octet-stream", file.Name, file.LastWriteTimeUtc, tag, enableRangeProcessing: true);
    }
}
