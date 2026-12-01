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
        public const string Edit = "deductions.edit";
        public const string Types = "deductions.types";
        public const string Advances = "deductions.advances";
        public const string Own = "deductions.own";
    }

    public static class StaffAttendance
    {
        public const string View = "staffAttendance.view";
        public const string Edit = "staffAttendance.edit";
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
        public const string Lock = "progress.lock";
        public const string Projects = "progress.projects";
        public const string Delete = "progress.delete";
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
        public const string ChequesEdit = "finance.cheques.edit";
        public const string ChequesStatus = "finance.cheques.status";
        public const string VouchersView = "finance.vouchers.view";
        public const string VouchersEdit = "finance.vouchers.edit";
        public const string PayeesView = "finance.payees.view";
        public const string PayeesManage = "finance.payees.manage";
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
        public const string BooksAdmin = "finance.books.admin";
        public const string ReportsView = "finance.reports.view";
        public const string ReportsExport = "finance.reports.export";
        public const string SetupCategories = "finance.setup.categories";
        public const string SetupTaxPeriod = "finance.setup.taxPeriod";
        public const string SetupMonthLock = "finance.setup.monthLock";
        public const string SetupStaff = "finance.setup.staff";
        public const string SetupNumbering = "finance.setup.numbering";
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

    public static class Settings
    {
        public const string View = "settings.view";
        public const string Company = "settings.company";
        public const string Documents = "settings.documents";
        public const string Staff = "settings.staff";
    }

    public static readonly IReadOnlyList<PermissionInfo> All =
    [
        new(Dashboard.View, "Dashboard", "Dashboard figures and lists"),
        new(Workers.View, "Worker Directory", "List and profile"),
        new(Workers.PayView, "Worker Directory", "See pay, daily pay, bank and card details"),
        new(Workers.Export, "Worker Directory", "Download worker record"),
        new(Workers.Create, "Worker Directory", "Add worker"),
        new(Workers.Edit, "Worker Directory", "Edit details"),
        new(Workers.PayEdit, "Worker Directory", "Edit pay and rates"),
        new(Workers.Deactivate, "Worker Directory", "Activate or deactivate"),
        new(Workers.Delete, "Worker Directory", "Delete"),
        new(Workers.LoginLink, "Worker Directory", "Link an existing login"),
        new(Workers.LoginManage, "Worker Directory", "Create or remove a worker login"),
        new(Attendance.View, "Daily Attendance", "See a day"),
        new(Attendance.Edit, "Daily Attendance", "Mark, hours, save, clear, copy yesterday"),
        new(Attendance.Approve, "Daily Attendance", "Approve or reject; lock-level changes"),
        new(Attendance.Export, "Daily Attendance", "PDF and Excel"),
        new(Leave.View, "Leave Management", "Requests, balances, photo"),
        new(Leave.Create, "Leave Management", "New request; delete own pending"),
        new(Leave.Approve, "Leave Management", "Approve or reject"),
        new(Leave.Delete, "Leave Management", "Delete any request"),
        new(Leave.Export, "Leave Management", "Monthly report and export"),
        new(Payroll.View, "Payroll Summary", "Monthly report"),
        new(Payroll.Export, "Payroll Summary", "PDF and payslips"),
        new(Payroll.Pay, "Payroll Summary", "Record or void salary payments, attach files"),
        new(Payroll.Finalise, "Payroll Summary", "Finalise or reopen month"),
        new(Deductions.View, "Deductions", "See deductions and advances"),
        new(Deductions.Edit, "Deductions", "Add or change deductions"),
        new(Deductions.Types, "Deductions", "Manage deduction types"),
        new(Deductions.Advances, "Deductions", "Give or void advances, attach files"),
        new(Deductions.Own, "Deductions", "Change one's own deductions and advances"),
        new(StaffAttendance.View, "Staff Attendance", "Roll call, day, report"),
        new(StaffAttendance.Edit, "Staff Attendance", "Add or void punches"),
        new(StaffAttendance.Export, "Staff Attendance", "Excel and PDF"),
        new(StaffLeave.View, "Staff Leave", "Requests, balances, documents"),
        new(StaffLeave.Approve, "Staff Leave", "Approve or reject"),
        new(StaffLeave.Types, "Staff Leave", "Manage leave types"),
        new(StaffLeave.Export, "Staff Leave", "Export"),
        new(StaffPayroll.View, "Staff Payroll Summary", "Summary"),
        new(StaffPayroll.Export, "Staff Payroll Summary", "Excel and PDF"),
        new(StaffPayroll.Payslip, "Staff Payroll Summary", "Download payslips"),
        new(StaffPayroll.Finalise, "Staff Payroll Summary", "Finalise or reopen month"),
        new(Invoices.View, "Tax Invoices", "List and preview"),
        new(Invoices.Export, "Tax Invoices", "CSV and PDF"),
        new(Invoices.Create, "Tax Invoices", "New and duplicate"),
        new(Invoices.Edit, "Tax Invoices", "Edit draft"),
        new(Invoices.Delete, "Tax Invoices", "Delete draft"),
        new(Invoices.Issue, "Tax Invoices", "Issue"),
        new(Invoices.Cancel, "Tax Invoices", "Cancel"),
        new(Invoices.PaymentAdd, "Tax Invoices", "Record payment"),
        new(Invoices.PaymentRemove, "Tax Invoices", "Remove payment"),
        new(Invoices.Clients, "Tax Invoices", "Add or edit clients"),
        new(Letters.View, "HR Letters", "All requests (without it, only one's own)"),
        new(Letters.Request, "HR Letters", "Raise a request, see own"),
        new(Letters.PrepareOwn, "HR Letters", "Prepare requests one raised"),
        new(Letters.PrepareAll, "HR Letters", "Prepare any site worker request"),
        new(Letters.PrepareEmployee, "HR Letters", "Prepare office employees' requests"),
        new(Letters.Approve, "HR Letters", "Approve or return"),
        new(Letters.Download, "HR Letters", "Open and download approved letters"),
        new(SiteProgress.View, "Site Progress", "Status and history"),
        new(SiteProgress.Export, "Site Progress", "PDF and CSV"),
        new(SiteProgress.Edit, "Site Progress", "Update floors and notes, add floor"),
        new(SiteProgress.Lock, "Site Progress", "Lock or unlock floor"),
        new(SiteProgress.Projects, "Site Progress", "New or edit project"),
        new(SiteProgress.Delete, "Site Progress", "Delete a day's report"),
        new(Finance.OverviewView, "Finance: Overview", "Overview and needs-attention"),
        new(Finance.AccountsView, "Finance: Accounts", "Accounts, balances, IBAN"),
        new(Finance.AccountsManage, "Finance: Accounts", "Add, edit, activate, deactivate"),
        new(Finance.AccountsTransfer, "Finance: Accounts", "Transfer and void transfer"),
        new(Finance.ExpensesView, "Finance: Expenses", "Expenses and receipts"),
        new(Finance.ExpensesCreate, "Finance: Expenses", "Add"),
        new(Finance.ExpensesEdit, "Finance: Expenses", "Edit"),
        new(Finance.ExpensesVoid, "Finance: Expenses", "Void"),
        new(Finance.ExpensesApprove, "Finance: Expenses", "Approve or reject staff expenses"),
        new(Finance.ExpensesImport, "Finance: Expenses", "Import from Excel"),
        new(Finance.IncomeView, "Finance: Income", "Income"),
        new(Finance.IncomeCreate, "Finance: Income", "Add"),
        new(Finance.IncomeEdit, "Finance: Income", "Edit"),
        new(Finance.IncomeVoid, "Finance: Income", "Void"),
        new(Finance.IncomeImport, "Finance: Income", "Import from Excel"),
        new(Finance.BillsView, "Finance: Bills", "Bills and files"),
        new(Finance.BillsCreate, "Finance: Bills", "Enter bills, attach or remove files"),
        new(Finance.BillsPay, "Finance: Bills", "Pay and take back a payment"),
        new(Finance.BillsVoid, "Finance: Bills", "Void"),
        new(Finance.PettyCashView, "Finance: Petty Cash", "Petty cash"),
        new(Finance.PettyCashManage, "Finance: Petty Cash", "Add account, give or take back cash"),
        new(Finance.ChequesView, "Finance: Cheques", "Cheques"),
        new(Finance.ChequesEdit, "Finance: Cheques", "Add and edit"),
        new(Finance.ChequesStatus, "Finance: Cheques", "Change status"),
        new(Finance.VouchersView, "Finance: Vouchers", "View and download"),
        new(Finance.VouchersEdit, "Finance: Vouchers", "Edit voucher"),
        new(Finance.PayeesView, "Finance: Payees", "Payees"),
        new(Finance.PayeesManage, "Finance: Payees", "Add and edit"),
        new(Finance.PartnersView, "Finance: Partners", "Partners and capital"),
        new(Finance.PartnersManage, "Finance: Partners", "Add and edit partners"),
        new(Finance.PartnersCapital, "Finance: Partners", "Add, return, correct, void capital"),
        new(Finance.VatView, "Finance: VAT", "VAT report"),
        new(Finance.VatExport, "Finance: VAT", "Excel, PDF, CSV"),
        new(Finance.BooksView, "Finance: Books", "Statements, owed, records"),
        new(Finance.BooksExport, "Finance: Books", "Excel, PDF, CSV"),
        new(Finance.BooksJournals, "Finance: Books", "Post and reverse journals, sync"),
        new(Finance.BooksRecurring, "Finance: Books", "Recurring entries"),
        new(Finance.BooksChart, "Finance: Books", "Chart of accounts"),
        new(Finance.BooksCloseYear, "Finance: Books", "Close year"),
        new(Finance.BooksAdmin, "Finance: Books", "Account mapping, reopen year, rebuild"),
        new(Finance.ReportsView, "Finance: Reports", "Reports"),
        new(Finance.ReportsExport, "Finance: Reports", "Excel, PDF, CSV"),
        new(Finance.SetupCategories, "Finance: Setup", "Categories and VAT defaults"),
        new(Finance.SetupTaxPeriod, "Finance: Setup", "VAT period"),
        new(Finance.SetupMonthLock, "Finance: Setup", "Lock or unlock month"),
        new(Finance.SetupStaff, "Finance: Setup", "Who can enter expenses"),
        new(Finance.SetupNumbering, "Finance: Setup", "Voucher numbers"),
        new(Users.View, "User Manager", "See users"),
        new(Users.Manage, "User Manager", "Add, change role, deactivate, delete, reset password"),
        new(RolesAccess.Manage, "Roles", "Create and edit roles"),
        new(Settings.View, "Settings", "See settings"),
        new(Settings.Company, "Settings", "Company, payroll, signatures"),
        new(Settings.Documents, "Settings", "Letterhead, logo, seal, bank details"),
        new(Settings.Staff, "Settings", "Office location, hours, holidays"),
    ];
}
