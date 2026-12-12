using HrPayroll.Api.Auth;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services;
using HrPayroll.Api.Services.Finance;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace HrPayroll.Api.Controllers;

/// <summary>Salary advances, given from the Deductions page. Manager, Administrator and HR; the read-only Partner reads.</summary>
[ApiController]
[ServiceFilter(typeof(LedgerSyncFilter))]
[Route("api/advances")]
public sealed class SalaryAdvancesController(SalaryAdvanceService advances) : ControllerBase
{
    private IActionResult Map<T>(FinResult<T> result) => result.Status switch
    {
        200 => Ok(result.Value),
        201 => StatusCode(201, result.Value),
        400 => ValidationProblem(new ValidationProblemDetails(result.Errors!)),
        404 => Problem(statusCode: 404, title: result.Title ?? "Not found."),
        _ => Problem(statusCode: result.Status, title: result.Title),
    };

    [HttpGet]
    [RequirePermission(Permissions.Deductions.View)]
    public async Task<IActionResult> Month([FromQuery] string? month, CancellationToken ct) =>
        PayrollService.TryMonth(month, out var start)
            ? Ok(await advances.MonthAsync(start, ct))
            : ValidationProblem(new ValidationProblemDetails(new Dictionary<string, string[]> { ["month"] = ["Choose a month in YYYY-MM format."] }));

    [HttpPost]
    [RequirePermission(Permissions.Deductions.Advances)]
    public async Task<IActionResult> Create([FromBody] SalaryAdvanceRequest? request, CancellationToken ct) => Map(await advances.CreateAsync(request ?? new(), ct));

    [HttpPost("{entryId:int}/void")]
    [RequirePermission(Permissions.Deductions.AdvancesCancel)]
    public async Task<IActionResult> Void(int entryId, [FromBody] SalaryAdvanceVoidRequest? request, CancellationToken ct) => Map(await advances.VoidAsync(entryId, request?.Reason, ct));

    [HttpPost("{entryId:int}/files")]
    [RequirePermission(Permissions.Deductions.Advances)]
    [RequestSizeLimit(30_000_000)]
    public async Task<IActionResult> AddFiles(int entryId, [FromForm] List<IFormFile>? files, CancellationToken ct) => Map(await advances.AddFilesAsync(entryId, files ?? [], ct));
}
