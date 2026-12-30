using HrPayroll.Api.Auth;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace HrPayroll.Api.Controllers;

[ApiController]
[Route("api/workers")]
public sealed class WorkersController(WorkerService workers, WageRedactor wages, WorkerProfileService profiles, DocumentExpiryService documents) : ControllerBase
{
    /// <summary>Documents that have expired or will within a month, soonest first. For those who keep the records.</summary>
    [HttpGet("expiring-documents")]
    [RequirePermission(Permissions.Workers.Edit)]
    public async Task<ActionResult<List<ExpiringDocument>>> ExpiringDocuments(CancellationToken cancellationToken) =>
        Ok(await documents.ListAsync(cancellationToken));

    /// <summary>Who has a document to renew or a copy still to upload.</summary>
    [HttpGet("documents-attention")]
    [RequirePermission(Permissions.Workers.Edit)]
    public async Task<ActionResult<List<int>>> DocumentsAttention(CancellationToken cancellationToken) =>
        Ok(await documents.NeedingAttentionAsync(cancellationToken));

    [HttpGet]
    [RequirePermission(Permissions.Workers.View)]
    public async Task<ActionResult<List<WorkerResponse>>> List(
        [FromQuery] bool includeInactive = false, [FromQuery] string? category = null, CancellationToken cancellationToken = default)
    {
        if (category is not null && !WorkerCategories.IsValid(category)) return BadRequest();
        return Ok(wages.Apply(await workers.ListAsync(includeInactive, cancellationToken, category)));
    }

    [HttpGet("next-code")]
    [RequirePermission(Permissions.Workers.View)]
    public async Task<ActionResult<NextWorkerCodeResponse>> NextCode(CancellationToken cancellationToken) =>
        Ok(new NextWorkerCodeResponse(await workers.NextCodeAsync(cancellationToken)));

    [HttpGet("{id:int}")]
    [RequirePermission(Permissions.Workers.View)]
    public async Task<ActionResult<WorkerResponse>> Get(int id, CancellationToken cancellationToken)
    {
        var worker = await workers.GetAsync(id, cancellationToken);
        return worker is null ? NotFound() : Ok(wages.Apply(worker));
    }

    [HttpGet("{id:int}/photo")]
    [RequirePermission(Permissions.Workers.View)]
    public async Task<IActionResult> Photo(int id, CancellationToken cancellationToken)
    {
        var photo = await workers.GetPhotoAsync(id, cancellationToken);
        if (photo is null) return Problem(statusCode: 404, title: "This worker has no photo.");
        Response.Headers.CacheControl = "private, no-store";
        return File(photo, "image/jpeg");
    }

    [HttpGet("{id:int}/profile/pdf")]
    [RequirePermission(Permissions.Workers.Export)]
    public async Task<IActionResult> ProfilePdf(int id, CancellationToken cancellationToken)
    {
        Response.Headers.CacheControl = "no-store";
        try
        {
            var result = await profiles.GetAsync(id, includeRates: !wages.HidesWages, cancellationToken);
            return result is null ? NotFound() : File(result.Value.Pdf, "application/pdf", result.Value.FileName);
        }
        catch (PdfTextNotSupportedException)
        {
            return Problem(statusCode: 422, title: "Worker records support English text. Update details that use other scripts.");
        }
    }

    /// <summary>A new worker needs a salary and rates, which HR may not set, so HR cannot add workers.</summary>
    [HttpPost]
    [RequirePermission(Permissions.Workers.Create)]
    public async Task<ActionResult<WorkerResponse>> Create(WorkerRequest request, CancellationToken cancellationToken)
    {
        var result = await workers.CreateAsync(request, cancellationToken);
        return result.Succeeded
            ? CreatedAtAction(nameof(Get), new { id = result.Worker!.Id }, result.Worker)
            : ToProblem(result);
    }

    [HttpPut("{id:int}")]
    [RequirePermission(Permissions.Workers.Edit)]
    public async Task<ActionResult<WorkerResponse>> Update(int id, WorkerRequest request, CancellationToken cancellationToken) =>
        ToActionResult(await workers.UpdateAsync(id, request, cancellationToken,
            lockPay: !User.Can(Permissions.Workers.PayEdit)));

    [HttpPost("{id:int}/deactivate")]
    [RequirePermission(Permissions.Workers.Deactivate)]
    public async Task<ActionResult<WorkerResponse>> Deactivate(int id, CancellationToken cancellationToken) =>
        ToActionResult(await workers.SetActiveAsync(id, active: false, cancellationToken));

    [HttpPost("{id:int}/activate")]
    [RequirePermission(Permissions.Workers.Deactivate)]
    public async Task<ActionResult<WorkerResponse>> Activate(int id, CancellationToken cancellationToken) =>
        ToActionResult(await workers.SetActiveAsync(id, active: true, cancellationToken));

    [HttpDelete("{id:int}")]
    [RequirePermission(Permissions.Workers.Delete)]
    public async Task<IActionResult> Delete(int id, CancellationToken cancellationToken)
    {
        var result = await workers.DeleteAsync(id, cancellationToken);
        return result.Succeeded ? NoContent() : ToProblem(result);
    }

    private ActionResult<WorkerResponse> ToActionResult(WorkerResult result) =>
        result.Succeeded ? Ok(result.Worker) : ToProblem(result);

    private ActionResult ToProblem(WorkerResult result)
    {
        switch (result.Outcome)
        {
            case WorkerOutcome.Invalid:
                var errors = result.Errors!.ToDictionary(e => e.Key, e => new[] { e.Value });
                return ValidationProblem(new ValidationProblemDetails(errors));

            case WorkerOutcome.InUse:
                return new ObjectResult(new ProblemDetails
                {
                    Status = StatusCodes.Status409Conflict,
                    Title = WorkerService.InUseMessage,
                })
                {
                    StatusCode = StatusCodes.Status409Conflict,
                    ContentTypes = { "application/problem+json" },
                };

            default:
                return NotFound();
        }
    }
}
