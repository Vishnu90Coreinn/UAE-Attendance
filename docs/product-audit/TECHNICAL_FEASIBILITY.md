# Technical feasibility and delivery design

26 November 2026. Proposed architecture based on current source, [inventory](APPLICATION_INVENTORY.md), [security](SECURITY_REVIEW.md), [UX](UI_UX_AUDIT.md) and [recommendation cards](FEATURE_RECOMMENDATIONS.md). No schema migration, application implementation or data correction was performed. Runtime gaps and external requirements need targeted validation before commitment. Estimates are engineering person-day ranges under the assumptions in FEATURE_RECOMMENDATIONS.md, not delivery promises.

## Verification status at final reconciliation

The [serial integration log](evidence/api-integration-serial.txt) records 1,355 passing test cases / 0 failed / 0 skipped in 8m53s. API unit 129 and bounded frontend 883 passed; TypeScript and frontend production build passed. Original failed runs remain visible in [QA results](QA_TEST_RESULTS.md). The earlier role matrix contains 26 selected authentication/permission assertions, including six login-role checks and checks across three role-gated endpoints; it is not 26 distinct API boundaries. Administrator/Viewer page checks rendered 22/20 selected pages with two expected Viewer denials.

Later [isolated execution evidence](evidence/execution-live-results.json), using unchanged source on API 5211/web 5274 with a separate synthetic database, confirms EX-FIN-06 tax-catalog 503 saves a 105 expense with zero VAT despite receipt VAT of 5; EX-FIN-07 voids the fixture. EX-DED-01/EX-INV-01 reproduce internal-navigation draft loss. EX-SEC-01 records 30 accounts created on first Viewer GET, while EX-SEC-02 records unchanged measured ledger/audit state on a converged Books visit. Existing controls also pass selected attendance approval, payroll freeze/lock/reopen, invoice/bill partial-payment, cash/custody and ledger/VAT reconciliation cases (EX-ATT-01–04, EX-PAY-01–08, EX-INV-02–07, EX-BIL-01–03, EX-PET-01–04, EX-LED-01–03, EX-VAT-01). These are bounded positive financial evidence, not a failed-posting finding or proof of every lifecycle. Workers/Progress overflow remains in [layout evidence](evidence/layout-results.json). Real-device camera/location, full accessibility, customer cutover, production restore and native payroll/project/localized-output completeness remain unaccepted. Emulated camera cases do not establish real-device behavior.

## Baseline and constraints

The current system is a React/TypeScript SPA and ASP.NET Core/.NET 10 modular monolith with one EF Core SQL Server AppDbContext, 51 declared DbSets and 233 controller HTTP action declarations. Source-backed modules already cover workers, office staff, site attendance, two leave/payroll models, documents, projects/progress, invoices, finance and a double-entry ledger. Keep that deployment shape for this scope. A separate microservice, generic workflow engine, distributed cache or AI dependency is not justified by the audited problems.

The data model is single-company; no proven tenant partition was found. None of these recommendations implies safe multi-company SaaS. Introducing tenancy would require a separate security/data migration design, including file paths, numbering, cache, background jobs, exports and all FK/query boundaries.

Existing role names are coarse and comments are sometimes stale. `Program.cs:184-192`, EmployeeScope and ViewerReadOnly plus service checks determine access. Frontend navigation cannot become the authority. Frontend route/contract inventory is [USER_JOURNEY_MAP.md](USER_JOURNEY_MAP.md); security exposure and deployment uncertainty are distinct.

## Existing entities versus proposed additions

All new types below are **optional design candidates**, not approved backlog or declarations that presently exist. Confirm need before schema design; reuse existing guards, journals and queues. All numerical effort hypotheses in the recommendation cards have **Low confidence** and need a work breakdown for the selected slice. Avoid duplicate balance/payroll/accounting truth.

| Domain / current source | Existing facts to reuse | Candidate additions / key invariant |
|---|---|---|
| Users, scope and audit: `Data/Entities/User.cs`, `AuditLog.cs`, `Worker.cs` | User roles/status, linked worker identity, expense permission; shared Worker for site/office; audit storage | Approved permission projection; normalized UserProjectAssignment/UserWorkerScope only if assignment-based policy is required, effective start/end and actor. Deny by default; scope is not inferred from arbitrary work-location strings |
| Worker leave: `LeaveRequest.cs`, `LeaveAttachment.cs` | Status, worker linkage, attachment | Prefer service/query authorization over duplicating attachment tables; explicit medical classification/case access if approved. Every download/export checks scope |
| Attendance/staff: `Attendance.cs`, `Staff.cs` | Site day/status/hours; StaffPunch plus selfie/location; distinct office rules; reasoned HR manual punches proved in EX-OFF-02/03 | First add missing route guards and discoverability of existing manual correction. Durable typed drafts or CorrectionRequest are optional only after observed recovery/correction demand; no incidental photo/selfie cache |
| Payroll: `PayrollPeriod.cs:3-47`, `Deductions.cs` | Finalized PayrollPeriod + detail copies of name/rate/hours/absence/OT/deductions, linked deduction lines | Versioned pay-source explanation and PayrollPostingLink. Current ReopenAsync removes PayrollPeriod (`Services/PayrollService.cs:83-99`), after capturing prior information for audit. Preserve an immutable pay-run version before adding a financial-history FK; an audit event is not a substitute for an addressable approved version. Office summary needs an approved immutable-run design before equivalent posting |
| Finance: `Finance.cs` | FinAccount opening balance/date, holder and ledger mapping; FinCategory tax/no-VAT/system flags; entry correct/void chain, source invoice/bill IDs, line splits; transfers, bills, capital, cheques, locks, files | No new tax engine for REC-03. Optional CutoverRun/CheckResult/SignOff stores evidence/provenance, never a second balance. Draft ownership/expiry and correction requests separate from posted entries |
| Ledger: `Ledger.cs:18-94` | Source type/ID, Revision, Part and reversal links; unique SourceType+SourceId+Revision+Part (`FinanceConfigurations.cs:191`); balanced-post guard, semaphore and SQL transaction (`FinanceLedgerService.cs:172-206`); explicit sync/rebuild commands (`LedgerController.cs:155-161`) | Reuse these controls. Separate initialization/sync from reads; define actor/freshness/completion behavior. LedgerWorkItem/outbox is optional only if characterized source/post failure boundaries require asynchronous processing; do not add duplicate revision/uniqueness schema |
| Projects: `Phase2Entities.cs` | SiteProject, dated SiteProgressReport/Floor; Invoice.Project is free text, InvoiceLine financial amounts | Deferred discovery. A reviewed expense/bill/invoice project-tag pilot may be sufficient if needed. No labor allocation model until approved historical time/allocation inputs exist; no automatic text-name matching |
| Documents/invoices: `Phase2Entities.cs:8-143` | Company document settings, client, issued invoice snapshot, line, payment→FinEntryId | Stable URL state needs no schema. Localized adapters may add versioned ExportRun/BankProfile after discovery; do not rewrite issued document snapshots when fonts or company data change |
| Operations/session: `PushDevice.cs`, retention service and current auth | Push device subscriptions, current JWT security-stamp checks, structured logs/correlation, hosted retention service | Revocable Session/refresh state if selected; JobRun status or external monitor evidence; counts/limits/egress policy. Choose one session model including CSRF design if cookie based |

Names such as ProjectAllocation and LedgerWorkItem should become concrete typed tables/configurations only after the integration contract is agreed. A polymorphic source ID alone does not enforce referential integrity: typed join entities or domain-specific FKs are preferable where practical; otherwise service validation and orphan checks must be explicit.

## Key architecture decisions

### 1. Separate read and command paths before adding integrations

Current ledger GET can synchronize and persist (SEC-05). First characterize its complete dependency graph, including exports and year-end/read service calls. Seed chart/mappings through an explicit controlled initialization or authorized command; query endpoints read a known committed state and return posting freshness information. A Viewer request must not perform seed, reversal, backfill or repair work.

Existing sync already uses a SQL transaction and source revision uniqueness; selected financial chains reconcile in EX-LED-01–03. Characterize whether source mutation and posting completion share a transaction and how a failed sync is reported before deciding remediation. Prefer the smallest same-database completion boundary. An outbox/worker becomes a separately justified option only when atomic posting cannot meet the measured requirement; no failed business posting was established by the passing financial chain or the earlier test-harness errors.

Preserve the existing unique source/revision/part key, balanced-post guard and reversal chain; do not confuse journal revision with a newly proposed durable source command. Test empty and converged reads, two concurrent source changes and chosen crash/retry boundaries. Pending/retrying UI and close blocking apply if eventual processing is selected; they are not prerequisites for introducing a queue. Reuse authorized sync and Administrator rebuild, with explicit attribution and safe maintenance evidence. Historical rebuilding is not a report-read responsibility.

### 2. Preserve calculation and accounting truth

Payroll calculations stay in payroll services; finance does not recalculate wages from current Worker rates. Use approved immutable payroll snapshots and record the policy/mapping version used for posting. Clarify separate site versus office payroll before offering one combined “run”. The current office summary does not itself establish a finalized immutable office pay-run entity.

Accountant decisions needed: accrual date, wage expense/payable accounts, deduction liabilities, salary advances, settlement accounts, project labor basis, reopen/reversal behavior and treatment of legacy/manual salary expense entries. Prevent payment settlement from recognizing the expense a second time. “Explainable” means each number points to its applied source/version and rule; it does not mean implementing a new statutory formula without specialist review.

### 3. Add project allocation incrementally

Defer implementation until the owner demonstrates a job-cost decision and usable source inputs. Prefer existing SiteProject over a new master where suitable. If selected, a bounded first pilot tags/splits expense/bill/invoice amounts with an Unallocated bucket, original labels and explicit net/VAT/nonrecoverable-tax basis. It need not depend on a native payroll bridge. Keep cash/accrual and committed/recognized/paid distinctions explicit; do not auto-link same-looking labels.

Labor attribution needs approved project/time allocation; a worker's current site string or a floor's completion percentage is not historical time allocation. Use finalized pay and approved timesheet/allocation basis for the later labor slice. Quantity survey, fabrication inventory, retention, procurement, variations and earned-value revenue are excluded unless separately discovered. Cost reports reconcile allocations to source records; the ledger stays the accounting authority.

### 4. Treat form recovery as domain work, not API caching

Add the missing deductions/invoice internal-exit guards first, replaying EX-DED-01/EX-INV-01; preserve existing attendance/progress guards and Invoice Draft save. Explicit Cancel and Discard semantics require a deliberate product decision. Durable recovery is a separate option requiring observed need and domain-owned schema/revision/expiry/privacy rules. Validate restore against locked/newer server state. No API cache or offline mutation queue is required for the demonstrated navigation defect.

Server-backed drafts are preferable for sensitive data and shared-device boundaries if product approves persistence. If local metadata is used, minimize it and clear it on logout/user change; do not store medical images, selfies, bearer tokens or full personal records as a side effect of draft work. Actual offline entry, conflict resolution and device storage security would be a separate feature with real-device acceptance.

The existing decision surfaces also need preservation: Dashboard Waiting combines attendance/site-leave/office-leave counts, age, sorting and links (`DashboardPage.tsx:39-42,68-81`; `widgets.tsx:533-594`), and Finance AttentionCard lists expense approvals (`AttentionCard.tsx:43`). REC-09 should extend a demonstrated missing source/filter or certificate state within these components; a new persisted queue, task-summary backend or workflow engine is deferred. Existing HR manual punches passed EX-OFF-02/03, so REC-12 begins with recovery guidance and observed correction demand before request-table design.

### 5. Security and operations are cross-cutting release criteria

REC-01 scope must cover list/detail/nested DTO/photo/attachment/PDF/Excel/CSV and aggregate counts. Counterexamples include a protected detail view with an unfiltered export or a task count that reveals another crew's case. Restrict medical evidence independently of an operational leave label. Proposed project costing must not give a Supervisor salary visibility through project labor drilldown.

REC-10 must validate deployment topology rather than infer it from absent middleware. Configure trusted proxies and verify actual ingress client-IP/scheme behavior. Define session expiry/revocation/shared-device behavior and password-change throttling. Push egress needs bounded approved destinations/public-address rules plus DNS/redirect handling and subscription limits. Backup and restore must include both SQL data and receipt files with consistent references, permissions and encryption. Retention decisions include derived location, backups and job failure monitoring; avoid claiming deletion from source schedule alone.

## Delivery order and dependencies

| Stage | Recommendations / deliverable | Entry dependency | Exit evidence | Directional engineering effort |
|---|---|---|---|---|
| 0: decide bounded scope | Approve access/default policies and accountant examples; confirm cutover dates and source extracts; inspect remaining sync/failure boundaries | Retained execution evidence, named owner/accountant | Scoped backlog distinguishing fixes, evidence work and optional expansion | Low confidence; size selected discovery tasks first |
| 1: trust | REC-01 minimal DTO/document scope; REC-02 observational initialization/read paths using existing controls; REC-03 tax-error blocking; immediate REC-04 guards | Approved policies and characterized call graph | Replay EX-FIN-06/07, EX-DED-01/EX-INV-01, empty/converged Viewer reads; preserve passing financial and payroll invariants | No combined stage estimate justified yet; card ranges are Low-confidence hypotheses |
| 2: prove operation | REC-05 exported cutover pack; REC-10 actual restore/ingress evidence then confirmed remediation; REC-11 bounded links/layout/keyboard fixes | Target hosting, representative source extracts and financial acceptance rules | Accountant dry run, restore evidence, actionable runbook and precise source navigation | Re-estimate selected scripts/repairs; external reviews and source quality affect elapsed time |
| 3: daily efficiency discovery | REC-12 existing manual-correction guidance/demand; small REC-09 extensions only if observed | Existing decision surfaces and HR manual-punch evidence | Reduced off-system friction or a confirmed request use case; no duplicate queue | New queue and request tables deferred; prior 12–22 combined range is not a commitment |
| 4: optional traceability pilot | REC-06 worker-payroll posting/explanation only | Accountant policy, stable approved pay version, characterized posting boundary | Golden-pay/posting/reopen/settlement chain; existing payroll controls preserved | Original 15–28 after discovery is Low confidence; office/self-service extension excluded |
| Deferred job insight | REC-07 expense/bill/invoice tagging only if need proven; labor separate | Usable financial project mapping; labor requires its own historical allocation capture | Selected financial totals reconcile; no pay-cost claim before labor model exists | Original 20–35 is a Low-confidence financial-tagging hypothesis, not labor delivery |
| Applicability discovery | REC-08 UAE bank/benefit/Arabic/e-invoice needs may be checked before optional bridge work | Named customer need and official current specs | Applicability decision, targeted gap check, validated sample specification | Original 3–6 discovery hypothesis has Low confidence; adapter build unscheduled |

Earlier combined stage ranges were not derived from a scoped work breakdown and are withdrawn as schedule guidance. Card ranges remain visible as Low-confidence historical hypotheses; they cannot be added into release dates or used as funded estimates. Capacity, source-data quality, ownership decisions and external validation determine schedule. A high-scoring strategic feature cannot bypass authorization or accounting-integrity release gates.

## Verification by risk

| Area | Necessary evidence before completion |
|---|---|
| Permission changes | Actor/subject/site matrix, absent assignment and stale assignment, list/detail/nested/export/aggregate/attachment denial, Employee own access, HR vs M and Viewer observational reads |
| Ledger separation | Before/after database diff for all ledger/report GETs; transaction/outbox crash boundaries; duplicate command and concurrent decision; reversal/reopen, month/year locks, historic backfill rehearsal |
| VAT/form behavior | Slow/error/empty/disabled tax configuration, explicit no-VAT versus unselected, bill default, category change, split/recovery rounding, retained attachments and matching backend/export totals |
| Draft recovery | Cancel/nav/back/reload and process restart; new user/shared device; stale revision/expired draft; failed save; finalized period; accessibility and phone keyboard overlay |
| Cutover | Signed opening trial balance, bank/book/uncleared-cheque bridge, partners/custody/AR/AP/VAT, file counts/hashes/links, source-target differences and accepted exceptions, one agreed comparison period, restored-copy rollback |
| Payroll bridge | Applied rates/approved hours/leave/absence/OT/deductions, rounding and net pay; same snapshot export; posting retry and settlement; reopen/reversal/late correction, worker own explanation without others' pay |
| Project allocation | Multi-project split, rounding/unallocated, old text ambiguity, inactive project, correction history, cash/accrual classification, restrictive cost access, matching source/ledger totals |
| Operational readiness | Actual ingress/TLS/headers/proxy IP; backups + receipt restore and measured RPO/RTO; session revocation, throttle/egress/retention controls; alerts to responsible operator; release/migration rollback |
| Localized adapters | Implementation-date authoritative requirements, applicable employer/bank/provider configuration, approved fictional samples and rejection recovery; Arabic shaping/RTL/render checks where selected; no vendor claim substituted for validation |

Refer to [QA plan](QA_TEST_PLAN.md) and [regression plan](REGRESSION_TEST_PLAN.md) for broader scenarios. Existing tests and a successful route load do not satisfy the above failure/authorization/accountant checks. Release evidence should name build, environment, role, scenario, result and limitations; do not include credentials or personal/bank data.

## Scope decisions that would change estimates

The largest uncertainties are assignment-based authorization policy, the migration from current payroll-period removal on reopen to stable approved version identities, the full GET synchronization call graph, historical posting constraints, office payroll immutability, number/quality of legacy extracts, needed labor-allocation granularity, actual deployment access and external bank/regulatory validation. Resolve these in the first discovery slice and update effort/risk scores with evidence.

Deferred unless separately justified: multi-company tenancy, continuous location tracking, facial liveness/biometric identity, full offline write synchronization, full construction ERP/quantity valuation, automatic tax filing and generic AI automation. These are separate product/security commitments, not shortcuts for the reliability and traceability work above.
