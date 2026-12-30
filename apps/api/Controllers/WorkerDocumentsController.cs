using HrPayroll.Api.Auth;
using HrPayroll.Api.Services;
using Microsoft.AspNetCore.Mvc;

namespace HrPayroll.Api.Controllers;

/// <summary>Identity documents are for those who keep worker records; nobody else sees the copies.</summary>
[ApiController]
[Route("api/workers/{id:int}/documents")]
[RequirePermission(Permissions.Workers.Edit)]
public sealed class WorkerDocumentsController(WorkerDocumentService documents) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(int id, CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        return Answer(await documents.GetAsync(id, ct));
    }

    [HttpPost("{type}")]
    [RequestSizeLimit(25_000_000)]
    public async Task<IActionResult> Save(int id, string type, [FromForm] string? number, [FromForm] string? issueDate,
        [FromForm] string? expiryDate, [FromForm] List<IFormFile>? files, CancellationToken ct) =>
        Answer(await documents.SaveAsync(id, type, number, issueDate, expiryDate, files ?? [], ct));

    [HttpGet("files/{fileId:int}")]
    public async Task<IActionResult> Open(int id, int fileId, CancellationToken ct)
    {
        if (await documents.OpenAsync(id, fileId, ct) is not { } file) return NotFound();
        Response.Headers.CacheControl = "no-store";
        Response.Headers.XContentTypeOptions = "nosniff";
        return File(file.Content, file.ContentType, file.FileName);
    }

    [HttpDelete("files/{fileId:int}")]
    public async Task<IActionResult> Delete(int id, int fileId, CancellationToken ct) =>
        await documents.DeleteFileAsync(id, fileId, ct) ? NoContent() : NotFound();

    private IActionResult Answer(WorkerDocumentsResult result)
    {
        if (result.Errors is { } errors)
        {
            foreach (var (key, message) in errors) ModelState.AddModelError(key, message);
            return ValidationProblem(ModelState);
        }
        return result.Documents is { } list ? Ok(list) : NotFound();
    }
}
