using HrPayroll.Api.Auth;
using HrPayroll.Api.Services;
using Microsoft.AspNetCore.Mvc;

namespace HrPayroll.Api.Controllers;

/// <summary>The audit log, read only. There is deliberately no way to change or remove a row.</summary>
[ApiController]
[Route("api/audit")]
public sealed class AuditController(AuditQueryService audit) : ControllerBase
{
    [HttpGet]
    [RequirePermission(Permissions.Audit.View)]
    public async Task<ActionResult<AuditPage>> List([FromQuery] AuditFilter filter, CancellationToken ct, [FromQuery] int page = 1, [FromQuery] int pageSize = AuditQueryService.DefaultPageSize) =>
        Ok(await audit.PageAsync(filter, page, pageSize, ct));

    [HttpGet("summary")]
    [RequirePermission(Permissions.Audit.View)]
    public async Task<ActionResult<AuditSummary>> Summary(CancellationToken ct) => Ok(await audit.SummaryAsync(ct));

    [HttpGet("options")]
    [RequirePermission(Permissions.Audit.View)]
    public async Task<ActionResult<AuditOptions>> Options(CancellationToken ct) => Ok(await audit.OptionsAsync(ct));

    [HttpGet("export")]
    [RequirePermission(Permissions.Audit.Export)]
    public async Task<IActionResult> Export([FromQuery] AuditFilter filter, CancellationToken ct, [FromQuery] string? format = null)
    {
        var stamp = $"Audit_log_{DateTime.UtcNow:yyyyMMdd_HHmm}";
        if (format == "csv") return File(await audit.CsvAsync(filter, ct), "text/csv", stamp + ".csv");
        var (file, _) = await audit.ExportAsync(filter, ct);
        return File(file, AttendanceExportService.ExcelType, stamp + ".xlsx");
    }
}
