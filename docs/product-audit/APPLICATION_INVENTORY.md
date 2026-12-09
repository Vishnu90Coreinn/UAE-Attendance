# Application inventory

Audit date: 2026-11-26. Evidence: checked-out source only. Endpoint availability, deployed version, database contents, operational controls and business correctness were not established by this inventory. Application source was not changed and no API mutation or database test was run for this inventory.

## Architecture

Single-company modular monolith: React 19 / TypeScript / React Router / Vite / Tailwind frontend (`apps/web/package.json`); ASP.NET Core controller API targeting .NET 10 (`apps/api/HrPayroll.Api.csproj:4`); EF Core SQL Server with a single `AppDbContext` (`apps/api/Program.cs:49`, `apps/api/Data/AppDbContext.cs:6`). No tenant/company partition key was identified in entity sources: treat multi-company isolation as unavailable until designed and tested. Release host serves compiled SPA and `/api` from one origin; development uses Vite API proxy. DI registers domain services, custom PDF generation, spreadsheet exports, folder receipt storage, WebPush and staff retention background service (`apps/api/Program.cs:48-126`, `287-347`).

Request path: routing → correlation ID → request logging → exception handling → rate limiter → JWT authentication → Viewer write block → Employee endpoint scope → authorization → controller. JWTs are revalidated against current account role, status and security stamp on every authenticated request (`Program.cs:148-181`). Default policy requires authentication. Only health/login and SPA shell deliberately allow anonymous access.

No AGENTS.md or CLAUDE.md was found among repository source files during this audit. `.claude` exists but is not itself a CLAUDE.md instruction file.

## Functional modules and source maturity

“Implemented in source” does not mean accepted or verified at runtime.

| Module | Implemented source capability | Boundaries / partial capability |
|---|---|---|
| Authentication/users | Password sign-in, account lockout, own password change, admin/manager user administration; token revocation on password changes | Password-only login; client-only logout; six roles; no tenant model |
| Worker/employee directory | Profile, pay/bank and identity data, photos, onboarding checklist, activation/deletion, profile PDF | Worker and office employee share entity; English PDF script restriction; supervisor identity access requires policy decision |
| Worker attendance | Day batch entry, approval/rejection, summary/trend, PDF/Excel | UAE dates; leave synchronization; payroll locks; runtime end-to-end not established |
| Worker leave | Annual/sick/unpaid/emergency requests, decisions, balance, attachment, exports | Shared worker leave visibility; doctor's note access broad; separate office leave engine |
| Payroll/deductions | Draft/finalized monthly snapshot, reopen, payslip PDF, deduction types/worker deductions | Finalization is manager/admin in current code (older README says Administrator); no WPS bank submission integration identified |
| Office staff | Linked login, self punches/selfie/location, own history/profile/leave/letters; HR review, overrides, reports, payroll | GPS/selfie are client-submitted evidence, no liveness verification; annual selfie/raw-location retention; separate payroll/leave rules |
| Invoices/clients | Client registry, invoice draft/update/finalize/void/payments/PDF, receivables ledger bridge | Application documents/accounting records; no tax authority submission integration identified |
| Letters/certificates | Template preview/issue/reissue, images/settings, request/review workflow and own employee downloads | Generated PDFs are not evidence of digital signature validation; English PDF limitations |
| Site progress | Projects, dated floor reports, floor locks, CSV/PDF | HR excluded; role-level shared project visibility rather than project membership |
| Finance operations | Dashboard, income/expenses/capital, transfers, accounts/custody, categories, payees/partners, cheques, imports, receipts, staff expense approval, period locks, VAT settings/reports, supplier bills | Broad Finance permission for Manager/Admin, Viewer reads; no separate accountant role; VAT report is not proof of regulatory filing |
| Accounting ledger | Chart, double entry journals, recurring journals, balances/statements/books/year close, reports/exports, reconciliation checks | Read methods synchronize/write ledger; post-write sync failure logged and retried on read; review immutability/transaction and reconciliation guarantees |
| Push/PWA | Installable app, offline fallback, push subscriptions and role/user notifications | Offline page only; no offline data entry; push requires server VAPID setup; delivery fire-and-forget |
| Operations | Health endpoint, correlation IDs, structured logs, migrations, seeding | Production topology, TLS, backups, restore drills, access and monitoring not verified |

README opening roadmap is stale relative to code: `README.md:10-11` calls leave/user management remaining work; controllers/services now implement both. Inventory follows source.

## Authorization semantics

| Policy / gate | Source meaning |
|---|---|
| AnyUser | Any authenticated account, subject to Employee endpoint scope and Viewer write block |
| ManagerOrAdmin / Finance | Administrator or Manager; Viewer additionally on GET/HEAD/OPTIONS |
| ManagerAdminOrHr | Administrator, Manager or HR; Viewer additionally on reads |
| SupervisorOrAbove | Administrator, Manager or Supervisor; Viewer additionally on reads (HR is not included) |
| HrOrAdmin / AdminOnly | Named roles; Viewer additionally on reads |
| SiteProgressAccess | Authenticated except HR; Employee middleware still excludes these paths |
| FinanceSubmit | Manager/Admin, or Employee/Supervisor/HR with database CanSubmitExpenses flag; Viewer denied |
| Users controller | Explicit Administrator/Manager role attribute: Viewer excluded |
| Viewer middleware | Rejects non-read except `/api/auth` and `/api/push` |
| Employee middleware | Restricts to auth, staff/me, staff/punches, push, finance/my, health; endpoint policies and ownership checks still apply |

Role comments are not a reliable complete permission contract: `Roles.cs` calls HR unable to change anything, while Worker update, deduction, staff manual punch and letter preview actions permit HR. Enumerated endpoint metadata below is the source of truth; service ownership/pay-field guards add further constraints.

## Data inventory

All declared DbSets from `apps/api/Data/AppDbContext.cs:8-76`; each uses assembly-applied EF configuration. Sensitive field categories include identity/passport, emergency contacts, bank/pay, leave/medical attachments, portraits/selfies, location, authentication hashes, push subscriptions and audit actors. Storage encryption, backup encryption and production retention are not verified.

| Entity | DbSet |
|---|---|
| User | Users |
| AuditLog | AuditLogs |
| LeaveRequest | LeaveRequests |
| LeaveAttachment | LeaveAttachments |
| WorkerPhoto | WorkerPhotos |
| Worker | Workers |
| Attendance | Attendance |
| PayrollSettings | PayrollSettings |
| PayrollPeriod | PayrollPeriods |
| PayrollDetail | PayrollDetails |
| DeductionType | DeductionTypes |
| WorkerDeduction | WorkerDeductions |
| PayrollDeductionLine | PayrollDeductionLines |
| DocumentSettings | DocumentSettings |
| InvoiceClient | InvoiceClients |
| Invoice | Invoices |
| InvoiceLine | InvoiceLines |
| InvoicePayment | InvoicePayments |
| IssuedLetter | IssuedLetters |
| CertificateRequest | CertificateRequests |
| SiteProject | SiteProjects |
| SiteProgressReport | SiteProgressReports |
| SiteProgressFloor | SiteProgressFloors |
| StaffPunch | StaffPunches |
| StaffPunchSelfie | StaffPunchSelfies |
| PublicHoliday | PublicHolidays |
| StaffSettings | StaffSettings |
| StaffLeaveType | StaffLeaveTypes |
| StaffLeaveRequest | StaffLeaveRequests |
| StaffLeaveAttachment | StaffLeaveAttachments |
| PushDevice | PushDevices |
| FinAccount | FinAccounts |
| FinCategory | FinCategories |
| FinEntry | FinEntries |
| FinTransfer | FinTransfers |
| FinAttachment | FinAttachments |
| FinMonthLock | FinMonthLocks |
| FinPartner | FinPartners |
| FinPayee | FinPayees |
| FinCheque | FinCheques |
| FinBill | FinBills |
| FinBillLine | FinBillLines |
| FinBillAttachment | FinBillAttachments |
| FinTaxType | FinTaxTypes |
| LedgerAccount | LedgerAccounts |
| Journal | Journals |
| RecurringJournal | RecurringJournals |
| RecurringJournalLine | RecurringJournalLines |
| RecurringJournalRun | RecurringJournalRuns |
| JournalLine | JournalLines |
| FinEntryLine | FinEntryLines |

## Verified relationships, invariants and history

This describes the EF source model and checked-in migrations, not a live schema diff. Explicit FK/delete behavior below comes from configuration; service-only links are separately identified. Paths in this section are relative to `apps/api/`.

**Data owner and target customer.** The source configures one organization's payroll/document/staff settings (singleton IDs) and client-derived document branding; it does not implement tenant-scoped organizational ownership. This is evidence of a company-specific deployment model, not proof of production data ownership or a generally validated UAE market/customer fit. Invoice clients and suppliers are counterparties inside that company model, not isolated SaaS tenants. Proposed target-customer positioning elsewhere in the audit is product judgment, not a database fact.

| Relationship / rule | Verified database mapping and consequence | Source |
|---|---|---|
| User ↔ linked worker | Worker.UserId nullable FK uses SetNull on user delete; filtered unique non-null UserId allows at most one linked worker per account. WorkerCode unique; Category restricted to Worker/Employee. | `Data/Configurations/WorkerConfiguration.cs:11-31` |
| Worker operational records | Attendance, worker LeaveRequest, PayrollDetail, WorkerDeduction, StaffPunch and StaffLeaveRequest refer to Worker with Restrict delete behavior. Historical references prevent ordinary hard deletion. Worker portrait is one-to-one shared-key WorkerId with Cascade. | `AttendanceConfiguration.cs:30`; `LeaveRequestConfiguration.cs:17`; `PayrollPeriodConfiguration.cs:29`; `DeductionConfigurations.cs`; `StaffConfigurations.cs:22,90`; `WorkerPhotoConfiguration.cs:12-13` (all under `Data/Configurations/`) |
| Worker attendance/leave uniqueness | One attendance row per WorkerId+WorkDate. Leave end>=start; computed stored inclusive Days uses DATEDIFF+1. Leave date index is not unique: overlap prevention is application logic, not a unique constraint. LeaveAttachment is optional shared-key one-to-one and cascades with request. | `Data/Configurations/AttendanceConfiguration.cs:25`; `LeaveRequestConfiguration.cs:13-26`; `LeaveAttachmentConfiguration.cs:12-13` |
| Payroll snapshots | Unique period Year+Month; unique detail PeriodId+WorkerId. Period→details Cascade; detail→deduction snapshot lines Cascade; detail→worker Restrict. Snapshots copy names/rates/company details rather than depending on subsequent profile values. | `Data/Configurations/PayrollPeriodConfiguration.cs:11-30`; `DeductionConfigurations.cs`; `Services/PayrollService.cs:54-73` |
| Office staff | Punch→worker Restrict; selfie optional one-to-one shared PunchId cascades. Staff leave→worker/type Restrict; attachment optional one-to-one shared request key Cascade. PublicHoliday.Date and StaffLeaveType.Name unique. StaffSettings Id=1 check; seeded settings/type defaults are implementation defaults, not legal entitlement validation. | `Data/Configurations/StaffConfigurations.cs:7-104` |
| Invoice documents | Invoice→client Restrict; lines/payments Cascade with invoice. Number unique only where non-null; draft has null number, issued/cancelled must have one. InvoiceId+LineNo unique. | `Data/Configurations/Phase2Configurations.cs:90-176` |
| Letters/projects | Issued letter→worker Restrict; unique RefNo and Year+Sequence. Certificate request→worker/issued letter Restrict. Progress report→project Restrict, unique ProjectId+ReportDate; report→floors Cascade, unique ReportId+Floor. | `Data/Configurations/Phase2Configurations.cs:180-294` |
| Finance operational references | Entry→account/category/payee/partner/tax type/replaced entry uses Restrict; split lines Cascade from entry and Restrict category. Transfer→source/destination/replaced transfer Restrict. Account→holder user/ledger mapping Restrict; at most one FinAccount per non-null HolderUserId is protected by the filtered unique holder index. Bill lines Cascade; bill/category/attachment references use configured Restrict as applicable. | `Data/Configurations/FinanceConfigurations.cs:7-116,268-314,331-374,416-427` |
| Ledger | JournalLine→journal/account Restrict; journal reversal reference Restrict. Journal Number unique and source identity tuple SourceType+SourceId+Revision+Part unique. Recurring template lines Cascade; runs→template Restrict with unique template+month to prevent duplicate month posting. | `Data/Configurations/FinanceConfigurations.cs:147-190,376-412` |

```mermaid
flowchart LR
  U[User] -->|Worker.UserId FK; SetNull| W[Worker]
  W -->|WorkerId FK; Restrict| A[Attendance]
  W -->|WorkerId FK; Restrict| L[LeaveRequest]
  L -->|shared request key; Cascade| LA[LeaveAttachment]
  W -->|WorkerId FK; Restrict| PD[PayrollDetail]
  PP[PayrollPeriod] -->|PeriodId FK; Cascade| PD
  PD -->|PayrollDetailId FK; Cascade| DL[PayrollDeductionLine]
  W -->|WorkerId FK; Restrict| SP[StaffPunch]
  SP -->|shared PunchId; Cascade| SS[StaffPunchSelfie]
  IC[InvoiceClient] -->|ClientId FK; Restrict| I[Invoice]
  I -->|InvoiceId FK; Cascade| IL[InvoiceLine]
  I -->|InvoiceId FK; Cascade| IP[InvoicePayment]
```

Diagram arrows run principal→dependent; labels state the dependent FK and deletion behavior when principal is deleted. It is intentionally a core subset, not a complete ERD. Unique Worker.UserId narrows account linkage beyond the diagram's arrows.

**Constraint boundaries.** Worker hourly rate >0, nonnegative allowances/overtime; attendance status/approval enum checks plus nonnegative hours and total<=24 enforce basic storage validity. Invoice check enforces Total=SubTotal+VatTotal with nonnegative subtotal/VAT; line quantities/rates nonnegative and payment amount positive. Finance entries require positive amount/nonnegative tax, valid kind/status, capital partner presence rules and void timestamps; transfers require different accounts and positive amount. Issued cheque AccountId+Serial unique filter applies only to Direction=Issued. Journal lines require exactly one positive debit or credit side. These are row-level guards: they do **not** establish all-journal debit=credit, all-line/header reconciliation, statutory VAT accuracy, non-overlapping leave or actor permission. Those need service checks and executed reconciliation tests. See `Data/Configurations/AttendanceConfiguration.cs:11-23`, `WorkerConfiguration.cs:11-16`, `Phase2Configurations.cs:94-160`, `FinanceConfigurations.cs:48-116,120-190,268-277`.

**Money precision.** Storage is not uniformly sized: worker hourly/overtime/basic salary/allowances decimal(9,2), MonthlySalary(10,2); snapshot hours/pay/totals mostly (18,2), rates (9,2); invoice amounts/quantity/rate (14,2); finance amounts/debit/credit (12,2), percentage fields (5,2); live attendance hours (4,2). Two-decimal storage does not prove business rounding correctness; calculators and service request validation still govern inputs and component rounding. Sources: `WorkerConfiguration.cs:22-40`, `PayrollPeriodConfiguration.cs:14,35-45`, `AttendanceConfiguration.cs`, `Phase2Configurations.cs:118-160`, `FinanceConfigurations.cs`.

**Snapshot lifecycle.** Draft payroll calculates current data. Finalise opens a serializable transaction, takes the period application lock, rejects an existing period, negative net pay, pending attendance approval and stale revision, then stores company/rate/detail/deduction snapshots and audit event together. Frozen reads load those snapshots. Reopen takes the same period lock, builds the refreshed draft, removes the frozen period (cascading its snapshot details/lines) and audits previous totals/company/revision before commit. This is a frozen-current-period model with audit trail; it does not retain every prior full snapshot as separate active payroll versions. Month write-lock enforcement also uses application services; it is not a SQL check constraint. Sources: `Services/PayrollService.cs:41-105`, `Services/PayrollPeriodLock.cs`, `Data/Configurations/PayrollPeriodConfiguration.cs`.

**Application links versus FKs.** FinEntry.InvoiceId and BillId have filtered indexes in `FinanceConfigurations.cs` but no corresponding HasOne FK mapping there; journal SourceType/SourceId is a polymorphic application identity rather than a direct relational FK to every source table. Do not draw these as database-enforced relationships. Finance invoice/bill bridges and ledger synchronization maintain business links (`Services/Finance/FinanceInvoiceBridge.cs`, `FinanceLedgerService.cs`). Audit actor names are stored text, not proof of an immutable historical user FK. File receipt metadata refers to folder storage names; database FK integrity does not guarantee file existence.

**Migration history.** Exactly **50** checked-in migration classes, excluding 50 generated Designer companions and one model snapshot, were counted on 2026-11-26. Range: `20261019153307_Initial.cs` through `20261126071706_FinanceAccountantControls.cs`. History introduces authentication/audit, worker/payroll/attendance/leave, invoices/letters/progress, staff and push, then finance/accounts/ledger/VAT/receivables/bills/recurring journals, security stamp and accountant controls. These filenames show incremental source evolution; they do not establish which migrations a deployment has applied or validate a production upgrade/rollback. Verify actual `__EFMigrationsHistory` and restore rehearsal independently under approved access.

## Complete declared controller endpoint inventory

233 HTTP action declarations extracted from controller source. Route constraints are retained. Attribute names reference the policy table above. Line is the HTTP attribute in the source file under `apps/api/Controllers/`. Includes two controllers in SiteProgressController.cs; abstract mapping/filter files expose no actions.

| Controller file:line | Method | Route | Authorization metadata |
|---|---|---|---|
| AttendanceController.cs:14 | GET | `/api/attendance` | `[Authorize(Policy = Policies.AnyUser)]` |
| AttendanceController.cs:18 | PUT | `/api/attendance/{date}` | `[Authorize(Policy = Policies.SupervisorOrAbove)]` |
| AttendanceController.cs:33 | DELETE | `/api/attendance/{date}/{workerId:int}` | `[Authorize(Policy = Policies.SupervisorOrAbove)]` |
| AttendanceController.cs:37 | POST | `/api/attendance/{date}/approve` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| AttendanceController.cs:42 | POST | `/api/attendance/{date}/reject` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| AttendanceController.cs:55 | GET | `/api/attendance/{date}/export/pdf` | `[Authorize(Policy = Policies.AnyUser)]` |
| AttendanceController.cs:59 | GET | `/api/attendance/{date}/export/excel` | `[Authorize(Policy = Policies.AnyUser)]` |
| AttendanceController.cs:63 | GET | `/api/attendance/export/{format}` | `[Authorize(Policy = Policies.AnyUser)]` |
| AttendanceController.cs:98 | GET | `/api/attendance/summary` | `[Authorize(Policy = Policies.AnyUser)]` |
| AttendanceController.cs:103 | GET | `/api/attendance/trend` | `[Authorize(Policy = Policies.AnyUser)]` |
| AuthController.cs:18 | POST | `/api/auth/login` | `Anonymous` |
| AuthController.cs:41 | GET | `/api/auth/me` | `[Authorize(Policy = Policies.AnyUser)]` |
| AuthController.cs:59 | POST | `/api/auth/change-password` | `[Authorize(Policy = Policies.AnyUser)]` |
| CertificateRequestsController.cs:18 | POST | `/api/certificate-requests` | `[Authorize(Policy = Policies.SupervisorOrAbove)]` |
| CertificateRequestsController.cs:23 | GET | `/api/certificate-requests` | `[Authorize(Policy = Policies.AnyUser)]` |
| CertificateRequestsController.cs:31 | GET | `/api/certificate-requests/{id:int}` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| CertificateRequestsController.cs:37 | PUT | `/api/certificate-requests/{id:int}/details` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| CertificateRequestsController.cs:41 | POST | `/api/certificate-requests/{id:int}/submit` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| CertificateRequestsController.cs:45 | POST | `/api/certificate-requests/{id:int}/approve` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| CertificateRequestsController.cs:49 | POST | `/api/certificate-requests/{id:int}/reject` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| DeductionsController.cs:13 | GET | `/api/deductions` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| DeductionsController.cs:22 | PUT | `/api/deductions/{month}` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| DeductionTypesController.cs:13 | GET | `/api/deduction-types` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| DeductionTypesController.cs:17 | POST | `/api/deduction-types` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| DeductionTypesController.cs:22 | PUT | `/api/deduction-types/{id:int}` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| DocumentSettingsController.cs:13 | GET | `/api/documents/settings` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| DocumentSettingsController.cs:17 | PUT | `/api/documents/settings` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| DocumentSettingsController.cs:22 | GET | `/api/documents/images/{kind}` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| DocumentSettingsController.cs:32 | POST | `/api/documents/images/{kind}` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| DocumentSettingsController.cs:36 | DELETE | `/api/documents/images/{kind}` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| FinanceAttentionController.cs:13 | GET | `/api/finance/attention` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceBillsController.cs:24 | GET | `/api/finance/bills` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceBillsController.cs:28 | GET | `/api/finance/bills/{id:int}` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceBillsController.cs:32 | POST | `/api/finance/bills` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceBillsController.cs:36 | POST | `/api/finance/bills/{id:int}/pay` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceBillsController.cs:40 | POST | `/api/finance/bills/{id:int}/payments/{entryId:int}/remove` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceBillsController.cs:44 | POST | `/api/finance/bills/{id:int}/files` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceBillsController.cs:49 | DELETE | `/api/finance/bills/{id:int}/files/{fileId:int}` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceBillsController.cs:53 | GET | `/api/finance/bills/files/{fileId:int}` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceBillsController.cs:64 | POST | `/api/finance/bills/{id:int}/void` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:26 | GET | `/api/finance/dashboard` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:34 | GET | `/api/finance/import/{kind}/template` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:42 | POST | `/api/finance/import/{kind}` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:56 | GET | `/api/finance/submitters` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:60 | PUT | `/api/finance/submitters/{userId:int}` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:64 | POST | `/api/finance/expenses/{id:int}/approve` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:68 | POST | `/api/finance/expenses/{id:int}/reject` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:74 | GET | `/api/finance/tax-types` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:79 | GET | `/api/finance/reports/vat` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:91 | PUT | `/api/finance/categories/{id:int}/tax-default` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:97 | GET | `/api/finance/cheques` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:104 | GET | `/api/finance/cheques/summary` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:108 | GET | `/api/finance/cheques/{id:int}` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:112 | POST | `/api/finance/cheques` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:116 | PUT | `/api/finance/cheques/{id:int}` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:120 | POST | `/api/finance/cheques/{id:int}/status` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:126 | GET | `/api/finance/payees` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:130 | POST | `/api/finance/payees` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:134 | PUT | `/api/finance/payees/{id:int}` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:140 | GET | `/api/finance/partners` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:144 | POST | `/api/finance/partners` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:148 | PUT | `/api/finance/partners/{id:int}` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:153 | GET | `/api/finance/capital` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:159 | POST | `/api/finance/capital/contributions` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:165 | POST | `/api/finance/capital/returns` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:171 | GET | `/api/finance/capital/{id:int}` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:177 | PUT | `/api/finance/capital/{id:int}` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:184 | POST | `/api/finance/capital/{id:int}/void` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:193 | GET | `/api/finance/reports/summary` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:218 | GET | `/api/finance/accounts` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:222 | POST | `/api/finance/accounts` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:227 | PUT | `/api/finance/accounts/{id:int}` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:232 | POST | `/api/finance/accounts/{id:int}/deactivate` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:236 | POST | `/api/finance/accounts/{id:int}/activate` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:242 | GET | `/api/finance/categories` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:247 | POST | `/api/finance/categories` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:252 | PUT | `/api/finance/categories/{id:int}` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:259 | GET | `/api/finance/expenses` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:266 | GET | `/api/finance/expenses/{id:int}` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:270 | POST | `/api/finance/expenses` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:276 | PUT | `/api/finance/expenses/{id:int}` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:282 | POST | `/api/finance/expenses/{id:int}/void` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:287 | GET | `/api/finance/expenses/parties` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:293 | GET | `/api/finance/income` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:300 | GET | `/api/finance/income/{id:int}` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:304 | POST | `/api/finance/income` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:310 | PUT | `/api/finance/income/{id:int}` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:316 | POST | `/api/finance/income/{id:int}/void` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:321 | GET | `/api/finance/income/parties` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:325 | GET | `/api/finance/attachments/{id:int}` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:338 | GET | `/api/finance/month-locks` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:342 | POST | `/api/finance/month-locks/{month}/lock` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:346 | POST | `/api/finance/month-locks/{month}/unlock` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:353 | GET | `/api/finance/transfers` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:359 | PUT | `/api/finance/transfers/{id:int}` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:364 | POST | `/api/finance/transfers/{id:int}/void` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceController.cs:369 | POST | `/api/finance/transfers` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceSearchController.cs:13 | GET | `/api/finance/search` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceSubmitController.cs:31 | GET | `/api/finance/my/options` | `[Authorize(Policy = Policies.FinanceSubmit)]` |
| FinanceSubmitController.cs:52 | GET | `/api/finance/my/expenses` | `[Authorize(Policy = Policies.FinanceSubmit)]` |
| FinanceSubmitController.cs:57 | POST | `/api/finance/my/expenses` | `[Authorize(Policy = Policies.FinanceSubmit)]` |
| FinanceSubmitController.cs:63 | GET | `/api/finance/my/attachments/{id:int}` | `[Authorize(Policy = Policies.FinanceSubmit)]` |
| FinanceTaxSettingsController.cs:16 | GET | `/api/finance/tax-period` | `[Authorize(Policy = Policies.Finance)]` |
| FinanceTaxSettingsController.cs:24 | PUT | `/api/finance/tax-period` | `[Authorize(Roles = Roles.Administrator + "," + Roles.Manager)]` |
| HealthController.cs:14 | GET | `/api/health` | `Anonymous (class AllowAnonymous at line 10)` |
| InvoiceClientsController.cs:12 | GET | `/api/invoice-clients` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| InvoiceClientsController.cs:16 | POST | `/api/invoice-clients` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| InvoiceClientsController.cs:20 | PUT | `/api/invoice-clients/{id:int}` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| InvoicesController.cs:13 | GET | `/api/invoices` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| InvoicesController.cs:19 | GET | `/api/invoices/export` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| InvoicesController.cs:31 | GET | `/api/invoices/{id:int}` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| InvoicesController.cs:35 | GET | `/api/invoices/{id:int}/pdf` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| InvoicesController.cs:53 | POST | `/api/invoices` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| InvoicesController.cs:57 | PUT | `/api/invoices/{id:int}` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| InvoicesController.cs:61 | DELETE | `/api/invoices/{id:int}` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| InvoicesController.cs:65 | POST | `/api/invoices/{id:int}/duplicate` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| InvoicesController.cs:69 | POST | `/api/invoices/{id:int}/issue` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| InvoicesController.cs:73 | POST | `/api/invoices/{id:int}/cancel` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| InvoicesController.cs:77 | POST | `/api/invoices/{id:int}/payments` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| InvoicesController.cs:81 | DELETE | `/api/invoices/{id:int}/payments/{paymentId:int}` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| LeaveController.cs:15 | GET | `/api/leave/export/{format:regex(^(pdf&#124;excel)$)}` | `[Authorize(Policy = Policies.AnyUser)]` |
| LeaveController.cs:34 | GET | `/api/leave/balances` | `[Authorize(Policy = Policies.AnyUser)]` |
| LeaveController.cs:38 | GET | `/api/leave` | `[Authorize(Policy = Policies.AnyUser)]` |
| LeaveController.cs:43 | POST | `/api/leave` | `[Authorize(Policy = Policies.SupervisorOrAbove)]` |
| LeaveController.cs:55 | GET | `/api/leave/{id:int}/attachment` | `[Authorize(Policy = Policies.AnyUser)]` |
| LeaveController.cs:66 | POST | `/api/leave/{id:int}/approve` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| LeaveController.cs:70 | POST | `/api/leave/{id:int}/reject` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| LeaveController.cs:85 | DELETE | `/api/leave/{id:int}` | `[Authorize(Policy = Policies.SupervisorOrAbove)]` |
| LedgerController.cs:46 | GET | `/api/finance/ledger/accounts` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:50 | POST | `/api/finance/ledger/accounts` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:54 | PUT | `/api/finance/ledger/accounts/{id:int}` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:58 | GET | `/api/finance/ledger/trial-balance` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:65 | GET | `/api/finance/ledger/profit-and-loss` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:70 | GET | `/api/finance/ledger/balance-sheet` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:77 | GET | `/api/finance/ledger/accounts/{id:int}/statement` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:82 | GET | `/api/finance/ledger/journals` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:90 | POST | `/api/finance/ledger/journals` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:94 | POST | `/api/finance/ledger/journals/{id:int}/reverse` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:99 | GET | `/api/finance/ledger/check` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:103 | GET | `/api/finance/ledger/mappings` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:108 | PUT | `/api/finance/ledger/mappings/{kind}/{id:int}` | `[Authorize(Policy = Policies.AdminOnly)]` |
| LedgerController.cs:113 | GET | `/api/finance/ledger/years` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:118 | POST | `/api/finance/ledger/years/{year:int}/close` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:123 | POST | `/api/finance/ledger/years/{year:int}/reopen` | `[Authorize(Policy = Policies.AdminOnly)]` |
| LedgerController.cs:128 | GET | `/api/finance/ledger/receivables` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:133 | GET | `/api/finance/ledger/payables` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:138 | GET | `/api/finance/ledger/recurring` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:142 | POST | `/api/finance/ledger/recurring` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:146 | POST | `/api/finance/ledger/recurring/{id:int}/stop` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:151 | POST | `/api/finance/ledger/recurring/post-due` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:155 | POST | `/api/finance/ledger/sync` | `[Authorize(Policy = Policies.Finance)]` |
| LedgerController.cs:160 | POST | `/api/finance/ledger/rebuild` | `[Authorize(Policy = Policies.AdminOnly)]` |
| LettersController.cs:17 | GET | `/api/letters` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| LettersController.cs:31 | POST | `/api/letters/preview` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| LettersController.cs:35 | GET | `/api/letters/{id:int}` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| LettersController.cs:39 | GET | `/api/letters/{id:int}/pdf` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| LettersController.cs:58 | GET | `/api/letters/images/{kind:regex(^(logo&#124;seal&#124;signature)$)}` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| PayrollController.cs:15 | GET | `/api/payroll` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| PayrollController.cs:24 | GET | `/api/payroll/pdf` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| PayrollController.cs:40 | GET | `/api/payroll/{month}/payslips/pdf` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| PayrollController.cs:44 | GET | `/api/payroll/{month}/payslips/{workerId:int}/pdf` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| PayrollController.cs:68 | POST | `/api/payroll/{month}/finalise` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| PayrollController.cs:86 | DELETE | `/api/payroll/{month}/finalise` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| PushController.cs:23 | GET | `/api/push/config` | `[Authorize]` |
| PushController.cs:26 | POST | `/api/push/subscribe` | `[Authorize]` |
| PushController.cs:52 | POST | `/api/push/unsubscribe` | `[Authorize]` |
| SettingsController.cs:13 | GET | `/api/settings/payroll` | `[Authorize(Policy = Policies.AnyUser)]` |
| SettingsController.cs:19 | PUT | `/api/settings/payroll` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| SiteProgressController.cs:15 | GET | `/api/site-projects` | `[Authorize(Policy = Policies.SiteProgressAccess)]` |
| SiteProgressController.cs:20 | POST | `/api/site-projects` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| SiteProgressController.cs:25 | PUT | `/api/site-projects/{id:int}` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| SiteProgressController.cs:36 | GET | `/api/site-progress/{projectId:int}/dates` | `[Authorize(Policy = Policies.SiteProgressAccess)]` |
| SiteProgressController.cs:40 | GET | `/api/site-progress/{projectId:int}` | `[Authorize(Policy = Policies.SiteProgressAccess)]` |
| SiteProgressController.cs:46 | PUT | `/api/site-progress/{projectId:int}` | `[Authorize(Policy = Policies.SupervisorOrAbove)]` |
| SiteProgressController.cs:51 | PUT | `/api/site-progress/{projectId:int}/{date}` | `[Authorize(Policy = Policies.SupervisorOrAbove)]` |
| SiteProgressController.cs:68 | DELETE | `/api/site-progress/{projectId:int}/{date}` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| SiteProgressController.cs:73 | GET | `/api/site-progress/{projectId:int}/csv` | `[Authorize(Policy = Policies.SiteProgressAccess)]` |
| SiteProgressController.cs:81 | GET | `/api/site-progress/{projectId:int}/pdf` | `[Authorize(Policy = Policies.SiteProgressAccess)]` |
| StaffController.cs:32 | GET | `/api/staff/me` | `[Authorize(Policy = Policies.AnyUser)]` |
| StaffController.cs:36 | GET | `/api/staff/me/profile` | `[Authorize(Policy = Policies.AnyUser)]` |
| StaffController.cs:40 | POST | `/api/staff/me/punch` | `[Authorize(Policy = Policies.AnyUser)]` |
| StaffController.cs:44 | GET | `/api/staff/me/days` | `[Authorize(Policy = Policies.AnyUser)]` |
| StaffController.cs:49 | GET | `/api/staff/me/day` | `[Authorize(Policy = Policies.AnyUser)]` |
| StaffController.cs:53 | GET | `/api/staff/me/leave` | `[Authorize(Policy = Policies.AnyUser)]` |
| StaffController.cs:57 | POST | `/api/staff/me/leave` | `[Authorize(Policy = Policies.AnyUser)]` |
| StaffController.cs:70 | GET | `/api/staff/me/leave/{id:int}/attachment` | `[Authorize(Policy = Policies.AnyUser)]` |
| StaffController.cs:74 | GET | `/api/staff/leave/{id:int}/attachment` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| StaffController.cs:88 | GET | `/api/staff/me/letters` | `[Authorize(Policy = Policies.AnyUser)]` |
| StaffController.cs:96 | POST | `/api/staff/me/letters` | `[Authorize(Policy = Policies.AnyUser)]` |
| StaffController.cs:112 | GET | `/api/staff/me/letters/{id:int}/pdf` | `[Authorize(Policy = Policies.AnyUser)]` |
| StaffController.cs:132 | POST | `/api/staff/me/leave/{id:int}/cancel` | `[Authorize(Policy = Policies.AnyUser)]` |
| StaffController.cs:137 | GET | `/api/staff/punches/{id:long}/selfie` | `[Authorize(Policy = Policies.AnyUser)]` |
| StaffController.cs:152 | GET | `/api/staff/settings` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| StaffController.cs:156 | PUT | `/api/staff/settings` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| StaffController.cs:160 | GET | `/api/staff/holidays` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| StaffController.cs:164 | POST | `/api/staff/holidays` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| StaffController.cs:172 | DELETE | `/api/staff/holidays/{id:int}` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| StaffController.cs:179 | GET | `/api/staff/linkable-users` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| StaffController.cs:184 | POST | `/api/staff/employees/{workerId:int}/login` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| StaffController.cs:193 | DELETE | `/api/staff/employees/{workerId:int}/login` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| StaffController.cs:200 | GET | `/api/staff/dashboard` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| StaffController.cs:204 | GET | `/api/staff/attendance` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| StaffController.cs:209 | GET | `/api/staff/attendance/{workerId:int}` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| StaffController.cs:214 | POST | `/api/staff/punches` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| StaffController.cs:218 | POST | `/api/staff/punches/{id:long}/void` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| StaffController.cs:222 | GET | `/api/staff/report` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| StaffController.cs:227 | GET | `/api/staff/report/export/{format:regex(^(pdf&#124;excel)$)}` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| StaffController.cs:233 | GET | `/api/staff/payroll` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| StaffController.cs:238 | GET | `/api/staff/payroll/payslip` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| StaffController.cs:255 | GET | `/api/staff/payroll/export/{format:regex(^(pdf&#124;excel)$)}` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| StaffController.cs:262 | GET | `/api/staff/leave-types` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| StaffController.cs:266 | POST | `/api/staff/leave-types` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| StaffController.cs:274 | PUT | `/api/staff/leave-types/{id:int}` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| StaffController.cs:278 | GET | `/api/staff/leave` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| StaffController.cs:283 | GET | `/api/staff/leave/balances` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| StaffController.cs:288 | POST | `/api/staff/leave/{id:int}/approve` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| StaffController.cs:292 | POST | `/api/staff/leave/{id:int}/reject` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| StaffController.cs:308 | GET | `/api/staff/leave/export/{format:regex(^(pdf&#124;excel)$)}` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| UsersController.cs:16 | GET | `/api/users` | `[Authorize(Roles = $"{Roles.Administrator},{Roles.Manager}")]` |
| UsersController.cs:19 | POST | `/api/users` | `[Authorize(Roles = $"{Roles.Administrator},{Roles.Manager}")]` |
| UsersController.cs:26 | PUT | `/api/users/{id:int}` | `[Authorize(Roles = $"{Roles.Administrator},{Roles.Manager}")]` |
| UsersController.cs:33 | POST | `/api/users/{id:int}/reset-password` | `[Authorize(Roles = $"{Roles.Administrator},{Roles.Manager}")]` |
| UsersController.cs:40 | DELETE | `/api/users/{id:int}` | `[Authorize(Roles = $"{Roles.Administrator},{Roles.Manager}")]` |
| WorkersController.cs:14 | GET | `/api/workers` | `[Authorize(Policy = Policies.AnyUser)]` |
| WorkersController.cs:23 | GET | `/api/workers/next-code` | `[Authorize(Policy = Policies.AnyUser)]` |
| WorkersController.cs:28 | GET | `/api/workers/{id:int}` | `[Authorize(Policy = Policies.AnyUser)]` |
| WorkersController.cs:36 | GET | `/api/workers/{id:int}/photo` | `[Authorize(Policy = Policies.AnyUser)]` |
| WorkersController.cs:46 | GET | `/api/workers/{id:int}/profile/pdf` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| WorkersController.cs:63 | POST | `/api/workers` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| WorkersController.cs:73 | PUT | `/api/workers/{id:int}` | `[Authorize(Policy = Policies.ManagerAdminOrHr)]` |
| WorkersController.cs:79 | POST | `/api/workers/{id:int}/deactivate` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| WorkersController.cs:84 | POST | `/api/workers/{id:int}/activate` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
| WorkersController.cs:89 | DELETE | `/api/workers/{id:int}` | `[Authorize(Policy = Policies.ManagerOrAdmin)]` |
