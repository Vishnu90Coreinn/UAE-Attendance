using HrPayroll.Api.Auth;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace HrPayroll.Api.Controllers;

/// <summary>Tax invoices. Managers and the Administrator write; HR (the accountant) reads and records payments; supervisors have no access.</summary>
[Route("api/invoices")]
public sealed class InvoicesController(InvoiceService invoices, InvoicePdf pdf) : InvoiceBaseController
{
    [HttpGet]
    [RequirePermission(Permissions.Invoices.View)]
    public async Task<IActionResult> List([FromQuery] string? q, [FromQuery] int? clientId, [FromQuery] string? project,
        [FromQuery] DateOnly? from, [FromQuery] DateOnly? to, [FromQuery] string? status, CancellationToken ct) =>
        Map(await invoices.ListAsync(new InvoiceFilter(q, clientId, project, from, to, status), ct));

    [HttpGet("export")]
    [RequirePermission(Permissions.Invoices.Export)]
    public async Task<IActionResult> Export([FromQuery] string? q, [FromQuery] int? clientId, [FromQuery] string? project,
        [FromQuery] DateOnly? from, [FromQuery] DateOnly? to, [FromQuery] string? status, CancellationToken ct)
    {
        var result = await invoices.ExportCsvAsync(new InvoiceFilter(q, clientId, project, from, to, status), ct);
        if (result.StatusCode != 200) return Map(result);
        var file = (InvoiceFile)result.Body!;
        Response.Headers.CacheControl = "no-store";
        return File(file.Content, file.ContentType, file.FileName);
    }

    [HttpGet("{id:int}")]
    [RequirePermission(Permissions.Invoices.View)]
    public async Task<IActionResult> Get(int id, CancellationToken ct) => Map(await invoices.GetAsync(id, ct));

    [HttpGet("{id:int}/pdf")]
    [RequirePermission(Permissions.Invoices.Export)]
    public async Task<IActionResult> Pdf(int id, CancellationToken ct)
    {
        var (invoice, logo, seal) = await invoices.ForPdfAsync(id, ct);
        if (invoice is null) return Map(new DocumentResult(404));
        try
        {
            Response.Headers.CacheControl = "no-store";
            var name = (invoice.Number ?? $"Draft-{invoice.Id}") + ".pdf";
            return File(pdf.Generate(invoice, logo, seal), "application/pdf", name);
        }
        catch (PdfTextNotSupportedException)
        {
            return Problem(statusCode: 422, title: "The PDF supports English text. Update names that use other scripts, or print the invoice from the browser.");
        }
    }

    [HttpPost]
    [RequirePermission(Permissions.Invoices.Create)]
    public async Task<IActionResult> Create(InvoiceRequest request, CancellationToken ct) => Map(await invoices.CreateAsync(request, ct));

    [HttpPut("{id:int}")]
    [RequirePermission(Permissions.Invoices.Edit)]
    public async Task<IActionResult> Update(int id, InvoiceRequest request, CancellationToken ct) => Map(await invoices.UpdateAsync(id, request, ct));

    [HttpDelete("{id:int}")]
    [RequirePermission(Permissions.Invoices.Delete)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct) => Map(await invoices.DeleteDraftAsync(id, ct));

    [HttpPost("{id:int}/duplicate")]
    [RequirePermission(Permissions.Invoices.Create)]
    public async Task<IActionResult> Duplicate(int id, CancellationToken ct) => Map(await invoices.DuplicateAsync(id, ct));

    [HttpPost("{id:int}/issue")]
    [ServiceFilter(typeof(LedgerSyncFilter))]
    [RequirePermission(Permissions.Invoices.Issue)]
    public async Task<IActionResult> Issue(int id, [FromBody] IssueInvoiceRequest? request, CancellationToken ct) => Map(await invoices.IssueAsync(id, request?.Number, ct));

    [HttpPost("{id:int}/cancel")]
    [ServiceFilter(typeof(LedgerSyncFilter))]
    [RequirePermission(Permissions.Invoices.Cancel)]
    public async Task<IActionResult> Cancel(int id, CancelInvoiceRequest request, CancellationToken ct) => Map(await invoices.CancelAsync(id, request, ct));

    [HttpPost("{id:int}/credit-notes")]
    [ServiceFilter(typeof(LedgerSyncFilter))]
    [RequirePermission(Permissions.Invoices.Cancel)]
    public async Task<IActionResult> AddCreditNote(int id, CreditNoteRequest request, CancellationToken ct) => Map(await invoices.AddCreditNoteAsync(id, request, ct));

    [HttpPost("{id:int}/credit-notes/{creditNoteId:int}/cancel")]
    [ServiceFilter(typeof(LedgerSyncFilter))]
    [RequirePermission(Permissions.Invoices.Cancel)]
    public async Task<IActionResult> CancelCreditNote(int id, int creditNoteId, CancelInvoiceRequest request, CancellationToken ct) =>
        Map(await invoices.CancelCreditNoteAsync(id, creditNoteId, request, ct));

    [HttpGet("{id:int}/credit-notes/{creditNoteId:int}/pdf")]
    [RequirePermission(Permissions.Invoices.Export)]
    public async Task<IActionResult> CreditNotePdf(int id, int creditNoteId, CancellationToken ct)
    {
        var (document, note, logo, seal) = await invoices.CreditNoteForPdfAsync(id, creditNoteId, ct);
        if (document is null) return Map(new DocumentResult(404));
        try
        {
            Response.Headers.CacheControl = "no-store";
            return File(pdf.Generate(document, logo, seal, note), "application/pdf", document.Number + ".pdf");
        }
        catch (PdfTextNotSupportedException)
        {
            return Problem(statusCode: 422, title: "The PDF supports English text. Update names that use other scripts.");
        }
    }

    [HttpPost("{id:int}/payments")]
    [ServiceFilter(typeof(LedgerSyncFilter))]
    [RequirePermission(Permissions.Invoices.PaymentAdd)]
    public async Task<IActionResult> AddPayment(int id, InvoicePaymentRequest request, CancellationToken ct) => Map(await invoices.AddPaymentAsync(id, request, ct));

    [HttpPost("{id:int}/payments/{paymentId:int}/files")]
    [RequirePermission(Permissions.Invoices.PaymentAdd)]
    [RequestSizeLimit(30_000_000)]
    public async Task<IActionResult> AddPaymentFiles(int id, int paymentId, [FromForm] List<IFormFile>? files, CancellationToken ct) =>
        Map(await invoices.AddPaymentFilesAsync(id, paymentId, files ?? [], ct));

    [HttpGet("{id:int}/payments/{paymentId:int}/files/{fileId:int}")]
    [RequirePermission(Permissions.Invoices.View)]
    public async Task<IActionResult> PaymentFile(int id, int paymentId, int fileId, CancellationToken ct)
    {
        var found = await invoices.OpenPaymentFileAsync(id, paymentId, fileId, ct);
        if (found is null) return Problem(statusCode: 404, title: "The file was not found.");
        Response.Headers.XContentTypeOptions = "nosniff";
        Response.Headers.ContentDisposition = $"inline; filename=\"receipt{Path.GetExtension(found.Value.Attachment.StoredName)}\"";
        return File(found.Value.Content, found.Value.Attachment.ContentType);
    }

    [HttpDelete("{id:int}/payments/{paymentId:int}")]
    [ServiceFilter(typeof(LedgerSyncFilter))]
    [RequirePermission(Permissions.Invoices.PaymentRemove)]
    public async Task<IActionResult> DeletePayment(int id, int paymentId, CancellationToken ct) => Map(await invoices.DeletePaymentAsync(id, paymentId, ct));
}
