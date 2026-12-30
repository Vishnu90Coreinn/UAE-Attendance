using HrPayroll.Api.Data.Audit;
using HrPayroll.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Data;

/// <param name="auditContext">Given by the app, so every save records its old and new values. Test set-up leaves it out.</param>
public class AppDbContext(DbContextOptions<AppDbContext> options, IAuditContext? auditContext = null) : DbContext(options)
{
    public DbSet<DataChange> DataChanges => Set<DataChange>();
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
    public DbSet<DeductionRequest> DeductionRequests => Set<DeductionRequest>();
    public DbSet<PayrollDeductionLine> PayrollDeductionLines => Set<PayrollDeductionLine>();

    public DbSet<DocumentSettings> DocumentSettings => Set<DocumentSettings>();
    public DbSet<InvoiceClient> InvoiceClients => Set<InvoiceClient>();
    public DbSet<Invoice> Invoices => Set<Invoice>();
    public DbSet<InvoiceLine> InvoiceLines => Set<InvoiceLine>();
    public DbSet<InvoicePayment> InvoicePayments => Set<InvoicePayment>();
    public DbSet<CreditNote> CreditNotes => Set<CreditNote>();
    public DbSet<CreditNoteLine> CreditNoteLines => Set<CreditNoteLine>();
    public DbSet<IssuedLetter> IssuedLetters => Set<IssuedLetter>();
    public DbSet<CertificateRequest> CertificateRequests => Set<CertificateRequest>();
    public DbSet<SiteProject> SiteProjects => Set<SiteProject>();
    public DbSet<SiteProgressReport> SiteProgressReports => Set<SiteProgressReport>();
    public DbSet<SiteProgressFloor> SiteProgressFloors => Set<SiteProgressFloor>();
    public DbSet<SiteProgressApartment> SiteProgressApartments => Set<SiteProgressApartment>();
    public DbSet<ProgressLpo> ProgressLpos => Set<ProgressLpo>();
    public DbSet<ProgressItemType> ProgressItemTypes => Set<ProgressItemType>();
    public DbSet<ProgressClaim> ProgressClaims => Set<ProgressClaim>();
    public DbSet<ProgressClaimLine> ProgressClaimLines => Set<ProgressClaimLine>();

    // Office employees (Phase 3, stages 1 and 2).
    public DbSet<StaffPunch> StaffPunches => Set<StaffPunch>();
    public DbSet<StaffPunchSelfie> StaffPunchSelfies => Set<StaffPunchSelfie>();
    public DbSet<PublicHoliday> PublicHolidays => Set<PublicHoliday>();
    public DbSet<StaffSettings> StaffSettings => Set<StaffSettings>();
    public DbSet<StaffLeaveType> StaffLeaveTypes => Set<StaffLeaveType>();
    public DbSet<StaffLeaveRequest> StaffLeaveRequests => Set<StaffLeaveRequest>();
    public DbSet<StaffLeaveAttachment> StaffLeaveAttachments => Set<StaffLeaveAttachment>();
    public DbSet<PushDevice> PushDevices => Set<PushDevice>();
    public DbSet<BackupSettings> BackupSettings => Set<BackupSettings>();
    public DbSet<FinBankStatement> FinBankStatements => Set<FinBankStatement>();
    public DbSet<WorkerDocumentFile> WorkerDocumentFiles => Set<WorkerDocumentFile>();
    public DbSet<DocumentReminderState> DocumentReminderState => Set<DocumentReminderState>();

    // Expense and income tracking (Phase 3, stage 3).
    public DbSet<FinAccount> FinAccounts => Set<FinAccount>();
    public DbSet<FinCategory> FinCategories => Set<FinCategory>();
    public DbSet<FinEntry> FinEntries => Set<FinEntry>();
    public DbSet<FinTransfer> FinTransfers => Set<FinTransfer>();
    public DbSet<FinAttachment> FinAttachments => Set<FinAttachment>();
    public DbSet<FinMonthLock> FinMonthLocks => Set<FinMonthLock>();
    public DbSet<FinPartner> FinPartners => Set<FinPartner>();
    public DbSet<FinYearApprovalRequest> FinYearApprovalRequests => Set<FinYearApprovalRequest>();
    public DbSet<FinYearApproval> FinYearApprovals => Set<FinYearApproval>();
    public DbSet<FinPayee> FinPayees => Set<FinPayee>();
    public DbSet<FinCheque> FinCheques => Set<FinCheque>();
    public DbSet<StaffPayrollPeriod> StaffPayrollPeriods => Set<StaffPayrollPeriod>();
    public DbSet<SalaryPayment> SalaryPayments => Set<SalaryPayment>();
    public DbSet<FinVoucher> FinVouchers => Set<FinVoucher>();
    public DbSet<FinVoucherSettings> FinVoucherSettings => Set<FinVoucherSettings>();
    public DbSet<FinBill> FinBills => Set<FinBill>();
    public DbSet<FinBillLine> FinBillLines => Set<FinBillLine>();
    public DbSet<FinBillAttachment> FinBillAttachments => Set<FinBillAttachment>();
    public DbSet<FinChequeAttachment> FinChequeAttachments => Set<FinChequeAttachment>();
    public DbSet<FinTaxType> FinTaxTypes => Set<FinTaxType>();
    public DbSet<LedgerAccount> LedgerAccounts => Set<LedgerAccount>();
    public DbSet<Journal> Journals => Set<Journal>();
    public DbSet<RecurringJournal> RecurringJournals => Set<RecurringJournal>();
    public DbSet<RecurringJournalLine> RecurringJournalLines => Set<RecurringJournalLine>();
    public DbSet<RecurringJournalRun> RecurringJournalRuns => Set<RecurringJournalRun>();
    public DbSet<JournalLine> JournalLines => Set<JournalLine>();
    public DbSet<FinEntryLine> FinEntryLines => Set<FinEntryLine>();
    public DbSet<MonthlyExpenseSheet> MonthlyExpenseSheets => Set<MonthlyExpenseSheet>();

    public override int SaveChanges(bool acceptAllChangesOnSuccess) =>
        SaveChangesAsync(acceptAllChangesOnSuccess).GetAwaiter().GetResult();

    /// <summary>Saves, then logs what was saved. Both are committed together or not at all.</summary>
    public override async Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        var pending = auditContext is null ? [] : ChangeCapture.Capture(this);
        var events = ChangeTracker.Entries<AuditLog>().Where(e => e.State == EntityState.Added).Select(e => e.Entity).ToList();
        if (pending.Count == 0 && events.Count == 0) return await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);

        const string savepoint = "BeforeAudit";
        var outer = Database.CurrentTransaction;
        await using var own = outer is null ? await Database.BeginTransactionAsync(cancellationToken) : null;
        // Inside the caller's transaction, a savepoint keeps a change from surviving without its log.
        if (outer is not null) await outer.CreateSavepointAsync(savepoint, cancellationToken);

        // The log rows are not saved by EF (see AuditWriter).
        foreach (var row in events) Entry(row).State = EntityState.Detached;
        try
        {
            // Always accepted: nothing here may be sent a second time.
            var saved = await base.SaveChangesAsync(true, cancellationToken);

            await AuditWriter.WriteAsync(this, events, cancellationToken);
            if (pending.Count > 0)
            {
                var actor = auditContext!.Current;
                var now = DateTime.UtcNow;
                await AuditWriter.WriteAsync(this, pending.Select(p => p.Complete(actor, now)).OfType<DataChange>().ToList(), cancellationToken);
            }

            if (own is not null) await own.CommitAsync(cancellationToken);
            return saved + events.Count;
        }
        catch
        {
            AuditLogs.AddRange(events); // still waiting to be saved, should the caller try again
            if (outer is not null)
            {
                // The database may already have ended the whole transaction (a deadlock), leaving nothing to return to.
                try { await outer.RollbackToSavepointAsync(savepoint, CancellationToken.None); }
                catch (Exception e) when (e is InvalidOperationException or Microsoft.Data.SqlClient.SqlException) { }
            }

            throw;
        }
    }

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
