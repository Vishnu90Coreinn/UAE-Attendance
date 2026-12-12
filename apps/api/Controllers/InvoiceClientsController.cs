using HrPayroll.Api.Auth;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace HrPayroll.Api.Controllers;

[Route("api/invoice-clients")]
public sealed class InvoiceClientsController(InvoiceClientService clients) : InvoiceBaseController
{
    [HttpGet]
    [RequirePermission(Permissions.Invoices.View)]
    public async Task<IActionResult> List([FromQuery] bool includeInactive, CancellationToken ct) => Ok(await clients.ListAsync(includeInactive, ct));

    [HttpPost]
    [RequirePermission(Permissions.Invoices.Clients)]
    public async Task<IActionResult> Create(InvoiceClientRequest request, CancellationToken ct) => Map(await clients.CreateAsync(request, ct));

    [HttpPut("{id:int}")]
    [RequirePermission(Permissions.Invoices.Clients)]
    public async Task<IActionResult> Update(int id, InvoiceClientRequest request, CancellationToken ct) => Map(await clients.UpdateAsync(id, request, ct));
}
