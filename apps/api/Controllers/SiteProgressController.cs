using HrPayroll.Api.Auth;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services;
using HrPayroll.Api.Services.Push;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace HrPayroll.Api.Controllers;

/// <summary>Projects: a Manager or the Administrator maintains them; everyone signed in can read them.</summary>
[ApiController]
[Route("api/site-projects")]
public sealed class SiteProjectsController(SiteProgressService progress) : ControllerBase
{
    [HttpGet]
    [RequirePermission(Permissions.SiteProgress.View)]
    public async Task<IActionResult> List([FromQuery] bool includeInactive, CancellationToken ct) =>
        Ok(await progress.ListProjectsAsync(includeInactive, ct));

    [HttpPost]
    [RequirePermission(Permissions.SiteProgress.Projects)]
    public async Task<IActionResult> Create(SiteProjectRequest request, CancellationToken ct) =>
        SiteProgressController.Map(this, await progress.CreateProjectAsync(request, ct));

    [HttpPut("{id:int}")]
    [RequirePermission(Permissions.SiteProgress.Projects)]
    public async Task<IActionResult> Update(int id, SiteProjectRequest request, CancellationToken ct) =>
        SiteProgressController.Map(this, await progress.UpdateProjectAsync(id, request, ct));

    [HttpDelete("{id:int}")]
    [RequirePermission(Permissions.SiteProgress.Delete)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct) =>
        SiteProgressController.Map(this, await progress.DeleteProjectAsync(id, ct));
}

/// <summary>Daily progress reports. Supervisors and above enter them; HR and the rest read, print and export.</summary>
[ApiController]
[Route("api/site-progress")]
public sealed class SiteProgressController(SiteProgressService progress, SiteProgressPdf pdf, IPushNotifier push) : ControllerBase
{
    [HttpGet("{projectId:int}/dates")]
    [RequirePermission(Permissions.SiteProgress.View)]
    public async Task<IActionResult> Dates(int projectId, CancellationToken ct) => Map(this, await progress.DatesAsync(projectId, ct));

    /// <summary>What was recorded on each day of a month (yyyy-MM; the current month when omitted).</summary>
    [HttpGet("{projectId:int}/history")]
    [RequirePermission(Permissions.SiteProgress.View)]
    public async Task<IActionResult> History(int projectId, [FromQuery] string? month, CancellationToken ct) =>
        Map(this, await progress.HistoryAsync(projectId, month, ct));

    [HttpGet("{projectId:int}")]
    [RequirePermission(Permissions.SiteProgress.View)]
    public async Task<IActionResult> Get(int projectId, [FromQuery] string? date, CancellationToken ct) =>
        Map(this, await progress.GetAsync(projectId, date, ct));

    /// <summary>Updates the live report (today's snapshot). Earlier days stay as they were saved.</summary>
    [HttpPut("{projectId:int}")]
    [RequirePermission(Permissions.SiteProgress.Edit)]
    public async Task<IActionResult> SaveLive(int projectId, [FromBody] SiteProgressSaveRequest? request, CancellationToken ct) =>
        await SaveAndNotify(await progress.SaveAsync(projectId, null, request ?? new(null), ct), ct);

    [HttpPut("{projectId:int}/{date}")]
    [RequirePermission(Permissions.SiteProgress.Edit)]
    public async Task<IActionResult> Save(int projectId, string date, [FromBody] SiteProgressSaveRequest? request, CancellationToken ct) =>
        await SaveAndNotify(await progress.SaveAsync(projectId, date, request ?? new(null), ct), ct);

    /// <summary>A supervisor updating a daily report tells the managers there is a new update to look at.</summary>
    private async Task<IActionResult> SaveAndNotify(SiteProgressResult result, CancellationToken ct)
    {
        if (result is { StatusCode: 200, Body: SiteProgressResponse report } && !User.Can(Permissions.SiteProgress.Lock))
        {
            var id = int.TryParse(User.FindFirst("sub")?.Value ?? User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value, out var n) ? n : (int?)null;
            await push.NotifyPermissionAsync(Permissions.SiteProgress.Lock,
                new("Site progress updated", $"{User.Identity?.Name} updated the daily progress for {report.ProjectName} ({report.Date}).", "/progress"), id, ct);
        }
        return Map(this, result);
    }

    [HttpDelete("{projectId:int}/{date}")]
    [RequirePermission(Permissions.SiteProgress.Delete)]
    public async Task<IActionResult> Delete(int projectId, string date, CancellationToken ct) =>
        Map(this, await progress.DeleteAsync(projectId, date, ct));

    [HttpGet("{projectId:int}/csv")]
    [RequirePermission(Permissions.SiteProgress.Export)]
    public async Task<IActionResult> Csv(int projectId, [FromQuery] string? date, CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        return Map(this, await progress.CsvAsync(projectId, date, ct));
    }

    [HttpGet("{projectId:int}/pdf")]
    [RequirePermission(Permissions.SiteProgress.Export)]
    public async Task<IActionResult> Pdf(int projectId, [FromQuery] string? date, CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        try
        {
            return Map(this, await progress.PdfAsync(projectId, date, pdf, ct));
        }
        catch (PdfTextNotSupportedException)
        {
            return Problem(statusCode: 422, title: "The PDF supports English text. Update names that use other scripts.");
        }
    }

    [HttpGet("{projectId:int}/history/csv")]
    [RequirePermission(Permissions.SiteProgress.Export)]
    public async Task<IActionResult> HistoryCsv(int projectId, [FromQuery] string? month, CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        return Map(this, await progress.HistoryCsvAsync(projectId, month, ct));
    }

    [HttpGet("{projectId:int}/history/pdf")]
    [RequirePermission(Permissions.SiteProgress.Export)]
    public async Task<IActionResult> HistoryPdf(int projectId, [FromQuery] string? month, CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        try
        {
            return Map(this, await progress.HistoryPdfAsync(projectId, month, pdf, ct));
        }
        catch (PdfTextNotSupportedException)
        {
            return Problem(statusCode: 422, title: "The PDF supports English text. Update names that use other scripts.");
        }
    }

    internal static IActionResult Map(ControllerBase c, SiteProgressResult r) => r.StatusCode switch
    {
        200 when r.Body is SiteProgressFile f => c.File(f.Bytes, f.ContentType, f.FileName),
        200 => c.Ok(r.Body),
        201 => c.StatusCode(201, r.Body),
        204 => c.NoContent(),
        400 => c.ValidationProblem(new ValidationProblemDetails(r.Errors!)),
        403 => c.Problem(statusCode: 403, title: r.Message ?? "You do not have permission to do this."),
        404 => c.Problem(statusCode: 404, title: r.Message ?? "Not found."),
        _ => c.Problem(statusCode: 409, title: r.Message ?? "The change conflicts with the current data. Reload and try again."),
    };
}
