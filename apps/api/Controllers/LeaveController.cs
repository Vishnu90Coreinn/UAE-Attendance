using HrPayroll.Api.Auth;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services;
using HrPayroll.Api.Services.Push;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace HrPayroll.Api.Controllers;

[ApiController]
[Route("api/leave")]
public sealed class LeaveController(LeaveService leave, LeaveBalanceService balances, LeaveExportService exports, IPushNotifier push) : ControllerBase
{
    /// <summary>Leave requests that touch one month (<c>month=yyyy-MM</c>), for everyone or one worker, as a PDF or Excel file.</summary>
    [HttpGet("export/{format:regex(^(pdf|excel)$)}")]
    [RequirePermission(Permissions.Leave.Export)]
    public async Task<IActionResult> Export(string format, [FromQuery] string? month, [FromQuery] string? workerId, CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        try
        {
            var result = await exports.ExportAsync(month, workerId, format == "pdf" ? AttendanceExportFormat.Pdf : AttendanceExportFormat.Excel, ct);
            return result.StatusCode == 200
                ? File(result.File!, result.ContentType!, result.FileName)
                : ValidationProblem(new ValidationProblemDetails(result.Errors!));
        }
        catch (PdfTextNotSupportedException)
        {
            return Problem(statusCode: 422, title: "The PDF supports English text. Update names that use other scripts.");
        }
    }

    /// <summary>Paid-leave allowance, used and remaining days per active worker for their current year.</summary>
    [HttpGet("balances")]
    [RequirePermission(Permissions.Leave.View)]
    public async Task<IActionResult> Balances(CancellationToken ct) => Ok(await balances.ListAsync(ct));

    [HttpGet]
    [RequirePermission(Permissions.Leave.View)]
    public async Task<IActionResult> List([FromQuery] string? status, [FromQuery] string? workerId, CancellationToken ct) => Map(await leave.ListAsync(status, workerId, ct));

    /// <summary>Supervisors raise leave; the Manager decides it.</summary>
    [HttpPost]
    [RequirePermission(Permissions.Leave.Create)]
    public async Task<IActionResult> Create(CreateLeaveRequest request, CancellationToken ct)
    {
        var result = await leave.CreateAsync(request, User.Identity!.Name!, ct);
        if (result is { StatusCode: 201, Value: LeaveResponse created })
            await push.NotifyPermissionAsync(Permissions.Leave.Approve,
                new("New leave request", $"{created.WorkerName}: {created.LeaveType}, {created.StartDate} to {created.EndDate}", "/leave"), null, ct);
        return Map(result);
    }

    /// <summary>The photo of the leave request or doctor's note, when one was attached.</summary>
    [HttpGet("{id:int}/attachment")]
    [RequirePermission(Permissions.Leave.View)]
    public async Task<IActionResult> Attachment(int id, CancellationToken ct)
    {
        var photo = await leave.GetAttachmentAsync(id, ct);
        if (photo is null) return Problem(statusCode: 404, title: "No photo is attached to this leave request.");
        Response.Headers.CacheControl = "private, no-store";
        return File(photo.Data, photo.ContentType);
    }

    /// <summary>Only a Manager or the Administrator decides leave, so a supervisor can never approve even their own request.</summary>
    [HttpPost("{id:int}/approve")]
    [RequirePermission(Permissions.Leave.Approve)]
    public async Task<IActionResult> Approve(int id, CancellationToken ct) => await DecideAsync(id, "Approved", ct);

    [HttpPost("{id:int}/reject")]
    [RequirePermission(Permissions.Leave.Approve)]
    public async Task<IActionResult> Reject(int id, CancellationToken ct, [FromBody(EmptyBodyBehavior = Microsoft.AspNetCore.Mvc.ModelBinding.EmptyBodyBehavior.Allow)] LeaveDecisionRequest? request = null) => await DecideAsync(id, "Rejected", ct, request?.Reason);

    /// <summary>Decides a request and tells the supervisor who raised it.</summary>
    private async Task<IActionResult> DecideAsync(int id, string status, CancellationToken ct, string? reason = null)
    {
        var result = await leave.ChangeAsync(id, status, User.Identity!.Name!, CanDeleteAny(), ct, reason);
        if (result is { StatusCode: 200, Value: LeaveResponse decided })
            await push.NotifyUsernameAsync(decided.CreatedBy,
                new(status == "Approved" ? "Leave approved" : "Leave rejected", $"{decided.WorkerName}: {decided.LeaveType}, {decided.StartDate} to {decided.EndDate}", "/leave"), ct);
        return Map(result);
    }

    /// <summary>A Manager or the Administrator deletes any request; a supervisor only their own request while it is pending.</summary>
    [HttpDelete("{id:int}")]
    [RequirePermission(Permissions.Leave.Create, Permissions.Leave.Delete)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct) => Map(await leave.ChangeAsync(id, null, User.Identity!.Name!, CanDeleteAny(), ct));

    private bool CanDeleteAny() => User.Can(Permissions.Leave.Delete);

    private IActionResult Map(LeaveResult r) => r.StatusCode switch
    {
        200 => Ok(r.Value),
        201 => StatusCode(201, r.Value),
        204 => NoContent(),
        400 => ValidationProblem(new ValidationProblemDetails(r.Errors!)),
        403 => Problem(statusCode: 403, title: "You can delete only your own pending leave requests."),
        404 => Problem(statusCode: 404, title: "Leave request not found."),
        _ => Problem(statusCode: 409, title: r.Value as string ?? "Leave overlaps another request or another change is in progress. Reload and try again."),
    };
}
