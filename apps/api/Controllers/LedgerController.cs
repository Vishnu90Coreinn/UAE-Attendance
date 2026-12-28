using HrPayroll.Api.Auth;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services;
using HrPayroll.Api.Services.Finance;
using HrPayroll.Api.Services.Push;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace HrPayroll.Api.Controllers;

/// <summary>The books: chart of accounts, ledger, journals, trial balance and the safety checks. Managers and Administrators and the read-only Partner see them.</summary>
[ApiController]
[Route("api/finance/ledger")]
public sealed class LedgerController(FinanceLedgerService ledger, FinanceLedgerExportService exports, FinanceYearApprovalService approvals, YearEndAgreementPdf agreement, IPushNotifier push) : ControllerBase
{
    private static DateOnly? Date(string? text) => FinanceRules.TryParseDate(text, out var d) ? d : null;

    private IActionResult Map<T>(FinResult<T> result) => result.Status switch
    {
        200 => Ok(result.Value),
        201 => StatusCode(201, result.Value),
        400 => ValidationProblem(new ValidationProblemDetails(result.Errors!)),
        404 => Problem(statusCode: 404, title: result.Title ?? "Not found."),
        _ => Problem(statusCode: result.Status, title: result.Title),
    };

    /// <summary>A download when <c>format</c> is xlsx, pdf or csv; null for the JSON the screen uses.</summary>
    private static FinReportFormat? Format(string? format) => (format ?? "json").ToLowerInvariant() switch
    {
        "xlsx" => FinReportFormat.Excel, "pdf" => FinReportFormat.Pdf, "csv" => FinReportFormat.Csv, _ => null,
    };

    private async Task<IActionResult> Download(Func<Task<FinResult<FinReportFile>>> make)
    {
        Response.Headers.CacheControl = "no-store";
        try
        {
            var file = await make();
            return file.Status == 200 ? File(file.Value!.Content, file.Value.ContentType, file.Value.FileName) : Map(file);
        }
        catch (PdfTextNotSupportedException e)
        {
            return Problem(statusCode: 422, title: e.Text is { } text
                ? $"The PDF cannot print this text: \"{(text.Length > 80 ? text[..80] + "..." : text)}\". Change it, or use the Excel or CSV file."
                : "The PDF supports English text. Use the Excel or CSV file for names in other scripts.");
        }
    }

    [HttpGet("accounts")]
    [RequirePermission(Permissions.Finance.BooksView, Permissions.Finance.SetupCategories)]
    public async Task<IActionResult> Chart([FromQuery] string? asOf, CancellationToken ct) => Ok(await ledger.ChartAsync(Date(asOf), ct));

    [HttpPost("accounts")]
    [RequirePermission(Permissions.Finance.BooksChart)]
    public async Task<IActionResult> CreateAccount([FromBody] LedgerAccountRequest? request, CancellationToken ct) => Map(await ledger.CreateAccountAsync(request ?? new(), ct));

    [HttpPut("accounts/{id:int}")]
    [RequirePermission(Permissions.Finance.BooksChart)]
    public async Task<IActionResult> UpdateAccount(int id, [FromBody] LedgerAccountRequest? request, CancellationToken ct) => Map(await ledger.UpdateAccountAsync(id, request ?? new(), ct));

    [HttpGet("trial-balance")]
    [RequirePermission(Permissions.Finance.BooksView)]
    [DownloadRequires(Permissions.Finance.BooksExport)]
    public async Task<IActionResult> TrialBalance([FromQuery] string? asOf, [FromQuery] string? format, CancellationToken ct) =>
        Format(format) is { } f
            ? await Download(async () => FinResult<FinReportFile>.Ok(await exports.TrialBalanceAsync(asOf, f, ct)))
            : Ok(await ledger.TrialBalanceAsync(Date(asOf), ct));

    [HttpGet("profit-and-loss")]
    [RequirePermission(Permissions.Finance.BooksView)]
    [DownloadRequires(Permissions.Finance.BooksExport)]
    public async Task<IActionResult> ProfitAndLoss([FromQuery] string? from, [FromQuery] string? to, [FromQuery] string? columns, [FromQuery] string? format, CancellationToken ct) =>
        Format(format) is { } f ? await Download(() => exports.ProfitAndLossAsync(from, to, columns, f, ct)) : Map(await ledger.ProfitAndLossAsync(from, to, columns, ct));

    [HttpGet("balance-sheet")]
    [RequirePermission(Permissions.Finance.BooksView)]
    [DownloadRequires(Permissions.Finance.BooksExport)]
    public async Task<IActionResult> BalanceSheet([FromQuery] string? asOf, [FromQuery] string? format, CancellationToken ct) =>
        Format(format) is { } f
            ? await Download(async () => FinResult<FinReportFile>.Ok(await exports.BalanceSheetAsync(asOf, f, ct)))
            : Ok(await ledger.BalanceSheetAsync(asOf, ct));

    [HttpGet("accounts/{id:int}/statement")]
    [RequirePermission(Permissions.Finance.BooksView)]
    [DownloadRequires(Permissions.Finance.BooksExport)]
    public async Task<IActionResult> Statement(int id, [FromQuery] string? from, [FromQuery] string? to, [FromQuery] string? format, CancellationToken ct) =>
        Format(format) is { } f ? await Download(() => exports.StatementAsync(id, from, to, f, ct)) : Map(await ledger.StatementAsync(id, from, to, ct));

    [HttpGet("journals")]
    [RequirePermission(Permissions.Finance.BooksView)]
    public async Task<IActionResult> Journals([FromQuery] string? from, [FromQuery] string? to, [FromQuery] string? source, [FromQuery] int? sourceId, [FromQuery] string? format, CancellationToken ct) =>
        Format(format) is { } f
            ? await Download(async () => FinResult<FinReportFile>.Ok(await exports.JournalsAsync(from, to, f, ct)))
            : Ok(await ledger.JournalsAsync(from, to, source, sourceId, ct));

    /// <summary>Post a journal by hand. It must balance, and cannot go in a locked month.</summary>
    [HttpPost("journals")]
    [RequirePermission(Permissions.Finance.BooksJournals)]
    public async Task<IActionResult> PostJournal([FromBody] ManualJournalRequest? request, CancellationToken ct) => Map(await ledger.PostManualAsync(request ?? new(), ct));

    [HttpPost("journals/{id:int}/reverse")]
    [RequirePermission(Permissions.Finance.BooksJournals)]
    public async Task<IActionResult> ReverseJournal(int id, [FromBody] FinVoidRequest? request, CancellationToken ct) => Map(await ledger.ReverseManualAsync(id, request?.Reason, ct));

    /// <summary>Whether the ledger agrees with the finance screens, account by account and partner by partner.</summary>
    [HttpGet("check")]
    [RequirePermission(Permissions.Finance.BooksView)]
    public async Task<IActionResult> Check(CancellationToken ct) => Ok(await ledger.CheckAsync(ct));

    [HttpGet("mappings")]
    [RequirePermission(Permissions.Finance.BooksView)]
    public async Task<IActionResult> Mappings(CancellationToken ct) => Ok(await ledger.MappingsAsync(ct));

    /// <summary>Administrator only: choose where a category, account or partner posts. The books are derived again so the past follows.</summary>
    [HttpPut("mappings/{kind}/{id:int}")]
    [RequirePermission(Permissions.Finance.BooksAdmin)]
    public async Task<IActionResult> SetMapping(string kind, int id, [FromBody] LedgerMappingRequest? request, CancellationToken ct) => Map(await ledger.SetMappingAsync(kind, id, request ?? new(), ct));

    /// <summary>Each financial year (1 January to 31 December) with its result and whether it is closed.</summary>
    [HttpGet("years")]
    [RequirePermission(Permissions.Finance.BooksView)]
    public async Task<IActionResult> Years(CancellationToken ct) => Ok(await ledger.YearsAsync(ct));

    /// <summary>Close a finished year: lock its months and move its income and expenses to retained earnings.</summary>
    [HttpPost("years/{year:int}/close")]
    [RequirePermission(Permissions.Finance.BooksCloseYear)]
    public async Task<IActionResult> CloseYear(int year, CancellationToken ct) => Map(await ledger.CloseYearAsync(year, ct));

    private const string YearEndUrl = "/finance/books?tab=year";

    /// <summary>Where a year stands with the partners: who has approved, and whether the signed-in user is a partner who still can.</summary>
    [HttpGet("years/{year:int}/approval")]
    [RequirePermission(Permissions.Finance.BooksView)]
    public async Task<IActionResult> YearApproval(int year, CancellationToken ct) => Map(await approvals.GetAsync(year, ct));

    /// <summary>Send a finished year to the partners for approval. Closing it waits until every active partner has approved.</summary>
    [HttpPost("years/{year:int}/approval/request")]
    [RequirePermission(Permissions.Finance.BooksCloseYear)]
    public async Task<IActionResult> RequestYearApproval(int year, CancellationToken ct)
    {
        var result = await approvals.RequestAsync(year, ct);
        if (result is { Status: 200, Value: { } sent })
            foreach (var partner in sent.Partners.Where(p => p.UserId is not null))
                await push.NotifyUserAsync(partner.UserId!.Value, new($"Approve the {year} accounts", $"The {year} year-end accounts are ready for your approval.", YearEndUrl), ct);
        return Map(result);
    }

    /// <summary>The signed-in partner approves the year, confirming with their own password.</summary>
    [HttpPost("years/{year:int}/approval/approve")]
    [RequirePermission(Permissions.Finance.BooksApproveYear)]
    public async Task<IActionResult> ApproveYear(int year, [FromBody] FinYearApproveRequest? request, CancellationToken ct)
    {
        var result = await approvals.ApproveAsync(year, request?.Password, request?.Signature, ct);
        await TellApproversIfCompleteAsync(year, result, ct);
        return Map(result);
    }

    /// <summary>A Manager records a partner's approval from the signed paper, with the scan if there is one.</summary>
    [HttpPost("years/{year:int}/approval/paper")]
    [RequirePermission(Permissions.Finance.BooksCloseYear)]
    [RequestSizeLimit(10_000_000)]
    public async Task<IActionResult> RecordPaperApproval(int year, [FromForm] FinYearPaperForm? form, CancellationToken ct)
    {
        var result = await approvals.RecordPaperAsync(year, form ?? new(), ct);
        await TellApproversIfCompleteAsync(year, result, ct);
        return Map(result);
    }

    private async Task TellApproversIfCompleteAsync(int year, FinResult<FinYearApprovalResponse> result, CancellationToken ct)
    {
        if (result is { Status: 200, Value.State: "Approved" })
            await push.NotifyPermissionAsync(Permissions.Finance.BooksCloseYear, new($"{year} approved by the partners", $"Every partner has approved {year}. It can be closed now.", YearEndUrl), null, ct);
    }

    /// <summary>The partners' discharge agreement for the year, with the figures and who has approved.</summary>
    [HttpGet("years/{year:int}/approval/agreement")]
    [RequirePermission(Permissions.Finance.BooksView)]
    public async Task<IActionResult> YearAgreement(int year, CancellationToken ct)
    {
        var data = await approvals.AgreementAsync(year, ct);
        if (data.Value is not { } agreementData) return Map(data);
        try
        {
            return File(agreement.Generate(agreementData), "application/pdf", $"Partners-Agreement-{year}.pdf");
        }
        catch (PdfTextNotSupportedException)
        {
            return Problem(statusCode: 422, title: "The PDF supports English text. A partner name uses another script.");
        }
    }

    /// <summary>The scan of a signed paper approval.</summary>
    [HttpGet("years/approvals/{approvalId:int}/file")]
    [RequirePermission(Permissions.Finance.BooksView)]
    public async Task<IActionResult> YearApprovalFile(int approvalId, CancellationToken ct)
    {
        var found = await approvals.OpenFileAsync(approvalId, ct);
        if (found is null) return Problem(statusCode: 404, title: "The file was not found.");
        Response.Headers.XContentTypeOptions = "nosniff";
        Response.Headers.ContentDisposition = $"inline; filename=\"approval{System.IO.Path.GetExtension(found.Value.File.StoredName)}\"";
        return File(found.Value.Content, found.Value.File.ContentType ?? "application/octet-stream");
    }

    /// <summary>Administrator only: undo the closing journal of the latest closed year, with a reason.</summary>
    [HttpPost("years/{year:int}/reopen")]
    [RequirePermission(Permissions.Finance.BooksAdmin)]
    public async Task<IActionResult> ReopenYear(int year, [FromBody] FinVoidRequest? request, CancellationToken ct) => Map(await ledger.ReopenYearAsync(year, request?.Reason, ct));

    /// <summary>Who owes the company money at a date: unpaid tax invoices by how late they are.</summary>
    [HttpGet("receivables")]
    [RequirePermission(Permissions.Finance.BooksView, Permissions.Finance.OverviewView)]
    public async Task<IActionResult> Receivables([FromQuery] string? asOf, CancellationToken ct) => Ok(await ledger.ReceivablesAsync(asOf, ct));

    /// <summary>What the company owes suppliers at a date: unpaid bills by how late they are.</summary>
    [HttpGet("payables")]
    [RequirePermission(Permissions.Finance.BooksView, Permissions.Finance.OverviewView)]
    public async Task<IActionResult> Payables([FromQuery] string? asOf, CancellationToken ct) => Ok(await ledger.PayablesAsync(asOf, ct));

    /// <summary>Journals set up to post every month (prepaid spreading, depreciation, accruals).</summary>
    [HttpGet("recurring")]
    [RequirePermission(Permissions.Finance.BooksView)]
    public async Task<IActionResult> Recurring(CancellationToken ct) => Ok(await ledger.RecurringAsync(ct));

    [HttpPost("recurring")]
    [RequirePermission(Permissions.Finance.BooksRecurring)]
    public async Task<IActionResult> CreateRecurring([FromBody] RecurringJournalRequest? request, CancellationToken ct) => Map(await ledger.CreateRecurringAsync(request ?? new(), ct));

    [HttpPost("recurring/{id:int}/stop")]
    [RequirePermission(Permissions.Finance.BooksRecurring)]
    public async Task<IActionResult> StopRecurring(int id, CancellationToken ct) => Map(await ledger.StopRecurringAsync(id, ct));

    /// <summary>Post every month that has come due. Months in a locked period are left and reported.</summary>
    [HttpPost("recurring/post-due")]
    [RequirePermission(Permissions.Finance.BooksRecurring)]
    public async Task<IActionResult> PostDueRecurring(CancellationToken ct) => Ok(await ledger.PostDueRecurringAsync(ct));

    [HttpPost("sync")]
    [RequirePermission(Permissions.Finance.BooksJournals)]
    public async Task<IActionResult> Sync(CancellationToken ct) => Ok(await ledger.SyncAsync(ct));

    /// <summary>Administrator only: derive every journal again, for when the mapping changed before the books went live.</summary>
    [HttpPost("rebuild")]
    [RequirePermission(Permissions.Finance.BooksAdmin)]
    public async Task<IActionResult> Rebuild(CancellationToken ct) => Map(await ledger.RebuildAsync(ct));
}
