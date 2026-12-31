namespace HrPayroll.Api.Dtos;

// Expense and income tracking (Phase 3, stage 3). Dates travel as yyyy-MM-dd text; money is AED with 2 decimals.

public sealed record FinAccountResponse(
    int Id, string Name, string Kind, string? BankName, string? AccountNumber, string? Iban,
    decimal OpeningBalance, string OpeningDate, bool IsActive, int SortOrder, decimal Balance, int EntryCount, bool StaffCanUse = false, int? HolderUserId = null, string? HolderName = null,
    decimal UnclearedCheques = 0m, decimal BankBalance = 0m);

/// <summary>Missing fields are answered with field messages, so every property is nullable.</summary>
public sealed class FinAccountRequest
{
    public string? Name { get; init; }
    public string? Kind { get; init; }
    public string? BankName { get; init; }
    public string? AccountNumber { get; init; }
    public string? Iban { get; init; }
    public decimal? OpeningBalance { get; init; }
    public string? OpeningDate { get; init; }
    public int? SortOrder { get; init; }

    /// <summary>Whether staff allowed to submit expenses may pick this account.</summary>
    public bool? StaffCanUse { get; init; }

    /// <summary>For a Custody account: the office staff login that holds the cash.</summary>
    public int? HolderUserId { get; init; }
}

public sealed record FinCategoryResponse(int Id, string Kind, string Name, bool IsActive, int UseCount, int? DefaultTaxTypeId = null, bool NoVat = false, bool IsSystem = false);

public sealed record FinTaxTypeResponse(int Id, string Name, string Treatment, decimal Rate);

/// <summary>Create uses <c>Kind</c> and <c>Name</c>. Update uses <c>Name</c> and <c>IsActive</c>; the kind never changes.</summary>
public sealed class FinCategoryRequest
{
    public string? Kind { get; init; }
    public string? Name { get; init; }
    public bool? IsActive { get; init; }
}

public sealed record FinTransferResponse(
    int Id, string TransferNo, string TransferDate, int FromAccountId, string FromAccountName, int ToAccountId, string ToAccountName,
    decimal Amount, string? Reference, string? Notes, string Status, string? VoidReason, string CreatedBy, DateTime CreatedUtc);

public sealed class FinTransferRequest
{
    public string? TransferDate { get; init; }
    public int? FromAccountId { get; init; }
    public int? ToAccountId { get; init; }
    public decimal? Amount { get; init; }
    public string? Reference { get; init; }
    public string? Notes { get; init; }
}

public sealed record FinAttachmentResponse(int Id, string FileName, string ContentType, long SizeBytes);

/// <summary>One category's part of an entry. The lines of an entry add up to its amount.</summary>
public sealed record FinEntryLineResponse(int CategoryId, string CategoryName, decimal Amount, string? Note);

public sealed record FinPayeeResponse(
    int Id, string Kind, string Name, int? DefaultCategoryId, string? DefaultCategoryName, string? Phone, string? TaxNumber, string? Notes,
    bool IsActive, int EntryCount, decimal Total);

/// <summary>Create uses every field. Update changes the name, default category, contact details and <c>IsActive</c>; the kind never changes.</summary>
public sealed class FinPayeeRequest
{
    public string? Kind { get; init; }
    public string? Name { get; init; }
    public int? DefaultCategoryId { get; init; }
    public string? Phone { get; init; }
    public string? TaxNumber { get; init; }
    public string? Notes { get; init; }
    public bool? IsActive { get; init; }
}

public sealed record FinEntryResponse(
    int Id, string Kind, string EntryNo, string EntryDate, int CategoryId, string CategoryName, string Party, int AccountId, string AccountName,
    decimal Amount, string? Reference, string? Notes, string Status, string? VoidReason, string CreatedBy, DateTime CreatedUtc,
    IReadOnlyList<FinAttachmentResponse> Attachments,
    string? VoidedBy = null, DateTime? VoidedUtc = null, int? ReplacesEntryId = null, string? ReplacesEntryNo = null, string? ReplacedByEntryNo = null, int? PartnerId = null,
    int? PayeeId = null, IReadOnlyList<FinEntryLineResponse>? Lines = null,
    int? TaxTypeId = null, decimal TaxRate = 0m, decimal TaxAmount = 0m, bool TaxInclusive = true, int? InvoiceId = null, int? BillId = null, decimal RecoverableTaxPercent = 100m, int? ClientId = null, int? AdvanceWorkerId = null, bool IsSalary = false, string? NoReceiptReason = null, bool NoVatChosen = false);

/// <summary>The filtered expenses, newest first, with their total. Voided rows are listed only when asked for and never counted in the total.</summary>
public sealed record FinEntryList(IReadOnlyList<FinEntryResponse> Items, decimal Total, int Count, bool Truncated, int PendingCount = 0, decimal PendingTotal = 0m, int MatchingCount = 0, int MissingDocumentCount = 0, int VoidedCount = 0);

/// <summary>Multipart form: the fields plus the receipt files.</summary>
public sealed class FinExpenseForm
{
    public string? EntryDate { get; init; }
    public int? CategoryId { get; init; }
    public string? Party { get; init; }
    public int? AccountId { get; init; }
    public decimal? Amount { get; init; }
    public string? Reference { get; init; }
    public string? Notes { get; init; }

    /// <summary>Capital only: the partner who put the money in or took it back.</summary>
    public int? PartnerId { get; init; }

    /// <summary>The saved payee picked for this entry, if any.</summary>
    public int? PayeeId { get; init; }

    /// <summary>Income only: the client picked from the shared list. Without it, a name that matches a client links to them.</summary>
    public int? ClientId { get; init; }

    /// <summary>Optional JSON list <c>[{"categoryId":1,"amount":2000,"note":"Deposit"}]</c>: splits the amount between categories. Without it the entry has one line, <see cref="CategoryId"/>.</summary>
    public string? LinesJson { get; init; }

    /// <summary>The VAT treatment: an id, 0 for "no VAT recorded", or left out to use the category's default.</summary>
    public int? TaxTypeId { get; init; }

    /// <summary>Whether the amount typed already contains the VAT (the default) or the VAT is added on top. Reverse charge ignores it.</summary>
    public bool? TaxInclusive { get; init; }
    public decimal RecoverableTaxPercent { get; init; } = 100m;

    /// <summary>An expense with no receipt or invoice to attach: why. Required then; ignored when papers are attached.</summary>
    public string? NoReceiptReason { get; init; }
    public IFormFileCollection? Files { get; init; }

    /// <summary>When correcting: the receipts of the original entry to keep. Others are left behind with the voided original.</summary>
    public List<int>? KeepAttachmentIds { get; init; }
}

public sealed record FinMonthLockResponse(string Month, bool IsLocked, string? LockedBy, DateTime? LockedUtc, string? UnlockedBy, DateTime? UnlockedUtc, string? UnlockReason);

public sealed class FinVoidRequest
{
    public string? Reason { get; init; }
}

/// <summary>Income and expense over a stretch of days, plus the net. Transfers and voided rows are left out.</summary>
public sealed record FinPeriodTotals(decimal Income, decimal Expense, decimal Net);

public sealed record FinDashboardBucket(string Start, string Label, decimal Income, decimal Expense);

/// <summary>Share is a percentage with one decimal; the shares of the list add up to exactly 100.0.</summary>
public sealed record FinDashboardCategory(int? CategoryId, string Name, decimal Amount, decimal Share);

public sealed record FinDashboardPartner(int Id, string Name, decimal NetCapital, decimal Share);

/// <summary>The partners' capital as it stands today, so the money in the accounts can be told apart from the money partners put in.</summary>
public sealed record FinDashboardCapital(decimal Total, IReadOnlyList<FinDashboardPartner> Partners);

public sealed record FinDashboardEntry(int Id, string Kind, string EntryNo, string EntryDate, string CategoryName, string Party, string AccountName, decimal Amount);

/// <summary>Everything the finance overview shows, worked out by the server for one period ending today.</summary>
public sealed record FinDashboardResponse(
    int Days, string From, string To, decimal TotalBalance, IReadOnlyList<FinAccountResponse> Accounts,
    FinPeriodTotals Current, FinPeriodTotals Previous, string Granularity, IReadOnlyList<FinDashboardBucket> Buckets,
    IReadOnlyList<FinDashboardCategory> Spending, IReadOnlyList<FinDashboardEntry> Latest, FinDashboardCapital? Capital = null);

/// <summary>One account's statement for a period: where it started, what moved, where it ended.</summary>
public sealed record FinReportAccount(
    int AccountId, string Name, string Kind, bool IsActive, decimal Opening, decimal Income, decimal Expense, decimal TransfersIn, decimal TransfersOut, decimal Closing,
    decimal Capital = 0m);

public sealed record FinReportTotals(decimal Opening, decimal Income, decimal Expense, decimal TransfersIn, decimal TransfersOut, decimal Closing, decimal Capital = 0m);

/// <summary>A partner's capital over the period: at the start, added, returned, at the end, and the share of everyone's capital at the end.</summary>
public sealed record FinReportPartner(int PartnerId, string Name, decimal Opening, decimal Added, decimal Returned, decimal Closing, decimal Share);

/// <summary>Share is a percentage with one decimal; the shares of the list add up to exactly 100.0.</summary>
public sealed record FinReportCategory(int CategoryId, string Name, decimal Amount, int Count, decimal Share);

public sealed record FinReportEntry(string Date, string EntryNo, string Kind, string Category, string Party, string Account, string? Reference, decimal Amount);

/// <summary>One calendar month inside the report period: what was recorded in it, and whether it has been locked (checked and closed).</summary>
public sealed record FinReportMonth(string Month, int Entries, decimal Income, decimal Expense, decimal Net, decimal Capital, bool IsLocked, string? LockedBy, DateTime? LockedUtc);

/// <summary>Who money was paid to or received from over the period. Share is a percentage with one decimal; the shares of the list add up to exactly 100.0.</summary>
public sealed record FinReportPayee(string Name, decimal Amount, int Count, decimal Share);

/// <summary>What each person entered over the period: how many entries, and the income and expenses among them.</summary>
public sealed record FinReportEnteredBy(string Name, int Entries, decimal Income, decimal Expense);

/// <summary>
/// Where the money came from and went, for the period. <c>Operating</c> = income less expenses; <c>Financing</c> = capital put in less capital paid back.
/// <c>Other</c> is whatever else moved the total (normally zero; an account that opened inside the period adds its opening balance). <c>NetChange</c> = <c>Closing</c> less <c>Opening</c>.
/// </summary>
public sealed record FinCashFlow(
    decimal Opening, decimal Income, decimal Expense, decimal Operating, decimal CapitalIn, decimal CapitalOut, decimal Financing, decimal Other, decimal NetChange, decimal Closing);

/// <summary>The period report. Identical figures go into the screen, the Excel file, the PDF and the CSV.</summary>
public sealed record FinReport(
    string From, string To, IReadOnlyList<FinReportAccount> Accounts, FinReportTotals Totals, FinPeriodTotals Period,
    IReadOnlyList<FinReportCategory> IncomeCategories, IReadOnlyList<FinReportCategory> ExpenseCategories, int EntryCount,
    IReadOnlyList<FinReportPartner>? Partners = null, IReadOnlyList<FinReportMonth>? Months = null,
    IReadOnlyList<FinReportPayee>? ExpensePayees = null, IReadOnlyList<FinReportPayee>? IncomePayees = null,
    IReadOnlyList<FinReportEnteredBy>? EnteredBy = null, FinCashFlow? CashFlow = null, string Granularity = "month");

/// <summary>
/// A partner and the capital figures worked out for them. <c>NetCapital</c> = opening capital + capital added - capital returned,
/// and <c>Share</c> is that as a percentage of every partner's net capital (two decimals, all shares add up to 100.00).
/// </summary>
public sealed record FinPartnerResponse(
    int Id, string Name, decimal OpeningCapital, bool IsActive, int SortOrder, decimal Added, decimal Returned, decimal NetCapital, decimal Share,
    int MovementCount, string? LastMovementDate, int? UserId = null, string? UserName = null, string? IdNumber = null);

/// <summary>A user a partner can be linked to, so they approve the year-end with their own login.</summary>
public sealed record FinPartnerLogin(int Id, string Username, string Role);

public sealed record FinPartnersResponse(IReadOnlyList<FinPartnerResponse> Partners, decimal TotalCapital, IReadOnlyList<FinPartnerLogin>? Logins = null);

/// <summary>Missing fields are answered with field messages, so every property is nullable.</summary>
public sealed class FinPartnerRequest
{
    public string? Name { get; init; }
    public decimal? OpeningCapital { get; init; }
    public bool? IsActive { get; init; }
    public int? SortOrder { get; init; }

    /// <summary>The login this partner approves the year-end with. Left out, the link stays as it is; <see cref="ClearUserId"/> removes it.</summary>
    public int? UserId { get; init; }
    public bool? ClearUserId { get; init; }

    /// <summary>Emirates ID or passport number. Left out, it stays as it is; an empty value clears it.</summary>
    public string? IdNumber { get; init; }
}

/// <summary>A cheque with the account it is drawn on, what it is linked to and the statuses it may move to next.</summary>
public sealed record FinChequeResponse(
    int Id, string Direction, string Serial, decimal Amount, string PartyName, string IssueDate, string DueDate, int AccountId, string AccountName,
    string Status, string? StatusDate, string? StatusNote, int? EntryId, string? EntryNo, string? Notes, bool IsOpen, bool IsPostDated, bool IsOverdue,
    IReadOnlyList<string> NextStatuses, string CreatedBy, DateTime CreatedUtc, string? DrawerBank = null, IReadOnlyList<FinAttachmentResponse>? Files = null);

/// <summary>Open cheques are money already committed (issued) or expected (received). Totals cover every match, not just the rows shown.</summary>
public sealed record FinChequeList(IReadOnlyList<FinChequeResponse> Items, int Count, decimal OpenIssued, decimal OpenReceived, bool Truncated, int OverdueCount = 0);

/// <summary>What the overview shows: open issued cheques due soon and overdue, and the later post-dated ones.</summary>
public sealed record FinChequeSummary(
    int Days, decimal DueSoonIssued, int DueSoonIssuedCount, decimal DueSoonReceived, int DueSoonReceivedCount,
    int OverdueCount, decimal OverdueAmount, decimal LaterIssued, int LaterIssuedCount, IReadOnlyList<FinChequeResponse> Next);

/// <summary>Missing fields are answered with field messages, so every property is nullable.</summary>
public sealed class FinChequeRequest
{
    /// <summary>Received cheques: the bank the cheque is drawn on.</summary>
    public string? DrawerBank { get; init; }
    public string? Direction { get; init; }
    public string? Serial { get; init; }
    public decimal? Amount { get; init; }
    public string? PartyName { get; init; }
    public string? IssueDate { get; init; }
    public string? DueDate { get; init; }
    public int? AccountId { get; init; }
    public int? EntryId { get; init; }
    public string? Notes { get; init; }
}

public sealed class FinChequeStatusRequest
{
    public string? Status { get; init; }

    /// <summary>The day it happened (delivered, cleared, bounced). Defaults to today.</summary>
    public string? Date { get; init; }
    public string? Note { get; init; }
}

/// <summary>Office staff and whether a Manager has allowed them to submit expenses for approval.</summary>
public sealed record FinSubmitterResponse(int UserId, string Username, string Role, bool CanSubmit);

public sealed class FinSubmitterRequest
{
    public bool? CanSubmit { get; init; }
}

/// <summary>What a staff member may pick when submitting: the accounts they may pay from, the expense categories and the saved payees.</summary>
public sealed record FinMyOptions(IReadOnlyList<FinAccountResponse> Accounts, IReadOnlyList<FinCategoryResponse> Categories, IReadOnlyList<FinPayeeResponse> Payees, IReadOnlyList<FinTaxTypeResponse>? TaxTypes = null);

public sealed class FinTaxDefaultRequest
{
    /// <summary>The VAT type to offer first for the category, or null for none.</summary>
    public int? TaxTypeId { get; init; }
}

/// <summary>One row of an uploaded Excel file, as read and checked. Status is Ready, Duplicate (already recorded, skipped) or Error.</summary>
public sealed record FinImportRow(
    int Row, string? Date, string? Party, string? Category, string? Account, decimal? Amount, string? Reference, string? Notes, string Status, IReadOnlyList<string> Problems);

/// <summary>The checked file. Nothing is saved until the import is confirmed; <c>Imported</c> is 0 for a preview.</summary>
public sealed record FinImportResult(IReadOnlyList<FinImportRow> Rows, int Ready, int Duplicates, int Errors, decimal ReadyTotal, int Imported);

// ---- Ledger (Phase 4) -----------------------------------------------------------------------------------------

public sealed record LedgerAccountResponse(int Id, string Code, string Name, string Type, bool IsActive, bool IsSystem, decimal Debit, decimal Credit, decimal Balance, string? PnlGroup = null);

/// <summary>Balance is positive in the account's normal direction (a debit for assets and expenses, a credit for the rest).</summary>
public sealed record LedgerTrialBalance(string AsOf, IReadOnlyList<LedgerAccountResponse> Accounts, decimal TotalDebit, decimal TotalCredit, bool Balanced);

public sealed record LedgerLineResponse(string Date, string JournalNumber, string Description, string? Memo, decimal Debit, decimal Credit, decimal Balance, string Part);

public sealed record LedgerAccountStatement(LedgerAccountResponse Account, string From, string To, decimal Opening, IReadOnlyList<LedgerLineResponse> Lines, decimal Closing);

public sealed record JournalLineResponse(string AccountCode, string AccountName, decimal Debit, decimal Credit, string? Memo);

/// <summary><c>IsManual</c> journals were posted by hand and may be reversed; <c>Reversed</c> means a reversal already exists.</summary>
public sealed record JournalResponse(
    int Id, string Number, string Date, string SourceType, int SourceId, string Part, string Description, IReadOnlyList<JournalLineResponse> Lines,
    bool IsManual = false, bool Reversed = false, string? CreatedBy = null);

public sealed record JournalList(IReadOnlyList<JournalResponse> Items, int Count, bool Truncated);

/// <summary>One of the safety checks: what the ledger says, what the finance screens say, and whether they agree.</summary>
public sealed record LedgerCheck(string Name, string Subject, decimal Ledger, decimal Screens, bool Agrees);

public sealed record LedgerCheckResult(bool AllAgree, IReadOnlyList<LedgerCheck> Checks, int Journals, decimal TotalDebit, decimal TotalCredit, int ManualJournals = 0, IReadOnlyList<string>? Warnings = null);

public sealed record LedgerSyncResult(int Posted, int Reversed);

public sealed class LedgerAccountRequest
{
    public string? Code { get; init; }
    public string? Name { get; init; }
    public string? Type { get; init; }
    public bool? IsActive { get; init; }

    /// <summary>Where a revenue or expense account sits on the Profit &amp; Loss; left out keeps the current choice.</summary>
    public string? PnlGroup { get; init; }
}

public sealed class ManualJournalLineRequest
{
    public int? AccountId { get; init; }
    public decimal? Debit { get; init; }
    public decimal? Credit { get; init; }
    public string? Memo { get; init; }
}

public sealed class ManualJournalRequest
{
    public string? Date { get; init; }
    public string? Description { get; init; }
    public List<ManualJournalLineRequest>? Lines { get; init; }
}

/// <summary>Which ledger account a category, a bank or cash account, or a partner posts to.</summary>
public sealed record LedgerMapping(string Kind, int Id, string Name, string? Detail, int LedgerAccountId);

public sealed class LedgerMappingRequest
{
    public int? LedgerAccountId { get; init; }
}

// ---- Statements from the ledger (Phase 4, L4) ---------------------------------------------------------------------

public sealed record StatementLine(string Code, string Name, decimal Amount);

/// <summary>One account on the Profit &amp; Loss: its amount for the period, for the comparison period, and for each month when monthly columns are asked for.</summary>
public sealed record PnlLine(int AccountId, string Code, string Name, decimal Amount, decimal? Compare, IReadOnlyList<decimal>? Months);

/// <summary>
/// One part of the Profit &amp; Loss, in the order it is read. <c>Kind</c> is "section" (accounts and their total) or "total" (a running result such as gross profit).
/// Keys: revenue, costOfRevenue, grossProfit, operating, operatingProfit, otherIncome, financeCosts, profitBeforeTax, incomeTax, netProfit.
/// </summary>
public sealed record PnlBlock(string Key, string Kind, string Title, IReadOnlyList<PnlLine> Lines, decimal Amount, decimal? Compare, IReadOnlyList<decimal>? Months);

public sealed record PnlMonth(string Label, string From, string To);

/// <summary>
/// A rough UAE Corporate Tax figure: 9% of the profit before tax above AED 375,000 a year, the threshold pro-rated when the period is shorter than a year.
/// It ignores the adjustments and reliefs the accountant applies, and is not deducted on the statement.
/// </summary>
public sealed record PnlTaxEstimate(decimal ProfitBeforeTax, decimal Threshold, decimal Rate, decimal Estimate, int Days, int YearDays);

/// <summary>
/// Revenue less expenses for a period, taken from the journals, laid out in steps: gross profit, operating profit, profit before tax and net profit.
/// <c>Columns</c> is single, previous (the period before), lastYear (the same dates a year earlier) or monthly. <c>Revenue</c> is the operating revenue that
/// percentages are taken of; <c>TotalRevenue</c> adds other income. <c>ManualJournals</c> is how many journals posted by hand fall in the period and are included,
/// so the figure can differ from the finance report by exactly the accountant's adjustments.
/// </summary>
public sealed record ProfitAndLoss(
    string From, string To, string Columns, string? CompareFrom, string? CompareTo, IReadOnlyList<PnlMonth>? Months, IReadOnlyList<PnlBlock> Blocks,
    decimal Revenue, decimal TotalRevenue, decimal TotalExpenses, decimal GrossProfit, decimal NetProfit, PnlTaxEstimate? TaxEstimate, int ManualJournals);

/// <summary>
/// Assets, liabilities and equity as at a date. There is no year-end closing yet, so <c>RetainedProfit</c> is every revenue less every expense up to the date;
/// the sheet balances when total assets equal total liabilities plus equity.
/// </summary>
public sealed record BalanceSheet(
    string AsOf, IReadOnlyList<StatementLine> Assets, decimal TotalAssets, IReadOnlyList<StatementLine> Liabilities, decimal TotalLiabilities,
    IReadOnlyList<StatementLine> Equity, decimal RetainedProfit, decimal TotalEquity, decimal TotalLiabilitiesAndEquity, bool Balanced);

// ---- VAT return (the company is VAT-registered) ----------------------------------------------------------------------

public sealed record FinVatRow(int TaxTypeId, string TaxType, string Treatment, decimal Rate, int Count, decimal Net, decimal Vat, decimal RecoverableVat = 0m, IReadOnlyList<FinVatLine>? Lines = null);

/// <summary>One document behind a VAT figure. <c>Source</c> is Invoice, Bill, Income or Expense; <c>Number</c> is its own number.</summary>
public sealed record FinVatLine(string Source, int Id, string Number, string Date, string Party, decimal Net, decimal Vat, decimal RecoverableVat);

/// <summary>Entries in the period with no VAT type recorded: they are left out of the return until one is chosen.</summary>
public sealed record FinVatUnrecorded(int Count, decimal Amount, IReadOnlyList<FinVatLine>? Lines = null);

/// <summary>
/// The VAT figures for a period, from the entries. <c>OutputVat</c> is VAT charged on sales plus VAT on reverse-charge purchases; <c>InputVat</c> is VAT paid on purchases
/// plus the same reverse-charge VAT, which is reclaimed. <c>NetPayable</c> is output less input: positive is owed to the tax authority, negative is a refund.
/// </summary>
public sealed record FinVatReport(
    string From, string To, IReadOnlyList<FinVatRow> Sales, IReadOnlyList<FinVatRow> Purchases, decimal OutputVat, decimal InputVat, decimal NetPayable,
    FinVatUnrecorded UnrecordedSales, FinVatUnrecorded UnrecordedPurchases, decimal VatPaid = 0m, decimal VatRefunded = 0m);

/// <summary>One financial year (1 January to 31 December) and whether it is closed. <see cref="Blocker"/> says why it cannot be closed yet.</summary>
public sealed record FinYearResponse(
    int Year, string Status, decimal Revenue, decimal Expenses, decimal NetResult, string? JournalNumber, string? ClosedBy, DateTime? ClosedUtc,
    bool CanClose, bool CanReopen, string? Blocker);

/// <summary>One unpaid (or part-paid) tax invoice in the receivables aging.</summary>
public sealed record ReceivableRow(int InvoiceId, string Number, string Client, string InvoiceDate, string DueDate, decimal Total, decimal Paid, decimal Balance, int DaysOverdue, string Bucket);

public sealed record ReceivableBucket(string Name, int Count, decimal Amount);

/// <summary>Who owes the company money at a date, oldest first. <c>UnrecordedPayments</c> counts payments entered before invoices were tied to the books: they reduce an invoice here but not the ledger.</summary>
public sealed record ReceivablesReport(string AsOf, IReadOnlyList<ReceivableRow> Rows, IReadOnlyList<ReceivableBucket> Buckets, decimal TotalOwed, int UnrecordedPayments);

// ---- supplier bills (payables) ----
public sealed class FinBillLineRequest
{
    public int? CategoryId { get; set; }
    public decimal? Amount { get; set; }
    public string? Note { get; set; }
}

public sealed class FinBillRequest
{
    public string? SupplierName { get; set; }
    public int? PayeeId { get; set; }
    public string? SupplierRef { get; set; }
    public string? BillDate { get; set; }
    public string? DueDate { get; set; }
    public string? Notes { get; set; }

    /// <summary>The VAT type; omitted or 0 records no VAT. Line amounts are before VAT.</summary>
    public int? TaxTypeId { get; set; }
    public decimal RecoverableTaxPercent { get; set; } = 100m;
    public List<FinBillLineRequest>? Lines { get; set; }
}

public sealed class FinBillPayRequest
{
    public string? Date { get; set; }
    public decimal? Amount { get; set; }
    public int? AccountId { get; set; }
    public string? Reference { get; set; }
}

public sealed record FinBillLineResponse(int CategoryId, string Category, decimal Amount, string? Note);

public sealed record FinBillPaymentResponse(int EntryId, string EntryNo, string Date, decimal Amount, string Account, string? Reference);

/// <summary><c>Display</c> is Open, PartPaid, Paid, Overdue or Voided.</summary>
public sealed record FinBillResponse(
    int Id, string BillNo, string SupplierName, int? PayeeId, string? SupplierRef, string BillDate, string DueDate, string? Notes, string Status, string Display,
    int? TaxTypeId, string? TaxType, decimal TaxAmount, decimal Net, decimal Total, decimal Paid, decimal Balance, IReadOnlyList<FinBillLineResponse> Lines,
    IReadOnlyList<FinBillPaymentResponse> Payments, string? VoidReason, string CreatedBy, IReadOnlyList<FinAttachmentResponse>? Files = null, decimal RecoverableTaxPercent = 100m);

public sealed record PayableRow(int BillId, string BillNo, string Supplier, string? SupplierRef, string BillDate, string DueDate, decimal Total, decimal Paid, decimal Balance, int DaysOverdue, string Bucket);

/// <summary>What the company owes suppliers at a date, oldest first.</summary>
public sealed record PayablesReport(string AsOf, IReadOnlyList<PayableRow> Rows, IReadOnlyList<ReceivableBucket> Buckets, decimal TotalOwed);

// ---- recurring journals ----
public sealed class RecurringJournalRequest
{
    public string? Description { get; init; }
    public int? DayOfMonth { get; init; }

    /// <summary>yyyy-MM.</summary>
    public string? StartMonth { get; init; }

    /// <summary>yyyy-MM; omitted runs until stopped.</summary>
    public string? EndMonth { get; init; }
    public List<ManualJournalLineRequest>? Lines { get; init; }
}

/// <summary><c>NextMonth</c> is the next month that will post (yyyy-MM), or null when it is finished or stopped. <c>Due</c> counts the months that can be posted today.</summary>
public sealed record RecurringJournalResponse(
    int Id, string Description, int DayOfMonth, string StartMonth, string? EndMonth, bool IsActive, IReadOnlyList<JournalLineResponse> Lines, decimal Amount,
    int Posted, string? NextMonth, int Due, string CreatedBy, string? StoppedBy);

public sealed record RecurringSkip(int Id, string Description, string Month, string Reason);

/// <summary>What a run of the due journals did: how many were posted, and which months were left (for example because the month is locked).</summary>
public sealed record RecurringRunResult(int Posted, IReadOnlyList<RecurringSkip> Skipped);

// ---- what needs attention ----
public sealed record FinAttentionItem(int Count, decimal Amount);

/// <summary>What to act on: overdue and soon-due bills, cheques and invoices, expenses waiting for approval, a finished month still open, and the next VAT return.</summary>
public sealed record FinAttention(
    FinAttentionItem OverdueBills, FinAttentionItem BillsDueSoon, FinAttentionItem OverdueCheques, FinAttentionItem ChequesDueSoon, FinAttentionItem OverdueInvoices,
    int PendingApprovals, string? OpenMonth, string VatPeriod, string VatDue, int VatDaysLeft, bool VatPeriodConfirmed,
    // Cheques by what has to be done about them: fund the ones written, deposit the ones received.
    FinAttentionItem IssuedDueSoon, FinAttentionItem ReceivedDueSoon, FinAttentionItem ToDeposit, FinAttentionItem NotCleared);

// ---- search across the finance records ----
/// <summary><c>Type</c> is Expense, Income, Bill, Cheque or Invoice. <c>Number</c> is what the screen lists it by.</summary>
public sealed record FinSearchHit(string Type, int Id, string Number, string Name, string Date, decimal Amount, string Status);

public sealed record FinSearchResult(IReadOnlyList<FinSearchHit> Hits);

/// <summary>
/// A client as Finance sees them: the shared list, with the money received from each (invoice payments and other income)
/// and what they still owe on issued invoices, oldest invoice first.
/// </summary>
public sealed record FinClientResponse(int Id, string Name, string Trn, string Address, bool IsActive, int EntryCount, decimal Total, decimal Unpaid, IReadOnlyList<string> UnpaidInvoices);

public sealed record FinVoucherResponse(
    int Id, string Type, int Number, string Code, string Date, string Party, decimal Amount, string AmountInWords, string Purpose,
    string Method, string? BankName, string? ChequeNo, string? ChequeDate, int? EntryId, string? EntryNo, int? ChequeId,
    string? VoidKind, string? VoidReason, string CreatedBy, DateTime CreatedUtc,
    // "Salary" or "Advance" when the payment behind the voucher is one; null otherwise.
    string? SalaryKind);

/// <summary>The totals cover every voucher that counts among the matches, receipts and payments alike, whichever type is listed.</summary>
public sealed record FinVoucherList(IReadOnlyList<FinVoucherResponse> Items, int Count, bool Truncated, decimal ReceiptTotal, int ReceiptCount, decimal PaymentTotal, int PaymentCount);

/// <summary>A voucher with the company letterhead it prints on.</summary>
public sealed record FinVoucherDocument(FinVoucherResponse Voucher, InvoiceCompany Company);

public sealed class FinVoucherRequest
{
    public string? Purpose { get; init; }
    public string? Method { get; init; }
    public string? BankName { get; init; }
    public string? ChequeNo { get; init; }
    public string? ChequeDate { get; init; }
}

public sealed record FinVoucherSettingsResponse(int NextReceiptNo, int NextPaymentNo);

public sealed class FinVoucherSettingsRequest
{
    public int? NextReceiptNo { get; init; }
    public int? NextPaymentNo { get; init; }
}
