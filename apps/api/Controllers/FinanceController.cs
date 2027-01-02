using HrPayroll.Api.Auth;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services;
using HrPayroll.Api.Services.Finance;
using HrPayroll.Api.Services.Push;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace HrPayroll.Api.Controllers;

/// <summary>Expense and income tracking: bank and cash accounts, categories and transfers. Managers and Administrators edit; the Partner reads.</summary>
[ApiController]
[ServiceFilter(typeof(LedgerSyncFilter))]
[Route("api/finance")]
public sealed class FinanceController(FinanceAccountService accounts, FinanceCategoryService categories, FinanceTransferService transfers, FinanceEntryService entries, FinancePeriodService periods, FinanceDashboardService dashboard, FinanceReportService reports, FinanceReportExportService reportExports, FinancePartnerService partners, FinancePayeeService payees, FinanceChequeService cheques, FinanceSubmitterService submitters, FinanceImportService imports, FinanceVatService vat, IPushNotifier push, IHttpContextAccessor http) : ControllerBase
{
    private IActionResult Map<T>(FinResult<T> result) => result.Status switch
    {
        200 => Ok(result.Value),
        201 => StatusCode(201, result.Value),
        400 => ValidationProblem(new ValidationProblemDetails(result.Errors!)),
        404 => Problem(statusCode: 404, title: result.Title ?? "Not found."),
        _ => Problem(statusCode: result.Status, title: result.Title),
    };

    [HttpGet("dashboard")]
    [RequirePermission(Permissions.Finance.OverviewView)]
    public async Task<IActionResult> Dashboard([FromQuery] int? days, CancellationToken ct) => Ok(await dashboard.GetAsync(days, ct));

    // --- Excel import ---------------------------------------------------------------------------------------

    private static string? ImportKind(string kind) => kind switch { "expenses" => FinEntryKinds.Expense, "income" => FinEntryKinds.Income, _ => null };

    [HttpGet("import/{kind}/template")]
    [RequirePermission(Permissions.Finance.ExpensesView, Permissions.Finance.IncomeView)]
    public async Task<IActionResult> ImportTemplate(string kind, CancellationToken ct) =>
        ImportKind(kind) is { } k
            ? File(await imports.TemplateAsync(k, ct), AttendanceExportService.ExcelType, $"{(k == FinEntryKinds.Income ? "Income" : "Expenses")}_import_template.xlsx")
            : Problem(statusCode: 404, title: "Import expenses or income.");

    /// <summary>Checks an uploaded Excel file row by row; with <c>commit=true</c> it also saves every good row, or none if any row is wrong.</summary>
    [HttpPost("import/{kind}")]
    [RequirePermission(Permissions.Finance.ExpensesImport, Permissions.Finance.IncomeImport)]
    [RequestSizeLimit(6_000_000)]
    public async Task<IActionResult> Import(string kind, [FromForm] IFormFile? file, [FromQuery] bool commit, CancellationToken ct)
    {
        if (ImportKind(kind) is not { } k) return Problem(statusCode: 404, title: "Import expenses or income.");
        if (!User.Can(k == FinEntryKinds.Income ? Permissions.Finance.IncomeImport : Permissions.Finance.ExpensesImport)) return Forbid();
        if (file is null || file.Length == 0) return ValidationProblem(new ValidationProblemDetails(new Dictionary<string, string[]> { ["file"] = ["Choose the Excel file."] }));
        if (file.Length > FinanceImportService.MaxBytes) return ValidationProblem(new ValidationProblemDetails(new Dictionary<string, string[]> { ["file"] = ["The file is larger than 5 MB."] }));
        await using var stream = file.OpenReadStream();
        var result = await imports.RunAsync(k, stream, commit, ct);
        // One message for the whole file: a phone is not buzzed once a row.
        if (commit && k == FinEntryKinds.Expense && !DecidesExpenses && result is { Value: { Imported: > 0 } imported })
            await TellApproversAsync("Expenses imported", $"{User.Identity?.Name}: {imported.Imported} expenses, AED {imported.ReadyTotal:N2}", ct);
        return Map(result);
    }

    /// <summary>Managers and the Administrator run the money, so their own entries are not news to each other.</summary>
    private bool DecidesExpenses => User.IsInRole(Roles.Manager) || User.IsInRole(Roles.Administrator);

    private Task TellApproversAsync(string title, string body, CancellationToken ct) =>
        push.NotifyPermissionAsync(Permissions.Finance.ExpensesApprove, new(title, body, "/finance/expenses"), FinanceRules.UserId(http), ct);

    // --- staff who may submit expenses, and approving what they submit ----------------------------------------

    [HttpGet("submitters")]
    [RequireAnyFinance]
    public async Task<IActionResult> Submitters(CancellationToken ct) => Ok(await submitters.ListAsync(ct));

    [HttpPut("submitters/{userId:int}")]
    [RequirePermission(Permissions.Finance.SetupStaff)]
    public async Task<IActionResult> SetSubmitter(int userId, [FromBody] FinSubmitterRequest? request, CancellationToken ct) => Map(await submitters.SetAsync(userId, request ?? new(), ct));

    /// <summary>How many staff expenses wait for a decision, for the approver's bell and menu badge.</summary>
    [HttpGet("expenses/pending-count")]
    [RequirePermission(Permissions.Finance.ExpensesApprove)]
    public async Task<IActionResult> PendingExpenseCount(CancellationToken ct) => Ok(new { count = await entries.PendingExpenseCountAsync(ct) });

    [HttpPost("expenses/{id:int}/approve")]
    [RequirePermission(Permissions.Finance.ExpensesApprove)]
    public async Task<IActionResult> ApproveExpense(int id, CancellationToken ct)
    {
        var result = await entries.ApproveAsync(id, ct);
        if (result is { Status: 200, Value: FinEntryResponse e })
            await push.NotifyUsernameAsync(e.CreatedBy, new("Expense approved", $"{e.Party}, AED {e.Amount:N2} ({e.EntryNo})", "/my-expenses"), ct);
        return Map(result);
    }

    [HttpPost("expenses/{id:int}/reject")]
    [RequirePermission(Permissions.Finance.ExpensesApprove)]
    public async Task<IActionResult> RejectExpense(int id, [FromBody] FinVoidRequest? request, CancellationToken ct)
    {
        var result = await entries.RejectAsync(id, request?.Reason, ct);
        if (result is { Status: 200, Value: FinEntryResponse e })
            await push.NotifyUsernameAsync(e.CreatedBy, new("Expense rejected", $"{e.Party}, AED {e.Amount:N2} ({e.EntryNo}): {e.VoidReason?.Replace("Rejected: ", "")}", "/my-expenses"), ct);
        return Map(result);
    }

    // --- VAT ---------------------------------------------------------------------------------------------------

    [HttpGet("tax-types")]
    [RequireAnyFinance]
    public async Task<IActionResult> TaxTypes(CancellationToken ct) => Ok(await categories.TaxTypesAsync(ct));

    /// <summary>The VAT return figures for a period, as JSON or as a download when <c>format</c> is xlsx, pdf or csv.</summary>
    [HttpGet("reports/vat")]
    [RequirePermission(Permissions.Finance.VatView)]
    [DownloadRequires(Permissions.Finance.VatExport)]
    public async Task<IActionResult> VatReport([FromQuery] string? from, [FromQuery] string? to, [FromQuery] string? format, CancellationToken ct)
    {
        var kind = (format ?? "json").ToLowerInvariant() switch { "json" => FinReportFormat.Json, "xlsx" => FinReportFormat.Excel, "pdf" => FinReportFormat.Pdf, "csv" => FinReportFormat.Csv, _ => (FinReportFormat?)null };
        if (kind is null) return ValidationProblem(new ValidationProblemDetails(new Dictionary<string, string[]> { ["format"] = ["Use json, xlsx, pdf or csv."] }));
        if (kind == FinReportFormat.Json) return Map(await vat.BuildAsync(from, to, ct));
        Response.Headers.CacheControl = "no-store";
        var file = await reportExports.VatAsync(from, to, kind.Value, ct);
        return file.Status == 200 ? File(file.Value!.Content, file.Value.ContentType, file.Value.FileName) : Map(file);
    }

    [HttpPut("categories/{id:int}/tax-default")]
    [RequirePermission(Permissions.Finance.SetupCategories)]
    public async Task<IActionResult> SetTaxDefault(int id, [FromBody] FinTaxDefaultRequest? request, CancellationToken ct) => Map(await categories.SetTaxDefaultAsync(id, request?.TaxTypeId, ct));

    // --- cheque register -------------------------------------------------------------------------------------

    [HttpGet("cheques")]
    [RequirePermission(Permissions.Finance.ChequesView)]
    public async Task<IActionResult> Cheques(
        [FromQuery] string? direction, [FromQuery] string? status, [FromQuery] bool openOnly, [FromQuery] string? from, [FromQuery] string? to,
        [FromQuery] int? accountId, [FromQuery] string? q, [FromQuery] int? page, [FromQuery] int? pageSize, CancellationToken ct)
    {
        if (page is < 1 or > 100000) ModelState.AddModelError("page", "Page must be between 1 and 100000.");
        if (pageSize is < 1 or > 500) ModelState.AddModelError("pageSize", "Page size must be between 1 and 500.");
        if (!ModelState.IsValid) return ValidationProblem(ModelState);
        return Ok(await cheques.ListAsync(new FinChequeFilter(direction, status, openOnly, from, to, accountId, q, page, pageSize ?? 50), ct));
    }

    [HttpGet("cheques/summary")]
    [RequirePermission(Permissions.Finance.ChequesView, Permissions.Finance.OverviewView, Permissions.Finance.AccountsView)]
    public async Task<IActionResult> ChequeSummary(CancellationToken ct) => Ok(await cheques.SummaryAsync(ct));

    [HttpGet("cheques/{id:int}")]
    [RequirePermission(Permissions.Finance.ChequesView)]
    public async Task<IActionResult> Cheque(int id, CancellationToken ct) => Map(await cheques.GetAsync(id, ct));

    [HttpPost("cheques")]
    [RequirePermission(Permissions.Finance.ChequesAdd)]
    public async Task<IActionResult> CreateCheque([FromBody] FinChequeRequest? request, CancellationToken ct) => Map(await cheques.CreateAsync(request ?? new(), ct));

    [HttpPut("cheques/{id:int}")]
    [RequirePermission(Permissions.Finance.ChequesEdit)]
    public async Task<IActionResult> UpdateCheque(int id, [FromBody] FinChequeRequest? request, CancellationToken ct) => Map(await cheques.UpdateAsync(id, request ?? new(), ct));

    // Adding a cheque attaches its photo straight after saving it, so whoever may add a cheque may add files; taking a file off is a change.
    [HttpPost("cheques/{id:int}/files")]
    [RequirePermission(Permissions.Finance.ChequesAdd, Permissions.Finance.ChequesEdit)]
    [RequestSizeLimit(30_000_000)]
    public async Task<IActionResult> AddChequeFiles(int id, [FromForm] List<IFormFile>? files, CancellationToken ct) => Map(await cheques.AddFilesAsync(id, files ?? [], ct));

    [HttpDelete("cheques/{id:int}/files/{fileId:int}")]
    [RequirePermission(Permissions.Finance.ChequesEdit)]
    public async Task<IActionResult> RemoveChequeFile(int id, int fileId, CancellationToken ct) => Map(await cheques.RemoveFileAsync(id, fileId, ct));

    [HttpGet("cheques/files/{fileId:int}")]
    [RequirePermission(Permissions.Finance.ChequesView)]
    public async Task<IActionResult> ChequeFile(int fileId, CancellationToken ct)
    {
        var found = await cheques.OpenFileAsync(fileId, ct);
        if (found is null) return Problem(statusCode: 404, title: "The file was not found.");
        Response.Headers.XContentTypeOptions = "nosniff";
        Response.Headers.ContentDisposition = $"inline; filename=\"cheque{System.IO.Path.GetExtension(found.Value.File.StoredName)}\"";
        return File(found.Value.Content, found.Value.File.ContentType);
    }

    [HttpPost("cheques/{id:int}/status")]
    [RequirePermission(Permissions.Finance.ChequesStatus)]
    public async Task<IActionResult> ChequeStatus(int id, [FromBody] FinChequeStatusRequest? request, CancellationToken ct) => Map(await cheques.ChangeStatusAsync(id, request ?? new(), ct));

    // --- payees: the people and companies paid or received from -----------------------------------------------

    [HttpGet("payees")]
    [RequireAnyFinance]
    public async Task<IActionResult> Payees([FromQuery] string? kind, [FromQuery] bool includeInactive, CancellationToken ct) => Ok(await payees.ListAsync(kind, includeInactive, ct));

    [HttpPost("payees")]
    [RequirePermission(Permissions.Finance.PayeesManage)]
    public async Task<IActionResult> CreatePayee([FromBody] FinPayeeRequest? request, CancellationToken ct) => Map(await payees.CreateAsync(request ?? new(), ct));

    [HttpPut("payees/{id:int}")]
    [RequirePermission(Permissions.Finance.PayeesManage)]
    public async Task<IActionResult> UpdatePayee(int id, [FromBody] FinPayeeRequest? request, CancellationToken ct) => Map(await payees.UpdateAsync(id, request ?? new(), ct));

    [HttpGet("clients")]
    [RequireAnyFinance]
    public async Task<IActionResult> Clients(CancellationToken ct) => Ok(await payees.ClientsAsync(ct));

    // --- partners and their capital ---------------------------------------------------------------------------

    [HttpGet("partners")]
    [RequirePermission(Permissions.Finance.PartnersView, Permissions.Finance.OverviewView, Permissions.Finance.ReportsView)]
    public async Task<IActionResult> Partners(CancellationToken ct) => Ok(await partners.ListAsync(ct));

    [HttpPost("partners")]
    [RequirePermission(Permissions.Finance.PartnersManage)]
    public async Task<IActionResult> CreatePartner([FromBody] FinPartnerRequest? request, CancellationToken ct) => Map(await partners.CreateAsync(request ?? new(), ct));

    [HttpPut("partners/{id:int}")]
    [RequirePermission(Permissions.Finance.PartnersManage)]
    public async Task<IActionResult> UpdatePartner(int id, [FromBody] FinPartnerRequest? request, CancellationToken ct) => Map(await partners.UpdateAsync(id, request ?? new(), ct));

    /// <summary>Capital put in and paid back, newest first; the total is what is left.</summary>
    [HttpGet("capital")]
    [RequirePermission(Permissions.Finance.PartnersView, Permissions.Finance.OverviewView, Permissions.Finance.ReportsView)]
    public async Task<IActionResult> Capital(
        [FromQuery] string? from, [FromQuery] string? to, [FromQuery] int? partnerId, [FromQuery] int? accountId, [FromQuery] bool includeVoided, CancellationToken ct) =>
        Ok(await entries.ListAsync(FinEntryKinds.CapitalKinds, new FinEntryFilter(from, to, null, accountId, null, null, null, includeVoided, partnerId), ct));

    [HttpPost("capital/contributions")]
    [RequirePermission(Permissions.Finance.PartnersCapital)]
    [RequestSizeLimit(30_000_000)]
    public async Task<IActionResult> AddCapital([FromForm] FinExpenseForm? form, CancellationToken ct) =>
        Map(await entries.CreateAsync(FinEntryKinds.Capital, form ?? new(), ct));

    [HttpPost("capital/returns")]
    [RequirePermission(Permissions.Finance.PartnersCapital)]
    [RequestSizeLimit(30_000_000)]
    public async Task<IActionResult> ReturnCapital([FromForm] FinExpenseForm? form, CancellationToken ct) =>
        Map(await entries.CreateAsync(FinEntryKinds.CapitalOut, form ?? new(), ct));

    [HttpGet("capital/{id:int}")]
    [RequirePermission(Permissions.Finance.PartnersView)]
    public async Task<IActionResult> CapitalEntry(int id, CancellationToken ct) =>
        await entries.KindOfAsync(id, ct) is { } kind && FinEntryKinds.IsCapital(kind)
            ? Map(await entries.GetAsync(kind, id, ct)) : Problem(statusCode: 404, title: "The capital entry was not found.");

    [HttpPut("capital/{id:int}")]
    [RequirePermission(Permissions.Finance.PartnersCapital)]
    [RequestSizeLimit(30_000_000)]
    public async Task<IActionResult> CorrectCapital(int id, [FromForm] FinExpenseForm? form, CancellationToken ct) =>
        await entries.KindOfAsync(id, ct) is { } kind && FinEntryKinds.IsCapital(kind)
            ? Map(await entries.CorrectAsync(kind, id, form ?? new(), ct)) : Problem(statusCode: 404, title: "The capital entry was not found.");

    [HttpPost("capital/{id:int}/void")]
    [RequirePermission(Permissions.Finance.PartnersCapital)]
    public async Task<IActionResult> VoidCapital(int id, [FromBody] FinVoidRequest? request, CancellationToken ct) =>
        await entries.KindOfAsync(id, ct) is { } kind && FinEntryKinds.IsCapital(kind)
            ? Map(await entries.VoidAsync(kind, id, request?.Reason, ct)) : Problem(statusCode: 404, title: "The capital entry was not found.");

    // --- reports ----------------------------------------------------------------------------------------------

    /// <summary>The period statement as JSON, or as a download when <c>format</c> is xlsx, pdf or csv.</summary>
    [HttpGet("reports/summary")]
    [RequirePermission(Permissions.Finance.ReportsView, Permissions.Finance.OverviewView)]
    [DownloadRequires(Permissions.Finance.ReportsExport)]
    public async Task<IActionResult> ReportSummary([FromQuery] string? from, [FromQuery] string? to, [FromQuery] string? format, [FromQuery] string? granularity, CancellationToken ct)
    {
        var kind = (format ?? "json").ToLowerInvariant() switch
        {
            "json" => FinReportFormat.Json, "xlsx" => FinReportFormat.Excel, "pdf" => FinReportFormat.Pdf, "csv" => FinReportFormat.Csv, _ => (FinReportFormat?)null,
        };
        if (kind is null) return ValidationProblem(new ValidationProblemDetails(new Dictionary<string, string[]> { ["format"] = ["Use json, xlsx, pdf or csv."] }));
        if (kind == FinReportFormat.Json) return Map(await reports.BuildAsync(from, to, ct, granularity));

        Response.Headers.CacheControl = "no-store";
        try
        {
            var file = await reportExports.ExportAsync(from, to, kind.Value, ct, granularity);
            return file.Status == 200 ? File(file.Value!.Content, file.Value.ContentType, file.Value.FileName) : Map(file);
        }
        catch (PdfTextNotSupportedException e)
        {
            return Problem(statusCode: 422, title: e.Text is { } text
                ? $"The PDF cannot print this text: \"{(text.Length > 80 ? text[..80] + "..." : text)}\". Change it, or use the Excel or CSV file."
                : "The PDF supports English text. Use the Excel or CSV file for names in other scripts.");
        }
    }

    // --- accounts --------------------------------------------------------------------------------------------

    [HttpGet("accounts")]
    [RequireAccountChoice]
    public async Task<IActionResult> Accounts([FromQuery] bool includeInactive, CancellationToken ct)
    {
        var list = await accounts.ListAsync(includeInactive, ct);
        if (RequireAnyFinanceAttribute.Keys.Any(User.Can)) return Ok(list);
        // Choosing where a payment comes from needs the account's name, not what is in it.
        return Ok(list.Select(a => a with
        {
            BankName = null, AccountNumber = null, Iban = null, OpeningBalance = 0m, Balance = 0m, BankBalance = 0m, UnclearedCheques = 0m,
            EntryCount = 0, HolderUserId = null, HolderName = null,
        }));
    }

    [HttpPost("accounts")]
    [RequirePermission(Permissions.Finance.AccountsManage, Permissions.Finance.PettyCashManage)]
    public async Task<IActionResult> CreateAccount([FromBody] FinAccountRequest? request, CancellationToken ct) =>
        request?.Kind == FinAccountKinds.Custody || User.Can(Permissions.Finance.AccountsManage)
            ? Map(await accounts.CreateAsync(request ?? new(), ct))
            : Forbid();

    [HttpPut("accounts/{id:int}")]
    [RequirePermission(Permissions.Finance.AccountsManage)]
    public async Task<IActionResult> UpdateAccount(int id, [FromBody] FinAccountRequest? request, CancellationToken ct) =>
        Map(await accounts.UpdateAsync(id, request ?? new(), ct));

    [HttpPost("accounts/{id:int}/deactivate")]
    [RequirePermission(Permissions.Finance.AccountsManage)]
    public async Task<IActionResult> DeactivateAccount(int id, CancellationToken ct) => Map(await accounts.SetActiveAsync(id, false, ct));

    [HttpPost("accounts/{id:int}/activate")]
    [RequirePermission(Permissions.Finance.AccountsManage)]
    public async Task<IActionResult> ActivateAccount(int id, CancellationToken ct) => Map(await accounts.SetActiveAsync(id, true, ct));

    // --- categories ------------------------------------------------------------------------------------------

    [HttpGet("categories")]
    [RequireAnyFinance]
    public async Task<IActionResult> Categories([FromQuery] string? kind, [FromQuery] bool includeInactive, CancellationToken ct) =>
        Ok(await categories.ListAsync(kind, includeInactive, ct));

    [HttpPost("categories")]
    [RequirePermission(Permissions.Finance.SetupCategories)]
    public async Task<IActionResult> CreateCategory([FromBody] FinCategoryRequest? request, CancellationToken ct) =>
        Map(await categories.CreateAsync(request ?? new(), ct));

    [HttpPut("categories/{id:int}")]
    [RequirePermission(Permissions.Finance.SetupCategories)]
    public async Task<IActionResult> UpdateCategory(int id, [FromBody] FinCategoryRequest? request, CancellationToken ct) =>
        Map(await categories.UpdateAsync(id, request ?? new(), ct));

    // --- expenses ---------------------------------------------------------------------------------------------

    [HttpGet("expenses")]
    [RequirePermission(Permissions.Finance.ExpensesView)]
    public async Task<IActionResult> Expenses(
        [FromQuery] string? from, [FromQuery] string? to, [FromQuery] int? categoryId, [FromQuery] int? accountId,
        [FromQuery] decimal? min, [FromQuery] decimal? max, [FromQuery] string? q, [FromQuery] bool includeVoided, [FromQuery] int? payeeId,
        [FromQuery] string? status, [FromQuery] int? page, [FromQuery] int? pageSize, [FromQuery] string? sortBy, [FromQuery] string? sortDirection, [FromQuery] bool missingDocuments, CancellationToken ct) =>
        await ListEntriesAsync(FinEntryKinds.Expense, new FinEntryFilter(from, to, categoryId, accountId, min, max, q, includeVoided, null, payeeId,
            Status: status, Page: page, PageSize: pageSize ?? 50, SortBy: sortBy, SortDirection: sortDirection, MissingDocuments: missingDocuments), ct);

    private async Task<IActionResult> ListEntriesAsync(string kind, FinEntryFilter filter, CancellationToken ct)
    {
        if (filter.Status is not null && filter.Status is not ("Active" or "Pending" or "Voided")) ModelState.AddModelError("status", "Choose a valid status.");
        if (kind == FinEntryKinds.Income && filter.Status == "Pending") ModelState.AddModelError("status", "Income has no pending approval view.");
        if (filter.Page is < 1 or > 100000) ModelState.AddModelError("page", "Page must be between 1 and 100000.");
        if (filter.PageSize is < 1 or > 500) ModelState.AddModelError("pageSize", "Page size must be between 1 and 500.");
        if (filter.SortBy is not null && filter.SortBy is not ("date" or "party" or "category" or "account" or "amount")) ModelState.AddModelError("sortBy", "Choose a valid sort column.");
        if (filter.SortDirection is not null && filter.SortDirection is not ("asc" or "desc")) ModelState.AddModelError("sortDirection", "Choose ascending or descending order.");
        if (!ModelState.IsValid) return ValidationProblem(ModelState);
        return Ok(await entries.ListAsync(kind, filter, ct));
    }

    [HttpGet("expenses/{id:int}")]
    [RequirePermission(Permissions.Finance.ExpensesView)]
    public async Task<IActionResult> Expense(int id, CancellationToken ct) => Map(await entries.GetAsync(FinEntryKinds.Expense, id, ct));

    [HttpPost("expenses/{id:int}/payment-proof")]
    [RequirePermission(Permissions.Finance.ExpensesEdit)]
    [RequestSizeLimit(60_000_000)]
    public async Task<IActionResult> AddSalaryProof(int id, [FromForm] List<IFormFile>? files, CancellationToken ct) =>
        Map(await entries.AddSalaryProofAsync(id, files ?? [], ct));

    [HttpPost("expenses")]
    [RequirePermission(Permissions.Finance.ExpensesCreate)]
    [RequestSizeLimit(30_000_000)]
    public async Task<IActionResult> CreateExpense([FromForm] FinExpenseForm? form, CancellationToken ct)
    {
        var result = await entries.CreateAsync(FinEntryKinds.Expense, form ?? new(), ct);
        // Saved straight into the books, so nothing waits for a decision; a Manager is still told what was added.
        if (!DecidesExpenses && result is { Status: 201, Value: { } e })
            await TellApproversAsync("Expense added", $"{e.CreatedBy}: {e.Party}, AED {e.Amount:N2} ({e.EntryNo})", ct);
        return Map(result);
    }

    [HttpPut("expenses/{id:int}")]
    [RequirePermission(Permissions.Finance.ExpensesEdit)]
    [RequestSizeLimit(30_000_000)]
    public async Task<IActionResult> CorrectExpense(int id, [FromForm] FinExpenseForm? form, CancellationToken ct) =>
        Map(await entries.CorrectAsync(FinEntryKinds.Expense, id, form ?? new(), ct));

    [HttpPost("expenses/{id:int}/void")]
    [RequirePermission(Permissions.Finance.ExpensesVoid)]
    public async Task<IActionResult> VoidExpense(int id, [FromBody] FinVoidRequest? request, CancellationToken ct) =>
        Map(await entries.VoidAsync(FinEntryKinds.Expense, id, request?.Reason, ct));

    [HttpGet("expenses/parties")]
    [RequirePermission(Permissions.Finance.ExpensesView)]
    public async Task<IActionResult> ExpenseParties(CancellationToken ct) => Ok(await entries.PartiesAsync(FinEntryKinds.Expense, ct));

    // --- income -----------------------------------------------------------------------------------------------

    [HttpGet("income")]
    [RequirePermission(Permissions.Finance.IncomeView)]
    public async Task<IActionResult> Income(
        [FromQuery] string? from, [FromQuery] string? to, [FromQuery] int? categoryId, [FromQuery] int? accountId,
        [FromQuery] decimal? min, [FromQuery] decimal? max, [FromQuery] string? q, [FromQuery] bool includeVoided, [FromQuery] int? payeeId,
        [FromQuery] string? status, [FromQuery] int? page, [FromQuery] int? pageSize, [FromQuery] string? sortBy, [FromQuery] string? sortDirection, CancellationToken ct) =>
        await ListEntriesAsync(FinEntryKinds.Income, new FinEntryFilter(from, to, categoryId, accountId, min, max, q, includeVoided, null, payeeId,
            Status: status, Page: page, PageSize: pageSize ?? 50, SortBy: sortBy, SortDirection: sortDirection), ct);

    [HttpGet("income/{id:int}")]
    [RequirePermission(Permissions.Finance.IncomeView)]
    public async Task<IActionResult> IncomeEntry(int id, CancellationToken ct) => Map(await entries.GetAsync(FinEntryKinds.Income, id, ct));

    [HttpPost("income")]
    [RequirePermission(Permissions.Finance.IncomeCreate)]
    [RequestSizeLimit(30_000_000)]
    public async Task<IActionResult> CreateIncome([FromForm] FinExpenseForm? form, CancellationToken ct) =>
        Map(await entries.CreateAsync(FinEntryKinds.Income, form ?? new(), ct));

    [HttpPut("income/{id:int}")]
    [RequirePermission(Permissions.Finance.IncomeEdit)]
    [RequestSizeLimit(30_000_000)]
    public async Task<IActionResult> CorrectIncome(int id, [FromForm] FinExpenseForm? form, CancellationToken ct) =>
        Map(await entries.CorrectAsync(FinEntryKinds.Income, id, form ?? new(), ct));

    [HttpPost("income/{id:int}/void")]
    [RequirePermission(Permissions.Finance.IncomeVoid)]
    public async Task<IActionResult> VoidIncome(int id, [FromBody] FinVoidRequest? request, CancellationToken ct) =>
        Map(await entries.VoidAsync(FinEntryKinds.Income, id, request?.Reason, ct));

    [HttpGet("income/parties")]
    [RequirePermission(Permissions.Finance.IncomeView)]
    public async Task<IActionResult> IncomeParties(CancellationToken ct) => Ok(await entries.PartiesAsync(FinEntryKinds.Income, ct));

    [HttpGet("attachments/{id:int}")]
    [RequirePermission(Permissions.Finance.ExpensesView, Permissions.Finance.IncomeView, Permissions.Finance.PartnersView, Permissions.Finance.BillsView)]
    public async Task<IActionResult> Attachment(int id, CancellationToken ct)
    {
        var found = await entries.OpenAttachmentAsync(id, ct);
        if (found is null) return Problem(statusCode: 404, title: "The file was not found.");
        Response.Headers.XContentTypeOptions = "nosniff";
        Response.Headers.ContentDisposition = $"inline; filename=\"receipt{Path.GetExtension(found.Value.Attachment.StoredName)}\"";
        return File(found.Value.Content, found.Value.Attachment.ContentType);
    }

    // --- month locks ------------------------------------------------------------------------------------------

    [HttpGet("month-locks")]
    [RequireAnyFinance]
    public async Task<IActionResult> MonthLocks(CancellationToken ct) => Ok(await periods.ListAsync(ct));

    [HttpPost("month-locks/{month}/lock")]
    [RequirePermission(Permissions.Finance.SetupMonthLock)]
    public async Task<IActionResult> LockMonth(string month, CancellationToken ct) => Map(await periods.LockAsync(month, ct));

    [HttpPost("month-locks/{month}/unlock")]
    [RequirePermission(Permissions.Finance.SetupMonthLock)]
    public async Task<IActionResult> UnlockMonth(string month, [FromBody] FinVoidRequest? request, CancellationToken ct) =>
        Map(await periods.UnlockAsync(month, request?.Reason, ct));

    // --- transfers -------------------------------------------------------------------------------------------

    [HttpGet("transfers")]
    [RequirePermission(Permissions.Finance.AccountsView, Permissions.Finance.PettyCashView)]
    public async Task<IActionResult> Transfers(
        [FromQuery] string? from, [FromQuery] string? to, [FromQuery] int? accountId, [FromQuery] bool includeVoided, CancellationToken ct) =>
        Ok(await transfers.ListAsync(from, to, accountId, includeVoided, ct));

    [HttpPut("transfers/{id:int}")]
    [RequirePermission(Permissions.Finance.AccountsTransfer)]
    public async Task<IActionResult> CorrectTransfer(int id, [FromBody] FinTransferRequest? request, CancellationToken ct) =>
        Map(await transfers.CorrectAsync(id, request ?? new(), ct));

    [HttpPost("transfers/{id:int}/void")]
    [RequirePermission(Permissions.Finance.AccountsTransfer)]
    public async Task<IActionResult> VoidTransfer(int id, [FromBody] FinVoidRequest? request, CancellationToken ct) =>
        Map(await transfers.VoidAsync(id, request?.Reason, ct));

    [HttpPost("transfers")]
    [RequirePermission(Permissions.Finance.AccountsTransfer, Permissions.Finance.PettyCashManage)]
    public async Task<IActionResult> CreateTransfer([FromBody] FinTransferRequest? request, CancellationToken ct) =>
        await transfers.TouchesPettyCashAsync(request, ct) || User.Can(Permissions.Finance.AccountsTransfer)
            ? Map(await transfers.CreateAsync(request ?? new(), ct))
            : Forbid();
}
