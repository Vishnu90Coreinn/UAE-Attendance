using HrPayroll.Api.Auth;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services;
using Microsoft.AspNetCore.Mvc;

namespace HrPayroll.Api.Controllers;

/// <summary>LPOs that progress claims are made against. Managers set them up; everyone with claim access reads them.</summary>
[Route("api/progress-lpos")]
public sealed class ProgressLposController(ProgressClaimService claims) : InvoiceBaseController
{
    [HttpGet]
    [RequirePermission(Permissions.ProgressClaims.View)]
    public async Task<IActionResult> List([FromQuery] bool includeInactive, CancellationToken ct) => Ok(await claims.ListLposAsync(includeInactive, ct));

    [HttpGet("{id:int}")]
    [RequirePermission(Permissions.ProgressClaims.View)]
    public async Task<IActionResult> Get(int id, CancellationToken ct) => Map(await claims.GetLpoAsync(id, ct));

    /// <summary>The floors of the LPO's project whose WIR is approved in the latest Site Progress report.</summary>
    [HttpGet("{id:int}/floors")]
    [RequirePermission(Permissions.ProgressClaims.View)]
    public async Task<IActionResult> Floors(int id, CancellationToken ct) => Map(await claims.FloorsAsync(id, ct));

    [HttpGet("{id:int}/claims")]
    [RequirePermission(Permissions.ProgressClaims.View)]
    public async Task<IActionResult> Claims(int id, CancellationToken ct) => Map(await claims.ListClaimsAsync(id, ct));

    [HttpPost]
    [RequirePermission(Permissions.ProgressClaims.LposAdd)]
    public async Task<IActionResult> Create(ProgressLpoRequest request, CancellationToken ct) => Map(await claims.CreateLpoAsync(request, ct));

    [HttpPut("{id:int}")]
    [RequirePermission(Permissions.ProgressClaims.Lpos)]
    public async Task<IActionResult> Update(int id, ProgressLpoRequest request, CancellationToken ct) => Map(await claims.UpdateLpoAsync(id, request, ct));

    [HttpDelete("{id:int}")]
    [RequirePermission(Permissions.ProgressClaims.LposDelete)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct) => Map(await claims.DeleteLpoAsync(id, ct));
}

/// <summary>Monthly progress claims: mark, submit, certify, then create the tax invoice for the certified amount.</summary>
[Route("api/progress-claims")]
public sealed class ProgressClaimsController(ProgressClaimService claims, ProgressClaimPdf pdf) : InvoiceBaseController
{
    [HttpGet("{id:int}")]
    [RequirePermission(Permissions.ProgressClaims.View)]
    public async Task<IActionResult> Get(int id, CancellationToken ct) => Map(await claims.GetClaimAsync(id, ct));

    [HttpPost]
    [RequirePermission(Permissions.ProgressClaims.Edit)]
    public async Task<IActionResult> Create(ProgressClaimCreateRequest request, CancellationToken ct) => Map(await claims.CreateClaimAsync(request, ct));

    [HttpPut("{id:int}")]
    [RequirePermission(Permissions.ProgressClaims.Edit)]
    public async Task<IActionResult> Update(int id, ProgressClaimUpdateRequest request, CancellationToken ct) => Map(await claims.UpdateClaimAsync(id, request, ct));

    [HttpDelete("{id:int}")]
    [RequirePermission(Permissions.ProgressClaims.Delete)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct) => Map(await claims.DeleteClaimAsync(id, ct));

    [HttpPost("{id:int}/submit")]
    [RequirePermission(Permissions.ProgressClaims.Submit)]
    public async Task<IActionResult> Submit(int id, CancellationToken ct) => Map(await claims.SubmitClaimAsync(id, ct));

    [HttpPost("{id:int}/reopen")]
    [RequirePermission(Permissions.ProgressClaims.Reopen)]
    public async Task<IActionResult> Reopen(int id, CancellationToken ct) => Map(await claims.ReopenClaimAsync(id, ct));

    [HttpPost("{id:int}/certify")]
    [RequirePermission(Permissions.ProgressClaims.Certify)]
    public async Task<IActionResult> Certify(int id, ProgressCertifyRequest request, CancellationToken ct) => Map(await claims.CertifyClaimAsync(id, request, ct));

    [HttpPost("{id:int}/tax-invoice")]
    [RequirePermission(Permissions.ProgressClaims.Invoice)]
    public async Task<IActionResult> TaxInvoice(int id, CancellationToken ct) => Map(await claims.CreateTaxInvoiceAsync(id, ct));

    [HttpPost("{id:int}/link-invoice")]
    [RequirePermission(Permissions.ProgressClaims.Invoice)]
    public async Task<IActionResult> LinkInvoice(int id, ProgressLinkInvoiceRequest request, CancellationToken ct) => Map(await claims.LinkTaxInvoiceAsync(id, request, ct));

    [HttpGet("{id:int}/pdf")]
    [RequirePermission(Permissions.ProgressClaims.Export)]
    public Task<IActionResult> InvoicePdf(int id, CancellationToken ct) =>
        PdfAsync(id, (claim, logo, seal) => pdf.Invoice(claim, logo, seal), ct);

    private async Task<IActionResult> PdfAsync(int id, Func<ProgressClaimResponse, byte[]?, byte[]?, byte[]> build, CancellationToken ct)
    {
        var (claim, logo, seal) = await claims.ForPdfAsync(id, ct);
        if (claim is null) return Map(new DocumentResult(404));
        try
        {
            Response.Headers.CacheControl = "no-store";
            return File(build(claim, logo, seal), "application/pdf", $"{claim.Number}.pdf");
        }
        catch (PdfTextNotSupportedException)
        {
            return Problem(statusCode: 422, title: "The PDF supports English text. Update names that use other scripts.");
        }
    }
}
