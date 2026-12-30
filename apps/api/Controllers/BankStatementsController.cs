using HrPayroll.Api.Auth;
using HrPayroll.Api.Services.Finance;
using Microsoft.AspNetCore.Mvc;

namespace HrPayroll.Api.Controllers;

[ApiController]
[Route("api/finance/statements")]
public sealed class BankStatementsController(BankStatementService statements) : ControllerBase
{
    [HttpGet]
    [RequirePermission(Permissions.Finance.StatementsView)]
    public async Task<IActionResult> Get([FromQuery] int? accountId, [FromQuery] int? year, CancellationToken ct) =>
        Ok(await statements.GetAsync(accountId, year, ct));

    [HttpPost]
    [RequirePermission(Permissions.Finance.StatementsUpload)]
    [RequestSizeLimit(12_000_000)]
    public async Task<IActionResult> Upload([FromForm] int accountId, [FromForm] int year, [FromForm] int? month, IFormFile? file, CancellationToken ct)
    {
        if (await statements.UploadAsync(accountId, year, month, file, ct) is not { } errors) return NoContent();
        foreach (var (key, message) in errors) ModelState.AddModelError(key, message);
        return ValidationProblem(ModelState);
    }

    /// <summary>The bytes the in-app reader draws. No file name, so a browser is not invited to save it.</summary>
    [HttpGet("{id:int}/file")]
    [RequirePermission(Permissions.Finance.StatementsView)]
    public Task<IActionResult> Read(int id, CancellationToken ct) => SendAsync(id, download: false, ct);

    [HttpGet("{id:int}/download")]
    [RequirePermission(Permissions.Finance.StatementsExport)]
    public Task<IActionResult> Download(int id, CancellationToken ct) => SendAsync(id, download: true, ct);

    [HttpDelete("{id:int}")]
    [RequirePermission(Permissions.Finance.StatementsDelete)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct) =>
        await statements.DeleteAsync(id, ct) ? NoContent() : NotFound();

    private async Task<IActionResult> SendAsync(int id, bool download, CancellationToken ct)
    {
        if (await statements.OpenAsync(id, ct) is not { } file) return NotFound();
        Response.Headers.CacheControl = "no-store";
        Response.Headers.XContentTypeOptions = "nosniff";
        return download ? File(file.Content, "application/pdf", file.FileName) : File(file.Content, "application/pdf");
    }
}
