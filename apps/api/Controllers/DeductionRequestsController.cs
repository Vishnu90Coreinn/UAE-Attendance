using HrPayroll.Api.Auth;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services;
using HrPayroll.Api.Services.Finance;
using Microsoft.AspNetCore.Mvc;

namespace HrPayroll.Api.Controllers;

/// <summary>Deductions and advances waiting for a manager. Approving an advance gives it, so the books are synced after.</summary>
[ApiController]
[ServiceFilter(typeof(LedgerSyncFilter))]
[Route("api/deduction-requests")]
public sealed class DeductionRequestsController(DeductionRequestService requests) : ControllerBase
{
    private IActionResult Map<T>(FinResult<T> result) => result.Status switch
    {
        200 => Ok(result.Value),
        400 => ValidationProblem(new ValidationProblemDetails(result.Errors!)),
        404 => Problem(statusCode: 404, title: result.Title ?? "Not found."),
        _ => Problem(statusCode: result.Status, title: result.Title),
    };

    [HttpGet]
    [RequirePermission(Permissions.Deductions.View)]
    public async Task<IActionResult> Month([FromQuery] string? month, CancellationToken ct) =>
        PayrollService.TryMonth(month, out var start)
            ? Ok(await requests.MonthAsync(start, ct))
            : ValidationProblem(new ValidationProblemDetails(new Dictionary<string, string[]> { ["month"] = ["Choose a month in YYYY-MM format."] }));

    [HttpPost("{id:int}/approve")]
    [RequirePermission(Permissions.Deductions.Approve)]
    public async Task<IActionResult> Approve(int id, CancellationToken ct) => Map(await requests.ApproveAsync(id, ct));

    [HttpPost("{id:int}/reject")]
    [RequirePermission(Permissions.Deductions.Approve)]
    public async Task<IActionResult> Reject(int id, [FromBody] DeductionRequestDecision? decision, CancellationToken ct) =>
        Map(await requests.RejectAsync(id, decision?.Reason, ct));

    /// <summary>Only the person who asked; anyone who can add deductions or give advances may have asked.</summary>
    [HttpPost("{id:int}/withdraw")]
    [RequirePermission(Permissions.Deductions.Add, Permissions.Deductions.Advances)]
    public async Task<IActionResult> Withdraw(int id, CancellationToken ct) => Map(await requests.WithdrawAsync(id, ct));
}
