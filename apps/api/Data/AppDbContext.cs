using HrPayroll.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<AccessRole> Roles => Set<AccessRole>();
    public DbSet<AccessRolePermission> RolePermissions => Set<AccessRolePermission>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<LeaveRequest> LeaveRequests => Set<LeaveRequest>();
    public DbSet<LeaveAttachment> LeaveAttachments => Set<LeaveAttachment>();
    public DbSet<WorkerPhoto> WorkerPhotos => Set<WorkerPhoto>();
    public DbSet<Worker> Workers => Set<Worker>();
    public DbSet<Attendance> Attendance => Set<Attendance>();
    public DbSet<PayrollSettings> PayrollSettings => Set<PayrollSettings>();

    public DbSet<PayrollPeriod> PayrollPeriods => Set<PayrollPeriod>();
    public DbSet<PayrollDetail> PayrollDetails => Set<PayrollDetail>();
    public DbSet<DeductionType> DeductionTypes => Set<DeductionType>();
    public DbSet<WorkerDeduction> WorkerDeductions => Set<WorkerDeduction>();
    public DbSet<PayrollDeductionLine> PayrollDeductionLines => Set<PayrollDeductionLine>();

    public DbSet<DocumentSettings> DocumentSettings => Set<DocumentSettings>();
    public DbSet<InvoiceClient> InvoiceClients => Set<InvoiceClient>();
    public DbSet<Invoice> Invoices => Set<Invoice>();
    public DbSet<InvoiceLine> InvoiceLines => Set<InvoiceLine>();
    public DbSet<InvoicePayment> InvoicePayments => Set<InvoicePayment>();
    public DbSet<IssuedLetter> IssuedLetters => Set<IssuedLetter>();
    public DbSet<CertificateRequest> CertificateRequests => Set<CertificateRequest>();
    public DbSet<SiteProject> SiteProjects => Set<SiteProject>();
    public DbSet<SiteProgressReport> SiteProgressReports => Set<SiteProgressReport>();
    public DbSet<SiteProgressFloor> SiteProgressFloors => Set<SiteProgressFloor>();

    // Office employees (Phase 3, stages 1 and 2).
    public DbSet<StaffPunch> StaffPunches => Set<StaffPunch>();
    public DbSet<StaffPunchSelfie> StaffPunchSelfies => Set<StaffPunchSelfie>();
    public DbSet<PublicHoliday> PublicHolidays => Set<PublicHoliday>();
    public DbSet<StaffSettings> StaffSettings => Set<StaffSettings>();
    public DbSet<StaffLeaveType> StaffLeaveTypes => Set<StaffLeaveType>();
    public DbSet<StaffLeaveRequest> StaffLeaveRequests => Set<StaffLeaveRequest>();
    public DbSet<StaffLeaveAttachment> StaffLeaveAttachments => Set<StaffLeaveAttachment>();
    public DbSet<PushDevice> PushDevices => Set<PushDevice>();

    // Expense and income tracking (Phase 3, stage 3).
    public DbSet<FinAccount> FinAccounts => Set<FinAccount>();
    public DbSet<FinCategory> FinCategories => Set<FinCategory>();
    public DbSet<FinEntry> FinEntries => Set<FinEntry>();
    public DbSet<FinTransfer> FinTransfers => Set<FinTransfer>();
    public DbSet<FinAttachment> FinAttachments => Set<FinAttachment>();
    public DbSet<FinMonthLock> FinMonthLocks => Set<FinMonthLock>();
    public DbSet<FinPartner> FinPartners => Set<FinPartner>();
    public DbSet<FinPayee> FinPayees => Set<FinPayee>();
    public DbSet<FinCheque> FinCheques => Set<FinCheque>();
    public DbSet<StaffPayrollPeriod> StaffPayrollPeriods => Set<StaffPayrollPeriod>();
    public DbSet<SalaryPayment> SalaryPayments => Set<SalaryPayment>();
    public DbSet<FinVoucher> FinVouchers => Set<FinVoucher>();
    public DbSet<FinVoucherSettings> FinVoucherSettings => Set<FinVoucherSettings>();
    public DbSet<FinBill> FinBills => Set<FinBill>();
    public DbSet<FinBillLine> FinBillLines => Set<FinBillLine>();
    public DbSet<FinBillAttachment> FinBillAttachments => Set<FinBillAttachment>();
    public DbSet<FinTaxType> FinTaxTypes => Set<FinTaxType>();
    public DbSet<LedgerAccount> LedgerAccounts => Set<LedgerAccount>();
    public DbSet<Journal> Journals => Set<Journal>();
    public DbSet<RecurringJournal> RecurringJournals => Set<RecurringJournal>();
    public DbSet<RecurringJournalLine> RecurringJournalLines => Set<RecurringJournalLine>();
    public DbSet<RecurringJournalRun> RecurringJournalRuns => Set<RecurringJournalRun>();
    public DbSet<JournalLine> JournalLines => Set<JournalLine>();
    public DbSet<FinEntryLine> FinEntryLines => Set<FinEntryLine>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);

        // Gap-free-per-kind numbers for EXP-000001 and INC-000001.
        modelBuilder.HasSequence<int>("LedgerJournalNo");
        modelBuilder.HasSequence<int>("FinExpenseNo");
        modelBuilder.HasSequence<int>("FinIncomeNo");
        modelBuilder.HasSequence<int>("FinCapitalNo");
        modelBuilder.HasSequence<int>("FinCapitalOutNo");
    }
}
