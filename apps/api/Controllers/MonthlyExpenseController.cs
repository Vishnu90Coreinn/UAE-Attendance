using HrPayroll.Api.Auth;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services;
using HrPayroll.Api.Services.Finance;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Controllers;

/// <summary>The month's expected expenses that the accountant prepares and the partners read.</summary>
[ApiController]
[Route("api/finance/monthly-expense")]
public sealed class MonthlyExpenseController(MonthlyExpenseService sheets, MonthlyExpensePdf pdf, AppDbContext db) : ControllerBase
{
    private IActionResult BadMonth() => ValidationProblem(new ValidationProblemDetails(new Dictionary<string, string[]> { ["month"] = ["Choose a month in YYYY-MM format."] }));

    [HttpGet("{month}")]
    [RequirePermission(Permissions.Finance.MonthlyExpenseView)]
    public async Task<IActionResult> Get(string month, CancellationToken ct) =>
        PayrollService.TryMonth(month, out var start) ? Ok(await sheets.ReadAsync(start, User.Can(Permissions.Payroll.View), ct)) : BadMonth();

    [HttpPut("{month}")]
    [RequirePermission(Permissions.Finance.MonthlyExpenseEdit)]
    public async Task<IActionResult> Save(string month, [FromBody] MonthlyExpenseRequest? request, CancellationToken ct)
    {
        if (!PayrollService.TryMonth(month, out var start)) return BadMonth();
        var saved = await sheets.SaveAsync(start, request ?? new(null), ct);
        return saved.Status switch
        {
            200 => Ok(await sheets.ReadAsync(start, User.Can(Permissions.Payroll.View), ct)),
            400 => ValidationProblem(new ValidationProblemDetails(saved.Errors!)),
            _ => Problem(statusCode: saved.Status, title: saved.Title),
        };
    }

    [HttpGet("{month}/pdf")]
    [RequirePermission(Permissions.Finance.MonthlyExpenseView)]
    public async Task<IActionResult> Pdf(string month, CancellationToken ct)
    {
        if (!PayrollService.TryMonth(month, out var start)) return BadMonth();
        var sheet = await sheets.ReadAsync(start, false, ct);
        if (!sheet.Saved) return Problem(statusCode: 409, title: $"Save {sheet.Label} before downloading it.");
        var s = await db.PayrollSettings.AsNoTracking().SingleAsync(x => x.Id == PayrollSettings.SingletonId, ct);
        try
        {
            var bytes = pdf.Generate(sheet, new PayrollCompany(s.CompanyName, s.Tagline, s.ContactEmail, s.PreparedByLabel, s.ApprovedByLabel));
            return File(bytes, "application/pdf", $"Monthly_Expense_{sheet.Month}.pdf");
        }
        catch (Exception ex) when (ex is InvalidOperationException or PdfTextNotSupportedException)
        {
            return Problem(statusCode: 422, title: "The PDF cannot show some of the text. Use Latin letters in names and notes.");
        }
    }
}
