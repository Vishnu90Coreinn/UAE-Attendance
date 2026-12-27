using System.Globalization;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data;
using HrPayroll.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Net.Http.Headers;

namespace HrPayroll.Api.Controllers;

public sealed record BackupListResponse(string Folder, bool FolderExists, IReadOnlyList<BackupFile> Files);
public sealed record BackupLinkResponse(string Url);

/// <summary>
/// Backups hold everything, pay and passwords included, so only an Administrator may list or fetch them. The download
/// itself is a plain link the browser can resume: the Administrator first asks for it, and gets a cookie good for that
/// one file for a short while.
/// </summary>
[ApiController]
[Route("api/backups")]
public sealed class BackupsController(BackupStore store, BackupTicket tickets, AppDbContext db, IAuditLogger audit) : ControllerBase
{
    [HttpGet]
    [Authorize(Roles = Roles.Administrator)]
    public ActionResult<BackupListResponse> List() => new BackupListResponse(store.Folder, store.FolderExists, store.List());

    [HttpPost("{name}/link")]
    [Authorize(Roles = Roles.Administrator)]
    public async Task<ActionResult<BackupLinkResponse>> Link(string name, CancellationToken ct)
    {
        if (store.Find(name) is not { } file) return Problem(statusCode: 404, title: "That backup is not available.");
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
        if (store.Find(name) is not { } file) return Problem(statusCode: 404, title: "That backup is not available.");

        Response.Headers.CacheControl = "no-store";
        var tag = new EntityTagHeaderValue($"\"{file.Length:x}-{file.LastWriteTimeUtc.Ticks:x}\"");
        // Range support is what lets an interrupted download carry on; the tag stops it joining two different files.
        return PhysicalFile(file.FullName, "application/octet-stream", file.Name, file.LastWriteTimeUtc, tag, enableRangeProcessing: true);
    }
}
