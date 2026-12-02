using HrPayroll.Api.Auth;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services.Finance;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace HrPayroll.Api.Controllers;

/// <summary>Receipt and payment vouchers. They are issued by the system; here they are listed, printed and completed.</summary>
[ApiController]
[Route("api/finance/vouchers")]
public sealed class FinanceVouchersController(FinanceVoucherService vouchers) : ControllerBase
{
    private IActionResult Map<T>(FinResult<T> result) => result.Status switch
    {
        200 => Ok(result.Value),
        400 => ValidationProblem(new ValidationProblemDetails(result.Errors!)),
        404 => Problem(statusCode: 404, title: result.Title ?? "Not found."),
        _ => Problem(statusCode: result.Status, title: result.Title),
    };

    [HttpGet]
    [RequirePermission(Permissions.Finance.VouchersView)]
    public async Task<IActionResult> List(
        [FromQuery] string? type, [FromQuery] string? from, [FromQuery] string? to, [FromQuery] int? entryId, [FromQuery] int? chequeId, [FromQuery] string? q, [FromQuery] string? category, CancellationToken ct) =>
        Ok(await vouchers.ListAsync(new FinVoucherFilter(type, from, to, entryId, chequeId, q, category), ct));

    [HttpGet("{id:int}")]
    [RequirePermission(Permissions.Finance.VouchersView)]
    public async Task<IActionResult> Get(int id, CancellationToken ct) => Map(await vouchers.GetAsync(id, ct));

    [HttpPut("{id:int}")]
    [RequirePermission(Permissions.Finance.VouchersEdit)]
    public async Task<IActionResult> Update(int id, [FromBody] FinVoucherRequest? request, CancellationToken ct) => Map(await vouchers.UpdateAsync(id, request ?? new(), ct));

    [HttpGet("settings")]
    [RequireAnyFinance]
    public async Task<IActionResult> Settings(CancellationToken ct) => Ok(await vouchers.SettingsAsync(ct));

    [HttpPut("settings")]
    [RequirePermission(Permissions.Finance.SetupNumbering)]
    public async Task<IActionResult> SaveSettings([FromBody] FinVoucherSettingsRequest? request, CancellationToken ct) => Map(await vouchers.SaveSettingsAsync(request ?? new(), ct));
}
