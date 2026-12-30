namespace HrPayroll.Api.Auth;

/// <summary>One thing a role may be allowed to do. <paramref name="Module"/> groups the keys on screen.</summary>
public sealed record PermissionInfo(string Key, string Module, string Label);

/// <summary>
/// Every permission key. The list is fixed in code because each key guards real code; which role holds which key is data
/// (the RolePermissions table). The Administrator holds every key without any rows there.
/// Design: docs/rbac-analysis.md.
/// </summary>
public static class Permissions
{
    public static class Dashboard
    {
        public const string View = "dashboard.view";
    }

    public static class Workers
    {
        public const string View = "workers.view";
        public const string PayView = "workers.pay.view";
        public const string Export = "workers.export";
        public const string Create = "workers.create";
        public const string Edit = "workers.edit";
        public const string PayEdit = "workers.pay.edit";
        public const string Deactivate = "workers.deactivate";
        public const string Delete = "workers.delete";
        public const string LoginLink = "workers.login.link";
        public const string LoginManage = "workers.login.manage";
    }

    public static class Attendance
    {
        public const string View = "attendance.view";
        public const string Edit = "attendance.edit";
        public const string Approve = "attendance.approve";
        public const string Export = "attendance.export";
    }

    public static class Leave
    {
        public const string View = "leave.view";
        public const string Create = "leave.create";
        public const string Approve = "leave.approve";
        public const string Delete = "leave.delete";
        public const string Export = "leave.export";
    }

    public static class Payroll
    {
        public const string View = "payroll.view";
        public const string Export = "payroll.export";
        public const string Pay = "payroll.pay";
        public const string Finalise = "payroll.finalise";
    }

    public static class Deductions
    {
        public const string View = "deductions.view";
        public const string Add = "deductions.add";
        public const string Edit = "deductions.edit";
        public const string Types = "deductions.types";
        public const string Advances = "deductions.advances";
        public const string AdvancesCancel = "deductions.advances.cancel";
        public const string Approve = "deductions.approve";
        public const string Own = "deductions.own";
    }

    public static class StaffAttendance
    {
        public const string View = "staffAttendance.view";
        public const string Edit = "staffAttendance.edit";
        public const string Remove = "staffAttendance.remove";
        public const string Export = "staffAttendance.export";
    }

    public static class StaffLeave
    {
        public const string View = "staffLeave.view";
        public const string Approve = "staffLeave.approve";
        public const string Types = "staffLeave.types";
        public const string Export = "staffLeave.export";
    }

    public static class StaffPayroll
    {
        public const string View = "staffPayroll.view";
        public const string Export = "staffPayroll.export";
        public const string Payslip = "staffPayroll.payslip";
        public const string Finalise = "staffPayroll.finalise";
    }

    public static class Invoices
    {
        public const string View = "invoices.view";
        public const string Export = "invoices.export";
        public const string Create = "invoices.create";
        public const string Edit = "invoices.edit";
        public const string Delete = "invoices.delete";
        public const string Issue = "invoices.issue";
        public const string Cancel = "invoices.cancel";
        public const string PaymentAdd = "invoices.payment.add";
        public const string PaymentRemove = "invoices.payment.remove";
        public const string Clients = "invoices.clients";
    }

    public static class Letters
    {
        public const string View = "letters.view";
        public const string Request = "letters.request";
        public const string PrepareOwn = "letters.prepareOwn";
        public const string PrepareAll = "letters.prepareAll";
        public const string PrepareEmployee = "letters.prepareEmployee";
        public const string Approve = "letters.approve";
        public const string Download = "letters.download";
    }

    public static class SiteProgress
    {
        public const string View = "progress.view";
        public const string Export = "progress.export";
        public const string Edit = "progress.edit";
        /// <summary>Balustrade apartments: adding or removing them, and changing their glass count and metres (the metres set the invoice).</summary>
        public const string Apartments = "progress.apartments";
        public const string Lock = "progress.lock";
        public const string Projects = "progress.projects";
        public const string Delete = "progress.delete";
    }

    public static class ProgressClaims
    {
        public const string View = "claims.view";
        public const string Export = "claims.export";
        public const string Edit = "claims.edit";
        public const string Submit = "claims.submit";
        public const string Reopen = "claims.reopen";
        public const string Delete = "claims.delete";
        public const string Certify = "claims.certify";
        public const string Invoice = "claims.invoice";
        public const string LposAdd = "claims.lpos.add";
        public const string Lpos = "claims.lpos";
        public const string LposDelete = "claims.lpos.delete";
    }

    public static class Finance
    {
        public const string OverviewView = "finance.overview.view";
        public const string AccountsView = "finance.accounts.view";
        public const string AccountsManage = "finance.accounts.manage";
        public const string AccountsTransfer = "finance.accounts.transfer";
        public const string ExpensesView = "finance.expenses.view";
        public const string ExpensesCreate = "finance.expenses.create";
        public const string ExpensesEdit = "finance.expenses.edit";
        public const string ExpensesVoid = "finance.expenses.void";
        public const string ExpensesApprove = "finance.expenses.approve";
        public const string ExpensesImport = "finance.expenses.import";
        public const string IncomeView = "finance.income.view";
        public const string IncomeCreate = "finance.income.create";
        public const string IncomeEdit = "finance.income.edit";
        public const string IncomeVoid = "finance.income.void";
        public const string IncomeImport = "finance.income.import";
        public const string BillsView = "finance.bills.view";
        public const string BillsCreate = "finance.bills.create";
        public const string BillsPay = "finance.bills.pay";
        public const string BillsVoid = "finance.bills.void";
        public const string PettyCashView = "finance.pettyCash.view";
        public const string PettyCashManage = "finance.pettyCash.manage";
        public const string ChequesView = "finance.cheques.view";
        public const string ChequesAdd = "finance.cheques.add";
        public const string ChequesEdit = "finance.cheques.edit";
        public const string ChequesStatus = "finance.cheques.status";
        public const string VouchersView = "finance.vouchers.view";
        public const string VouchersEdit = "finance.vouchers.edit";
        public const string PayeesView = "finance.payees.view";
        public const string PayeesManage = "finance.payees.manage";
        public const string MonthlyExpenseView = "finance.monthlyExpense.view";
        public const string MonthlyExpenseEdit = "finance.monthlyExpense.edit";
        public const string PartnersView = "finance.partners.view";
        public const string PartnersManage = "finance.partners.manage";
        public const string PartnersCapital = "finance.partners.capital";
        public const string VatView = "finance.vat.view";
        public const string VatExport = "finance.vat.export";
        public const string BooksView = "finance.books.view";
        public const string BooksExport = "finance.books.export";
        public const string BooksJournals = "finance.books.journals";
        public const string BooksRecurring = "finance.books.recurring";
        public const string BooksChart = "finance.books.chart";
        public const string BooksCloseYear = "finance.books.closeYear";
        public const string BooksApproveYear = "finance.books.approveYear";
        public const string BooksAdmin = "finance.books.admin";
        public const string ReportsView = "finance.reports.view";
        public const string ReportsExport = "finance.reports.export";
        public const string SetupCategories = "finance.setup.categories";
        public const string SetupTaxPeriod = "finance.setup.taxPeriod";
        public const string SetupMonthLock = "finance.setup.monthLock";
        public const string SetupStaff = "finance.setup.staff";
        public const string SetupNumbering = "finance.setup.numbering";
        public const string StatementsView = "finance.statements.view";
        public const string StatementsUpload = "finance.statements.upload";
        /// <summary>Saving a copy of a statement, as opposed to reading it in the app.</summary>
        public const string StatementsExport = "finance.statements.export";
        public const string StatementsDelete = "finance.statements.delete";
    }

    public static class Users
    {
        public const string View = "users.view";
        public const string Manage = "users.manage";
    }

    public static class RolesAccess
    {
        public const string Manage = "roles.manage";
    }

    public static class Audit
    {
        public const string View = "audit.view";
        public const string Export = "audit.export";
    }

    public static class Settings
    {
        public const string View = "settings.view";
        public const string Company = "settings.company";
        public const string Documents = "settings.documents";
        public const string Staff = "settings.staff";
    }

    public static readonly IReadOnlyList<PermissionInfo> All =
    [
        new(Dashboard.View, "Dashboard", "See the dashboard"),
        new(Workers.View, "Worker Directory", "See workers and their profiles"),
        new(Workers.PayView, "Worker Directory", "See salaries, rates and bank details"),
        new(Workers.Export, "Worker Directory", "Download a worker's record"),
        new(Workers.Create, "Worker Directory", "Add workers"),
        new(Workers.Edit, "Worker Directory", "Change worker details"),
        new(Workers.PayEdit, "Worker Directory", "Change salaries and rates"),
        new(Workers.Deactivate, "Worker Directory", "Deactivate or reactivate workers"),
        new(Workers.Delete, "Worker Directory", "Delete workers"),
        new(Workers.LoginLink, "Worker Directory", "Link an existing login to a worker"),
        new(Workers.LoginManage, "Worker Directory", "Create or remove worker logins"),
        new(Attendance.View, "Daily Attendance", "See attendance"),
        new(Attendance.Edit, "Daily Attendance", "Mark attendance and hours"),
        new(Attendance.Approve, "Daily Attendance", "Approve or reject attendance"),
        new(Attendance.Export, "Daily Attendance", "Download attendance"),
        new(Leave.View, "Leave Management", "See leave requests and balances"),
        new(Leave.Create, "Leave Management", "Raise leave and delete own pending requests"),
        new(Leave.Approve, "Leave Management", "Approve or reject leave"),
        new(Leave.Delete, "Leave Management", "Delete any leave request"),
        new(Leave.Export, "Leave Management", "Download leave reports"),
        new(Payroll.View, "Payroll Summary", "See the monthly payroll"),
        new(Payroll.Export, "Payroll Summary", "Download payroll and payslips"),
        new(Payroll.Pay, "Payroll Summary", "Record salary payments"),
        new(Payroll.Finalise, "Payroll Summary", "Finalise or reopen a month"),
        new(Deductions.View, "Deductions", "See deductions and advances"),
        new(Deductions.Add, "Deductions", "Add deductions"),
        new(Deductions.Edit, "Deductions", "Change or remove deductions"),
        new(Deductions.Types, "Deductions", "Manage deduction types"),
        new(Deductions.Advances, "Deductions", "Give salary advances"),
        new(Deductions.AdvancesCancel, "Deductions", "Cancel salary advances"),
        new(Deductions.Approve, "Deductions", "Approve deductions and advances others add"),
        new(Deductions.Own, "Deductions", "Change their own deductions and advances"),
        new(StaffAttendance.View, "Staff Attendance", "See staff attendance"),
        new(StaffAttendance.Edit, "Staff Attendance", "Add a missed sign-in or sign-out"),
        new(StaffAttendance.Remove, "Staff Attendance", "Remove a sign-in"),
        new(StaffAttendance.Export, "Staff Attendance", "Download staff attendance"),
        new(StaffLeave.View, "Staff Leave", "See staff leave and documents"),
        new(StaffLeave.Approve, "Staff Leave", "Approve or reject staff leave"),
        new(StaffLeave.Types, "Staff Leave", "Manage leave types"),
        new(StaffLeave.Export, "Staff Leave", "Download staff leave"),
        new(StaffPayroll.View, "Staff Payroll Summary", "See staff payroll"),
        new(StaffPayroll.Export, "Staff Payroll Summary", "Download the staff payroll summary"),
        new(StaffPayroll.Payslip, "Staff Payroll Summary", "Download staff payslips"),
        new(StaffPayroll.Finalise, "Staff Payroll Summary", "Finalise or reopen a month"),
        new(Invoices.View, "Tax Invoices", "See invoices"),
        new(Invoices.Export, "Tax Invoices", "Download invoices"),
        new(Invoices.Create, "Tax Invoices", "Create and duplicate invoices"),
        new(Invoices.Edit, "Tax Invoices", "Change draft invoices"),
        new(Invoices.Delete, "Tax Invoices", "Delete draft invoices"),
        new(Invoices.Issue, "Tax Invoices", "Issue invoices"),
        new(Invoices.Cancel, "Tax Invoices", "Cancel issued invoices and raise credit notes"),
        new(Invoices.PaymentAdd, "Tax Invoices", "Record payments received"),
        new(Invoices.PaymentRemove, "Tax Invoices", "Remove recorded payments"),
        new(Invoices.Clients, "Tax Invoices", "Add or change clients"),
        new(Letters.View, "HR Letters", "See everyone's letter requests"),
        new(Letters.Request, "HR Letters", "Ask for a letter and follow own requests"),
        new(Letters.PrepareOwn, "HR Letters", "Prepare letters they asked for"),
        new(Letters.PrepareAll, "HR Letters", "Prepare letters for site workers"),
        new(Letters.PrepareEmployee, "HR Letters", "Prepare letters for office staff"),
        new(Letters.Approve, "HR Letters", "Approve or return letters"),
        new(Letters.Download, "HR Letters", "Open and download approved letters"),
        new(SiteProgress.View, "Site Progress", "See site progress"),
        new(SiteProgress.Export, "Site Progress", "Download progress reports"),
        new(SiteProgress.Edit, "Site Progress", "Update floors, notes and the glass installed on apartments"),
        new(SiteProgress.Apartments, "Site Progress", "Set up apartments: add or remove them, change glass count and metres"),
        new(SiteProgress.Lock, "Site Progress", "Lock or unlock floors"),
        new(SiteProgress.Projects, "Site Progress", "Add or change projects"),
        new(SiteProgress.Delete, "Site Progress", "Delete reports and projects"),
        new(ProgressClaims.View, "Progress Claims", "See LPOs and progress claims"),
        new(ProgressClaims.Export, "Progress Claims", "Download progress invoices and BOQ annexes"),
        new(ProgressClaims.Edit, "Progress Claims", "Start a claim and mark its floors or shutters"),
        new(ProgressClaims.Submit, "Progress Claims", "Submit a claim to the client"),
        new(ProgressClaims.Reopen, "Progress Claims", "Reopen a submitted claim"),
        new(ProgressClaims.Delete, "Progress Claims", "Delete a draft claim"),
        new(ProgressClaims.Certify, "Progress Claims", "Record the client's certificate"),
        new(ProgressClaims.Invoice, "Progress Claims", "Create or link the tax invoice for a certified claim"),
        new(ProgressClaims.LposAdd, "Progress Claims", "Add LPOs"),
        new(ProgressClaims.Lpos, "Progress Claims", "Change LPOs, their parts, rates and shutter types"),
        new(ProgressClaims.LposDelete, "Progress Claims", "Delete an LPO that has no claims"),
        new(Finance.OverviewView, "Finance: Overview", "See the finance overview"),
        new(Finance.AccountsView, "Finance: Accounts", "See accounts and balances"),
        new(Finance.AccountsManage, "Finance: Accounts", "Add or change accounts"),
        new(Finance.AccountsTransfer, "Finance: Accounts", "Move money between accounts"),
        new(Finance.ExpensesView, "Finance: Expenses", "See expenses and receipts"),
        new(Finance.ExpensesCreate, "Finance: Expenses", "Add expenses"),
        new(Finance.ExpensesEdit, "Finance: Expenses", "Correct expenses"),
        new(Finance.ExpensesVoid, "Finance: Expenses", "Void expenses"),
        new(Finance.ExpensesApprove, "Finance: Expenses", "Approve staff expenses"),
        new(Finance.ExpensesImport, "Finance: Expenses", "Import expenses from Excel"),
        new(Finance.IncomeView, "Finance: Income", "See income"),
        new(Finance.IncomeCreate, "Finance: Income", "Add income"),
        new(Finance.IncomeEdit, "Finance: Income", "Correct income"),
        new(Finance.IncomeVoid, "Finance: Income", "Void income"),
        new(Finance.IncomeImport, "Finance: Income", "Import income from Excel"),
        new(Finance.BillsView, "Finance: Bills", "See bills"),
        new(Finance.BillsCreate, "Finance: Bills", "Enter bills and attach files"),
        new(Finance.BillsPay, "Finance: Bills", "Pay bills or take back a payment"),
        new(Finance.BillsVoid, "Finance: Bills", "Void bills"),
        new(Finance.PettyCashView, "Finance: Petty Cash", "See petty cash"),
        new(Finance.PettyCashManage, "Finance: Petty Cash", "Give or take back petty cash"),
        new(Finance.ChequesView, "Finance: Cheques", "See cheques"),
        new(Finance.ChequesAdd, "Finance: Cheques", "Add cheques"),
        new(Finance.ChequesEdit, "Finance: Cheques", "Change cheques and their files"),
        new(Finance.ChequesStatus, "Finance: Cheques", "Mark cheques cleared, bounced or cancelled"),
        new(Finance.StatementsView, "Finance: Bank statements", "See bank statements"),
        new(Finance.StatementsUpload, "Finance: Bank statements", "Upload bank statements"),
        new(Finance.StatementsExport, "Finance: Bank statements", "Download bank statements"),
        new(Finance.StatementsDelete, "Finance: Bank statements", "Delete bank statements"),
        new(Finance.VouchersView, "Finance: Vouchers", "See and download vouchers"),
        new(Finance.VouchersEdit, "Finance: Vouchers", "Change vouchers"),
        new(Finance.PayeesView, "Finance: Payees", "See payees"),
        new(Finance.PayeesManage, "Finance: Payees", "Add or change payees"),
        new(Finance.MonthlyExpenseView, "Finance: Monthly Expense", "See and download the monthly expense sheet"),
        new(Finance.MonthlyExpenseEdit, "Finance: Monthly Expense", "Prepare the monthly expense sheet"),
        new(Finance.PartnersView, "Finance: Partners", "See partners and capital"),
        new(Finance.PartnersManage, "Finance: Partners", "Add or change partners"),
        new(Finance.PartnersCapital, "Finance: Partners", "Record capital in or out"),
        new(Finance.VatView, "Finance: VAT", "See the VAT report"),
        new(Finance.VatExport, "Finance: VAT", "Download the VAT report"),
        new(Finance.BooksView, "Finance: Books", "See the books"),
        new(Finance.BooksExport, "Finance: Books", "Download the books"),
        new(Finance.BooksJournals, "Finance: Books", "Post journals and sync the books"),
        new(Finance.BooksRecurring, "Finance: Books", "Manage recurring entries"),
        new(Finance.BooksChart, "Finance: Books", "Change the chart of accounts"),
        new(Finance.BooksCloseYear, "Finance: Books", "Close the financial year"),
        new(Finance.BooksApproveYear, "Finance: Books", "Approve the year-end as a partner"),
        new(Finance.BooksAdmin, "Finance: Books", "Map accounts, reopen a year, rebuild"),
        new(Finance.ReportsView, "Finance: Reports", "See finance reports"),
        new(Finance.ReportsExport, "Finance: Reports", "Download finance reports"),
        new(Finance.SetupCategories, "Finance: Setup", "Manage categories and VAT"),
        new(Finance.SetupTaxPeriod, "Finance: Setup", "Set the VAT period"),
        new(Finance.SetupMonthLock, "Finance: Setup", "Lock or unlock months"),
        new(Finance.SetupStaff, "Finance: Setup", "Choose who can enter expenses"),
        new(Finance.SetupNumbering, "Finance: Setup", "Set voucher numbers"),
        new(Users.View, "User Manager", "See user accounts"),
        new(Users.Manage, "User Manager", "Add, change and remove user accounts"),
        new(RolesAccess.Manage, "Roles", "Create and change roles"),
        new(Audit.View, "Audit Log", "See who changed what"),
        new(Audit.Export, "Audit Log", "Download the audit log"),
        new(Settings.View, "Settings", "See settings"),
        new(Settings.Company, "Settings", "Change company and payroll settings"),
        new(Settings.Documents, "Settings", "Change letterhead, logo and bank details"),
        new(Settings.Staff, "Settings", "Change office location, hours and holidays"),
    ];
}
