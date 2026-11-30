using HrPayroll.Api.Auth;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services;
using HrPayroll.Api.Services.Finance;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace HrPayroll.Api.Controllers;

/// <summary>Paying finalised salaries. Manager, Administrator and HR; the read-only Partner reads.</summary>
[ApiController]
[ServiceFilter(typeof(LedgerSyncFilter))]
[Route("api/salaries")]
public sealed class SalariesController(SalaryPaymentService salaries) : ControllerBase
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
    [Authorize(Policy = Policies.ManagerAdminOrHr)]
    public async Task<IActionResult> Month([FromQuery] string? month, [FromQuery] string? category, CancellationToken ct) =>
        PayrollService.TryMonth(month, out var start)
            ? Map(await salaries.MonthAsync(start, category, ct))
            : ValidationProblem(new ValidationProblemDetails(new Dictionary<string, string[]> { ["month"] = ["Choose a month in YYYY-MM format."] }));

    [HttpPost]
    [Authorize(Policy = Policies.ManagerAdminOrHr)]
    public async Task<IActionResult> Pay([FromBody] SalaryPayRequest? request, CancellationToken ct) => Map(await salaries.PayAsync(request ?? new(), ct));

    [HttpPost("{paymentId:int}/void")]
    [Authorize(Policy = Policies.ManagerAdminOrHr)]
    public async Task<IActionResult> Void(int paymentId, [FromBody] SalaryAdvanceVoidRequest? request, CancellationToken ct) => Map(await salaries.VoidAsync(paymentId, request?.Reason, ct));

    [HttpPost("{paymentId:int}/files")]
    [Authorize(Policy = Policies.ManagerAdminOrHr)]
    [RequestSizeLimit(30_000_000)]
    public async Task<IActionResult> AddFiles(int paymentId, [FromForm] List<IFormFile>? files, CancellationToken ct) => Map(await salaries.AddFilesAsync(paymentId, files ?? [], ct));
}
