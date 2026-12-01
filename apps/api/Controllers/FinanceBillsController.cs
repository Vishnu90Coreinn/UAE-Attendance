using HrPayroll.Api.Auth;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services.Finance;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace HrPayroll.Api.Controllers;

/// <summary>Supplier bills: what the company owes and has paid. Managers and Administrators.</summary>
[ApiController]
[ServiceFilter(typeof(LedgerSyncFilter))]
[Route("api/finance/bills")]
public sealed class FinanceBillsController(FinanceBillService bills) : ControllerBase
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
    [RequirePermission(Permissions.Finance.BillsView)]
    public async Task<IActionResult> List([FromQuery] string? status, [FromQuery] string? q, CancellationToken ct) => Ok(await bills.ListAsync(status, q, ct));

    [HttpGet("{id:int}")]
    [RequirePermission(Permissions.Finance.BillsView)]
    public async Task<IActionResult> Get(int id, CancellationToken ct) => Map(await bills.GetAsync(id, ct));

    [HttpPost]
    [RequirePermission(Permissions.Finance.BillsCreate)]
    public async Task<IActionResult> Create([FromBody] FinBillRequest? request, CancellationToken ct) => Map(await bills.CreateAsync(request ?? new(), ct));

    [HttpPost("{id:int}/pay")]
    [RequirePermission(Permissions.Finance.BillsPay)]
    public async Task<IActionResult> Pay(int id, [FromBody] FinBillPayRequest? request, CancellationToken ct) => Map(await bills.PayAsync(id, request ?? new(), ct));

    [HttpPost("{id:int}/payments/{entryId:int}/remove")]
    [RequirePermission(Permissions.Finance.BillsPay)]
    public async Task<IActionResult> RemovePayment(int id, int entryId, [FromBody] FinVoidRequest? request, CancellationToken ct) => Map(await bills.RemovePaymentAsync(id, entryId, request?.Reason, ct));

    [HttpPost("{id:int}/files")]
    [RequirePermission(Permissions.Finance.BillsCreate)]
    [RequestSizeLimit(30_000_000)]
    public async Task<IActionResult> AddFiles(int id, [FromForm] List<IFormFile>? files, CancellationToken ct) => Map(await bills.AddFilesAsync(id, files ?? [], ct));

    [HttpDelete("{id:int}/files/{fileId:int}")]
    [RequirePermission(Permissions.Finance.BillsCreate)]
    public async Task<IActionResult> RemoveFile(int id, int fileId, CancellationToken ct) => Map(await bills.RemoveFileAsync(id, fileId, ct));

    [HttpGet("files/{fileId:int}")]
    [RequirePermission(Permissions.Finance.BillsView)]
    public async Task<IActionResult> File(int fileId, CancellationToken ct)
    {
        var found = await bills.OpenFileAsync(fileId, ct);
        if (found is null) return Problem(statusCode: 404, title: "The file was not found.");
        Response.Headers.XContentTypeOptions = "nosniff";
        Response.Headers.ContentDisposition = $"inline; filename=\"supplier-invoice{System.IO.Path.GetExtension(found.Value.File.StoredName)}\"";
        return base.File(found.Value.Content, found.Value.File.ContentType);
    }

    [HttpPost("{id:int}/void")]
    [RequirePermission(Permissions.Finance.BillsVoid)]
    public async Task<IActionResult> Void(int id, [FromBody] FinVoidRequest? request, CancellationToken ct) => Map(await bills.VoidAsync(id, request?.Reason, ct));
}
