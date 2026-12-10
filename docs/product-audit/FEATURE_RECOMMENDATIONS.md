# Feature recommendations and prioritization

26 November 2026. Proposed product work only; no application implementation is authorized or included. Inputs: [application inventory](APPLICATION_INVENTORY.md), [security review](SECURITY_REVIEW.md), [source UX audit](UI_UX_AUDIT.md), [journeys](USER_JOURNEY_MAP.md), [competitor research](COMPETITOR_RESEARCH.md) and its [dated source register](evidence/competitor-sources.md). Source anchors below substantiate current code behavior; vendor material establishes a benchmark, not a requirement or tested product outcome.

Every candidate described as missing or partial must pass **targeted current-code and live-workflow validation before commitment**. Review private integrations, supported deployment configuration and the customer's actual process; route presence and keyword absence alone cannot establish a gap. Source-confirmed defects can be triaged now, but their fix still needs a reproducible case and acceptance evidence. No claims of legal, tax, security or bank compliance are made.

## Current verification supporting prioritization

The later [isolated execution evidence](evidence/execution-live-results.json), against API 5211/web 5274 and a separate synthetic database on unchanged source, strengthens specific priorities. EX-FIN-06 confirms a tax-catalog 503 bypasses the VAT decision and persists a synthetic 105 expense with zero VAT despite its receipt's 5 VAT; EX-FIN-07 explicitly voids that fixture. EX-DED-01 and EX-INV-01 reproduce unsaved draft loss on internal navigation. Earlier LIVE-D01 only proves explicit Cancel discards local input; the newer navigation cases establish the stronger accidental-loss concern. LIVE-V01 observes Standard VAT preselection, whose policy suitability still requires accountant approval.

The serial API integration run passed **1,355 tests in 8m53s**; API unit **129**, bounded frontend **883**, typecheck and production frontend build passed. Original failed/incomplete runs remain in [QA results](QA_TEST_RESULTS.md). The earlier [role matrix](evidence/api-role-matrix.json) contains **26 selected authentication/permission assertions**, including six login-role checks and checks across three role-gated endpoints; it is not 26 distinct endpoint boundaries. New isolated cases exercise attendance submit/return/resubmit/approve (EX-ATT-01–04), payroll finalization/locks/frozen rates/reopen (EX-PAY-01–08), and linked invoice/bill/payment, cash/custody, VAT and ledger reconciliation (EX-INV-02–07, EX-BIL-01–03, EX-PET-01–04, EX-LED-01–03, EX-VAT-01). These support existing financial behavior in the selected fictional chain; they do not show failed posting or accept every workflow. EX-SEC-01 proves first Viewer GET seeds 30 accounts; EX-SEC-02 records unchanged measured ledger/audit state on a converged Viewer Books visit. Do not generalize either state to all GETs.

[Responsive evidence](evidence/layout-results.json) records Workers document width 521px at 390px viewport and 1001px at 768px; Progress width 1171px at 768px. Include these concrete overflow cases in REC-11. These results do not validate candidate missing WPS, end-of-service, Arabic output, project costing or a native payroll posting bridge. Their code/live discovery gates remain. **Roadmap selection and implementation still require user/owner approval.**

## Scoring and delivery gates

All scores are judgment on a **1–5 scale**, not measurements: business value B (cost/risk reduction), customer impact C (frequency/severity/users helped), competitive advantage A (distinctiveness for this customer), effort E (1 small, 5 large), and delivery risk R (1 low uncertainty, 5 high). Higher B/C/A is better; lower E/R is better.

**Priority = 20 × [0.30B + 0.30C + 0.20A + 0.10(6−E) + 0.10(6−R)].** Range 20–100. It is a transparent discussion aid. Privacy/authorization, observational reads, tax-input correctness and recoverable financial writes are release gates even when a differentiator scores equally or higher. Do not sort the roadmap by score alone. Scores do not estimate revenue or establish ROI.

Effort means **total engineering person-days**, including focused tests/review and documentation, for one experienced full-stack engineer with timely product/accountant answers, existing CI and test infrastructure, and one-company deployment. QA/security/accountant/owner review elapsed time, procurement, independent penetration testing and external bank/provider delays are excluded. **Every numerical effort range below has Low confidence and is an audit hypothesis, not a commitment or a bottom-up estimate.** Preserve ranges for comparison with the original assessment, but re-estimate the selected bounded slice after its discovery gate. Broad card totals include optional designs that are not approved backlog. Do not sum them into dates. Scores also have Low confidence: observed demand, task time, dispute frequency and willingness to pay were not measured; in particular REC-06's 5/5/5 value/impact/advantage scores do not establish superior ROI.

| ID | Category | Recommendation | B | C | A | E | R | Priority | Engineering estimate |
|---|---|---|---:|---:|---:|---:|---:|---:|---|
| REC-01 | Must Have | Scope worker and medical-data permissions | 5 | 5 | 2 | 3 | 4 | 78 | 8–15 days |
| REC-02 | Must Have | Observational reads using existing ledger controls | 5 | 5 | 3 | 4 | 4 | 80 | 12–22 days, Low confidence; re-scope after call-graph review |
| REC-03 | Quick Wins | Explicit VAT readiness on entries and bills | 5 | 5 | 2 | 2 | 2 | 84 | 3–6 days |
| REC-04 | Must Have | Recover incomplete financial and attendance work | 4 | 5 | 3 | 2 | 2 | 82 | 6–12 days |
| REC-05 | Must Have | Accountant cutover proof pack | 5 | 5 | 4 | 3 | 3 | 88 | 8–15 days |
| REC-06 | Differentiators | Explainable payroll-to-books bridge | 5 | 5 | 5 | 4 | 4 | 88 | 15–28 days after discovery |
| REC-07 | Deferred discovery | Project cost and revenue allocation, only if needed | 4 | 4 | 5 | 5 | 4 | 74 | 20–35 days historical hypothesis; labor excluded and separately sized |
| REC-08 | Future Opportunities | UAE localized-output discovery and adapters | 3 | 3 | 3 | 2 | 3 | 62 | 3–6 days discovery; build separately sized |
| REC-09 | Deferred expansion | Extend existing decision surfaces after observation | 4 | 5 | 3 | 3 | 2 | 80 | 7–12 days historical hypothesis; replacement queue not justified |
| REC-10 | Must Have | Operational evidence and recovery readiness | 5 | 5 | 2 | 4 | 3 | 78 | 10–20 days plus external controls |
| REC-11 | Quick Wins | Stable source links and accessible detail navigation | 3 | 4 | 2 | 2 | 2 | 66 | 4–8 days |
| REC-12 | Strategic Improvements | Traceable staff time and expense corrections | 4 | 4 | 4 | 4 | 4 | 72 | 12–22 days |

### REC-01 — Scope worker and medical-data permissions

| Required field | Proposed scope |
|---|---|
| Description / problem | Define an approved role-and-assignment permission matrix; enforce separate operational worker DTOs and medical-attachment access. SEC-01/02 show broad Supervisor attachment/profile reads (`LeaveController.cs:54-63`, `LeaveService.cs:20-37`, `WorkerService.cs:77-93,727-737`). The business rule for this breadth is not yet confirmed. |
| Users / value | Workers, Supervisors, HR and management. Reduce unnecessary exposure while preserving crew attendance and contact workflows. |
| Competitor source | No inspected competitor source establishes its internal medical-document ACL. This is a local control need, not a competitor parity claim. [Zoho geographic applicability documentation](https://help.zoho.com/portal/en/kb/people/administrator-guide/common-settings/articles/geo-restrictions) (D, Z1) is only a workflow-scoping analogy. |
| Functional requirements | First approve the action/field/document matrix and minimize list/detail/nested/export responses; medical downloads need explicit approved permissions. Add site/crew assignment scope only if the approved operational policy requires it, rather than creating an assignment model as a prerequisite. Consistent forbidden UI and safe deny logging apply. |
| Feasibility / data | High for DTO minimization; medium for assignment scope. Reuse User/Worker/LeaveRequest/LeaveAttachment; add normalized UserWorkerScope or UserProjectAssignment only after policy discovery. Existing Worker site text is not a trustworthy assignment key. |
| Architecture / dependencies | Authorization in services and query projection, not nav hiding. Review all 233 action declarations plus nested DTO/export paths; retain EmployeeScope and Viewer constraints. Depends on owner-approved access policy before changing legitimate access. |
| Security | Explicit deny for unrelated person/document; export parity; no sensitive values in deny logs; backfill assignments with review rather than granting all by default. |
| Effort | 8–15 days; initial DTO/medical-route fix 3–5, normalized assignment model remainder if required. |
| Acceptance | Disposable users A/B prove cross-scope list/detail/attachment/export denial; HR case rights and M access preserved; Supervisor still completes authorized day sheet; Viewer remains observational. |
| KPIs | Unauthorized-scope scenario pass rate 100%; exposed-field count versus approved matrix 0 deviations; support incidents from denied legitimate crew access tracked after rollout. |

### REC-02 — Observational reads using existing ledger controls

| Required field | Proposed scope |
|---|---|
| Description / problem | Separate ledger synchronization from GET while preserving working financial posting. SEC-05 shows accounts GET → ChartAsync → SyncAsync; source failure-handling permits a failed post-write sync to be logged and retried on read, but the selected financial chain did not demonstrate a posting failure. EX-SEC-01 proves first Viewer GET seeds accounts, while EX-SEC-02 proves the measured converged visit unchanged. These do not establish arbitrary Viewer journal control or journal changes on every read. |
| Users / value | Finance, Partner/Viewer, accountant, operator. Predictable read rights, recoverable postings and reconciled reporting. |
| Competitor source | [Odoo project profitability](https://www.odoo.com/documentation/19.0/applications/services/project/project_management/project_profitability.html) (D, O2) documents linked records, not GET side effects or this implementation's correctness. Integrity requirement is local. |
| Functional requirements | First separate initialization/synchronization from report reads while preserving proven financial totals, revisions, reversals, locks and existing sync/rebuild commands. Define freshness and authorized actor behavior. Failure recovery changes follow a demonstrated source-to-post completion gap, not an assumption that existing posting fails. |
| Feasibility / data | Medium until complete read/sync call graph is mapped. Journal already has Revision (`Ledger.cs:70`) and unique SourceType+SourceId+Revision+Part (`FinanceConfigurations.cs:191`); balanced posting, reversal links, semaphore and SQL transaction exist (`FinanceLedgerService.cs:172-206`). No duplicate revision/uniqueness schema is needed. |
| Architecture / dependencies | Keep modular monolith and reuse POST sync/rebuild (`LedgerController.cs:155-161`). Evaluate same-DB source/post transaction before any outbox. LedgerWorkItem/status UI is optional only if measured asynchronous/crash recovery requirements justify it. Cutover evidence collection can proceed in parallel; release acceptance needs the chosen read/initialization behavior proved. |
| Security | Explicit command policy and actor; GET snapshot-diff assertions for every role; safe rebuild authorization; retries must preserve locked-period rules and audit history. |
| Effort | Original 12–22 days has Low confidence. Map initialization, report/export and mutation sync calls first; separately size observational reads and any demonstrated recovery remediation. Do not budget a new queue by default. |
| Acceptance | Characterized report GET/HEAD paths leave relevant business state unchanged in empty and converged databases. Existing invoice/bill/custody/VAT reconciliation remains correct. Replay EX-SEC-01/02 plus source mutation/retry and locked-period cases. Additional pending-work/close behavior is required only if eventual processing is chosen. |
| KPIs | Business-record GET mutation count 0; orphan/duplicate current postings 0; existing reconciliation differences 0. Add pending-work age and source-to-post latency targets only if eventual processing is selected. |

### REC-03 — Explicit VAT readiness on entries and bills

| Required field | Proposed scope |
|---|---|
| Description / problem | Stop configuration failure being interpreted as no tax, and remove unverified bill defaults. UX-01/02: `BillDialog.tsx:29`; `EntryDialog.tsx:100,174,183,324`; backend 0 means no VAT (`FinanceEntryService.cs:316`). This is input reliability, not a tax-policy determination. |
| Users / value | Expense submitters, finance, accountant. Prevent silent misclassification and preserve entered receipts while configuration reloads. |
| Competitor source | [QuickBooks UAE VAT tracking](https://quickbooks.intuit.com/ae/vat-tracking/) (M, Q1) describes invoice/expense VAT tracking; does not verify tax advice or every default. |
| Functional requirements | Separate loading/error/ready-empty tax states; Save disabled until configured; explicit VAT/no-VAT choice; accountant-approved category/supplier defaults; visible net/VAT/recovery preview; category changes must not retain an incompatible tax assumption. |
| Feasibility / data | High. Existing FinTaxType, FinCategory.NoVat/DefaultTaxTypeId and bill/entry tax fields suffice for first slice. No new tax engine or historical reclassification needed. |
| Architecture / dependencies | Shared ready-state tax-options hook and consistent EntryDialog/BillDialog validation; server distinguishes omitted decision from explicit no-VAT if required. Depends on accountant examples and bill tax rules. |
| Security | Server validation remains authoritative; block inactive/unauthorized configuration; protect historical entries from automatic reclassification. |
| Effort | 3–6 days including API-failure and bill/category regression cases. |
| Acceptance | Failed/slow tax fetch never silently saves a no-VAT entry; retry retains files/input; standard/no-VAT/exempt scenarios use explicit expected values; totals agree with server and PDF/export. |
| KPIs | Silent tax-load fallbacks 0; blocked configuration errors and recovery rate; accountant reclassification rate; form completion time compared with baseline. |

### REC-04 — Recover incomplete financial and attendance work

| Required field | Proposed scope |
|---|---|
| Description / problem | Guard and recover unsaved deductions, invoice drafts, attendance and progress edits. UX-03/04/08: deductions lack internal router guard, invoice Cancel clears local state, attendance/progress guarded but memory-only. |
| Users / value | Payroll clerk, Supervisor, accountant. Reduce re-entry and accidental incomplete submissions on interrupted phone sessions. |
| Competitor source | [ZenHR user reviews](https://www.capterra.com/p/157129/zenHR/reviews/) (R, R2) describe capture/correction friction; they do not establish competitor draft recovery behavior. Recommendation derives from local code. |
| Functional requirements | First guard dirty deductions/invoice internal/back/unload paths with explicit Keep editing/Discard and existing Save draft where applicable; failed save retains input. Save and leave across other domains, durable recovery storage and partial-attendance confirmation are separate product decisions. If recovery is selected, require user/date/revision ownership, expiry, visible saved state and stale/locked-state checks. |
| Feasibility / data | High for guards; medium for durable recovery. Reuse invoice Draft status for deliberate save; add DraftWork or domain draft records only for otherwise unsaved work, with source revision and expiry. No generic caching of medical photos/selfies. |
| Architecture / dependencies | Shared form-exit primitive; domain-owned serialization/validation; authenticated draft endpoints if approved. Confirm offline requirement before adding offline write queue. |
| Security | User-bound drafts, short retention, clear on shared-device logout; sensitive fields kept server-side; reauthorize on restore; expired draft cannot overwrite locked/finalized server records. |
| Effort | Low confidence: first guard slice provisionally 2–4 days. The original 6–12 total does not establish four-domain durable recovery cost; size server draft persistence, retention, stale-write and shared-device behavior separately after confirming need. |
| Acceptance | Dirty deductions/invoice Cancel/nav/back asks deliberately; failed save retains input; restart restores only correct user's draft; newer server revision requires review; finalization blocks old restore. |
| KPIs | Unrecoverable draft-loss reports; successful recovery rate; median re-entry minutes; stale-write conflict resolutions; unauthorized draft retrieval 0. |

### REC-05 — Accountant cutover proof pack

| Required field | Proposed scope |
|---|---|
| Description / problem | Turn the existing Daftra cutover runbook into repeatable reconciliation evidence and signed decisions. `docs/finance-cutover-runbook.md` explicitly says its steps are not completed; existing Books checks are useful but do not prove migrated opening balances, attachments or a parallel period. |
| Users / value | Owner, accountant, finance operator. A defensible go/no-go decision and auditable differences before legacy shutdown. |
| Competitor source | [Daftra plan matrix](https://www.daftra.com/en/plans) (M, F1) is the incumbent scope comparator; [Odoo linked project records](https://www.odoo.com/documentation/19.0/applications/services/project/project_management/project_profitability.html) (D, O2) informs traceability. Neither certifies this migration. |
| Functional requirements | Versioned mapping/cutoff decision; dry-run manifest/hash/count; opening trial balance by account; bank statement/book/uncleared-cheque bridge; partner/petty-cash/VAT/AR/AP reconciliation; attachment inventory; exception owner/resolution; accountant sign-off and rollback/read-only legacy plan. |
| Feasibility / data | High for evidence scripts/read-only exports; medium for persisted sign-off UI. Reuse FinAccount opening fields, FinPartner, Journal, FinCheque, invoices/bills/attachments; optional CutoverRun/CheckResult/SignOff records, not duplicate finance balances. |
| Architecture / dependencies | Start with reproducible exported evidence and immutable run ID; add UI only if repeated use justifies it. Depends on approved source extracts and REC-02 reliable observational reports. Historical planned dates must be reconfirmed with owner. |
| Security | Mask bank/person details in shared pack; file ACL and retention; sign-off identity and hash; separate dry-run and production evidence; never upload real extracts to public tools. |
| Effort | Original 8–15 days has Low confidence until representative source extracts and receipt inventory are inspected. Start with runbook-driven evidence/export scripts; persistent sign-off UI and automated legacy import are separately justified and sized. Accountant/source-export availability is an external dependency. |
| Acceptance | Accountant reconciles one restored-copy dry run and one agreed parallel/sample period; all unexplained deltas 0 or explicitly accepted; totals reproducible by run ID; restore/rollback exercised before go-live decision. |
| KPIs | Unexplained reconciliation amount/count; mapped source rows and attachment completeness; time to reproduce pack; unresolved critical exceptions; signed-check coverage 100% of agreed checks. |

### REC-06 — Explainable payroll-to-books bridge

| Required field | Proposed scope |
|---|---|
| Description / problem | Let accountant/worker trace approved hours, leave, absence/OT/deductions to immutable pay and its finance treatment. PayrollPeriod/PayrollDetail snapshot exists (`Data/Entities/PayrollPeriod.cs:3-47`); current JournalSources has entry/invoice/bill/year-close but no named payroll source (`Data/Entities/Ledger.cs:18-41`). An explicit native bridge is a candidate gap, requiring code/live and existing manual-process validation. |
| Users / value | Payroll clerk, HR, accountant, management; authorized worker explanation. Reduce salary disputes and duplicate payroll expense recognition. |
| Competitor source | [ZenHR payroll](https://www.zenhr.com/en/modules/payroll) (M, N3) advertises journal exports; [Odoo UAE payroll](https://www.odoo.com/documentation/19.0/applications/hr/payroll/payroll_localizations/united_arab_emirates.html) (D, O1) documents configured payroll. This proposal's advantage is a demonstrated local trace, not assumed competitor inferiority. |
| Functional requirements | Explainable line breakdown from approved source snapshot; preview debit/credit and payable allocation; approved-run posting exactly once; payslip/deduction trace; reopen/reversal/new version; explicit separate office-staff policy; payment settlement without recognizing wages twice. |
| Feasibility / data | Medium. Reuse PayrollPeriod/Detail/DeductionLine, Attendance, Worker rates and Journal. Add immutable source trace/version and PayrollPostingLink keyed by pay-run version; current reopen removes PayrollPeriod (`PayrollService.cs:83-99`), so preserve a stable immutable version before linking financial history. Decide office-staff snapshot model before bridging its live-calculated summary. |
| Architecture / dependencies | Existing payroll service remains calculation authority. Mapping adapter posts approved snapshot through REC-02 command boundary; accountant approves accounts/accrual/payment semantics. Depends on REC-01/02/05 and pay-policy samples; no invented statutory formula. |
| Security | Pay explanation filtered by own/authorized rights; bank totals restricted; immutable approved versions; maker/approver separation if required; logged correction reason. |
| Effort | Original 15–28 days after 3–5 day discovery has Low confidence. Bound the pilot to worker payroll after immutable-version and accounting decisions; office payroll finalization, employee payslip delivery and broad historical provenance are separate slices. Existing EX-PAY-01–08 proves selected payroll calculations/freeze/reopen behavior, not a native finance bridge. |
| Acceptance | Golden scenarios reconcile hours/rates/leave/deductions to payslip, payable and ledger; retry yields no duplicate; reopening reverses with history; later rate edits leave finalized version unchanged; paid wages not booked twice. |
| KPIs | Explained finalized pay lines 100%; payroll-to-ledger unexplained delta 0; pay-dispute resolution time; duplicate posting count 0; month-end reconciliation time baseline versus pilot. |

### REC-07 — Shared project cost and revenue allocation

| Required field | Proposed scope |
|---|---|
| Description / problem | Connect site progress and financial records through one project key, then show labor/material/subcontract cost and billed/received revenue separately. SiteProject exists while Invoice.Project is text (`Phase2Entities.cs:88`); no complete shared allocation model is established by current inventory. Confirm hidden/manual allocation workflows live before marking Missing. |
| Users / value | Owner, project manager, estimator, accountant. Know which job consumes labor/cash and investigate margin changes before completion. |
| Competitor source | [Odoo project profitability](https://www.odoo.com/documentation/19.0/applications/services/project/project_management/project_profitability.html) (D, O2) documents project/analytic linkage and stage distinctions; closest verified design benchmark. |
| Functional requirements | Deferred until owner confirms job-cost decisions and available inputs. A possible first slice is reviewed project tags/splits on expense, bill and invoice lines, an explicit unallocated bucket and cash/accrual distinction. Labor allocation requires a separate approved historical time/allocation capture process; no full quantity valuation claim. |
| Feasibility / data | Medium for expense/invoice link; medium-low for accurate labor allocation. Reuse SiteProject, FinEntryLine, FinBillLine, InvoiceLine, Attendance and finalized PayrollDetail. Add allocation rows keyed to immutable source line/version; retain original labels. Worker currently has no proven approved project-timesheet allocation. |
| Architecture / dependencies | No allocation platform build is presently selected. If a bounded expense/invoice pilot is justified, use existing SiteProject where suitable and preserve source totals; ledger remains accounting authority. Such a pilot does not depend on a payroll bridge. Labor is a later separately designed slice requiring validated pay/time allocation and privacy scope. |
| Security | Scoped project access cannot leak salaries/vendor records through totals or drilldowns; restricted cost summaries, audited reallocation; prohibit silently changing finalized project cost history. |
| Effort | Original 20–35 days is a Low-confidence historical hypothesis for expense/bill/invoice allocation only; labor, quantity survey, retention claims, procurement and construction ERP excluded. No build estimate is committed before representative source data and customer need. |
| Acceptance | If selected, two-project financial splits reconcile to original invoice/bill/expense amounts with explicit net/VAT/nonrecoverable-tax basis and unallocated amounts. Pay reconciliation is excluded until a separate labor slice exists. Corrections preserve allocation history; floor progress is not an earned-revenue or labor-time substitute. |
| KPIs | Percentage attributable cost/revenue; unallocated balance age; project-to-company reconciliation delta 0; time to explain margin movement; accountant-approved pilot adoption. |

### REC-08 — UAE localized-output discovery and adapters

| Required field | Proposed scope |
|---|---|
| Description / problem | Discover actual bank salary-file, end-of-service, Arabic document and e-invoicing needs before promising localized capability. Current research found WpsRegistered metadata but no verified SIF/end-of-service flow; English PDF restrictions appear in inventory. These are candidate gaps, not compliance conclusions. |
| Users / value | Payroll/accountant, Arabic-speaking employee/client and owner. Avoid unsupported output promises and size only relevant bank/regulatory adapters. |
| Competitor source | [Zoho Payroll UAE](https://www.zoho.com/en-ae/payroll/pricing/) (M, Z2), [Odoo UAE payroll](https://www.odoo.com/documentation/19.0/applications/hr/payroll/payroll_localizations/united_arab_emirates.html) (D, O1), [ZenHR UAE](https://www.zenhr.com/en/hr-software-uae) (M, N1). [QuickBooks UAE e-invoicing](https://quickbooks.intuit.com/ae/e-invoicing/) (M, Q3) is explicitly future positioning, not delivered proof. |
| Functional requirements | Owner applicability interview; targeted code/live gap check; official regulator and target-bank/provider requirements verified at implementation date; sample validation and rejection/retry process; separate acceptance for SIF, benefit calculation, Arabic shaping/RTL and e-invoice adapter. |
| Feasibility / data | Discovery high; build unknown until requirements. Existing Worker bank/WPS metadata and payroll snapshot may seed salary export; new employer/bank profile, versioned export runs and benefit-policy inputs likely. Arabic rendering needs a capable font/layout stack, not character substitution. |
| Architecture / dependencies | Output adapters around finalized, approved snapshots; provider boundary for e-invoice if required. Reuse domain engine, do not add new pay formula from vendor marketing. Depends on REC-06 data/approval and external specialist evidence. |
| Security | Encrypt/restrict bank-file downloads, audit exports and retention; no real salary files in repository; qualified review of benefit rules; immutable export versions and recipient controls. |
| Effort | 3–6 days discovery only. After evidence: indicative one-bank export 10–20 days; Arabic document family 8–18; benefit/e-invoice integration separately estimated. These optional figures are not part of the committed first slice. |
| Acceptance | Written applicability decision and proven current gap; approved authoritative field/formula mapping; fictional sample accepted by target validator; failure scenario documented; no compliance label until independent applicable evidence. |
| KPIs | Applicable outputs with validated specification; rejected sample reasons resolved; manual re-entry minutes; unsupported marketing claims 0. No adoption target before discovery. |

### REC-09 — Role-based work inbox and next action

| Required field | Proposed scope |
|---|---|
| Description / problem | Existing Dashboard Waiting already combines attendance, site leave and office leave with counts, overdue age, sorting and links (`DashboardPage.tsx:39-42,68-81`; `widgets.tsx:533-594`); Finance AttentionCard includes expense approvals (`AttentionCard.tsx:43`). Extend these only where observed missing context causes delay. UX-05/06 route/tab priorities remain hypotheses requiring task observation. |
| Users / value | Supervisors, M, HR, linked staff and Partner. Faster decisions and clear next actor across attendance, leave, certificates and submitted expenses. |
| Competitor source | [Bayzat attendance](https://www.bayzat.com/attendance) (M, B1) advertises attendance/payroll flow; [greytHR Middle East](https://www.greythr.com/middle-east/) (M, G1) describes joined HR workflows. Local queue design is inference. |
| Functional requirements | First validate existing decision lists and add precise source/date/status links where needed. Certificate/expense coverage and Supervisor default route are candidate extensions. Separate actionable decisions from requester waiting states; keep Viewer observational. A replacement inbox or configurable navigation is deferred until measured use warrants it. |
| Feasibility / data | High. Read projections over current attendance/leave/certificate/expense statuses; no new workflow engine required. Optional user navigation preference record; queue status derives from source. |
| Architecture / dependencies | Reuse existing Dashboard Waiting, Finance AttentionCard and domain queries; no new task-summary backend, persisted task records or workflow engine by default. Extend authorized projection only for a demonstrated missing item. REC-11 links and approved access policy apply. |
| Security | Counts as well as records must be scoped; no sensitive medical or payroll details in push; reauthorize action at decision time; stale queue item gracefully handled. |
| Effort | Original 7–12 days has Low confidence and assumed more new infrastructure than necessary. Re-estimate only the observed link/filter/coverage slice; no replacement queue is committed. |
| Acceptance | Each approved role's inbox matches its accessible source items; action updates both queue and page; stale item safe; Supervisor login/deep-link behavior tested; Viewer performs no command. |
| KPIs | Median approval waiting time; time/taps to daily first action; missed/overdue items; queue-to-source count discrepancy 0; task completion rate by role. |

### REC-10 — Operational evidence and recovery readiness

| Required field | Proposed scope |
|---|---|
| Description / problem | Prove restore, safe deployment, sessions, ingress and background-job operation before production reliance. Inventory/SEC-03/04/06/07/08 describe unverified controls or source gaps; health presence is not restore or security evidence. |
| Users / value | Owner, administrator/operator and all users. Recoverable service and bounded credential/network incidents. |
| Competitor source | No inspected competitor source establishes this deployment's controls. Vendor security/availability claims are deliberately not used as proof or a compliance baseline. |
| Functional requirements | Agreed RPO/RTO; encrypted database + receipt-store backup/restore drill; migration rehearsal/rollback; TLS/headers and trusted-proxy validation; revocable session/shared-device policy; per-account password-change throttle; bounded push egress/subscriptions; retention execution and alert evidence; posting failure/backup monitoring. |
| Feasibility / data | Medium, deployment-dependent. Reuse logs/correlation IDs/retention service; add revocable session records if chosen and durable job/run outcomes. No second observability platform required without need. |
| Architecture / dependencies | Hosting runbook plus minimal readiness status, external uptime/backup monitors; least-privilege SQL/file identities; canary/reversible release; coordinate REC-02 worker monitoring. Owner assigns operational ownership and target environment access. |
| Security | Secrets managed outside docs; validate actual ingress, outbound DNS/public-address behavior and restore ACLs; threat-model cookie/CSRF if session design changes; retention includes derived location decision. |
| Effort | Original 10–20 days has Low confidence. Separate deployment/restore evidence gathering from confirmed remediation; session redesign, push egress, monitoring and infrastructure work each need a bounded decision. Independent security/provider work is additional. |
| Acceptance | Timed restore rebuilds database plus receipt links to agreed RPO/RTO; security headers/client IP verified through real ingress; logout revokes per chosen policy; throttles/egress/retention safely tested; actionable alert reaches named operator. |
| KPIs | Last successful restore age; measured RPO/RTO; failed job age; backup completeness; session revocation latency; unresolved high-severity release-control exceptions. |

### REC-11 — Stable source links and accessible detail navigation

| Required field | Proposed scope |
|---|---|
| Description / problem | Add reliable URLs and accessible navigation for existing records. UX-07/10/14/15/17: Books state resets, setup link opens wrong subview, payment-origin badges are spans, tabs lack full keyboard/panel relationships and profile title stays directory. |
| Users / value | Accountant, keyboard/screen-reader users and support staff. Faster source investigation without expanding module scope. |
| Competitor source | [Odoo project profitability](https://www.odoo.com/documentation/19.0/applications/services/project/project_management/project_profitability.html) (D, O2) supports linked-source investigation; no comparative accessibility conformance was verified. |
| Functional requirements | Validated URL tab/account/period and invoice/bill detail IDs; Open source actions; Back retains filters; appropriate page titles; complete tab semantics or ordinary navigation; setup tax-period link; focus restoration and error focus; bound Workers phone/tablet filters/tables and Progress tablet actions to eliminate the measured page-level overflow. |
| Feasibility / data | High. Existing source IDs/React Router suffice; no schema change expected. URL parameters contain IDs, not sensitive names or bank data. |
| Architecture / dependencies | Shared URL-state helpers and document-source link component; authorization on retrieval; finite supported tab values; coordinate REC-04 dirty guards. |
| Security | Deep links never bypass policy or permit open redirects; nonauthorized/not-found responses do not reveal sensitive record details; avoid sensitive browser title/query values. |
| Effort | Original 4–8 days has Low confidence until the exact source links, layouts and keyboard paths are selected. Separate measured overflow and mislabeled-link repairs from broader URL-state/accessibility work. |
| Acceptance | Copy/reload every new detail link returns same authorized record/view; back restores context; full keyboard path and one real screen-reader run recorded; no horizontal page overflow at agreed zoom/width. |
| KPIs | Median source-document lookup time; broken link rate; critical keyboard defects 0; source investigation clicks and support reproduction time. |

### REC-12 — Traceable staff time and expense corrections

| Required field | Proposed scope |
|---|---|
| Description / problem | Give staff an auditable route to resolve missing punches or rejected expenses without silently rewriting originals. Existing HR manual punch/void and manager expense decisions exist; own correction/resubmit is not exposed in the current route/API inventory. Validate actual operational workaround before committing a new request layer. |
| Users / value | Employees, HR, expense approver, payroll/finance. Fewer informal messages, clear ownership and defensible month-end input. |
| Competitor source | [ZenHR reviews](https://www.capterra.com/p/157129/zenHR/reviews/) (R, R2) describes missing-punch recovery; [Bayzat attendance](https://www.bayzat.com/attendance) (M, B1) markets connected attendance/payroll. No quantitative competitor comparison implied. |
| Functional requirements | Own correction request with date/reason/proposed time or replacement receipt; HR/M review by permission; approve creates explicit manual-punch or replacement entry; link original/replacement; decision note and employee status; locked/finalized period escalation, duplicate prevention and notification. |
| Feasibility / data | Medium. Reuse StaffPunch void/manual provenance, FinEntry replacement/void and approvals; add CorrectionRequest plus typed time/expense payload and decision/version fields. Avoid generic unvalidated JSON commands. |
| Architecture / dependencies | Request orchestrator calls existing domain validators and mutation services; approved request cannot alter selfie evidence; REC-09 displays queue. Depends on REC-01/02/04 and approved HR/finance decision matrix. |
| Security | Employee own-case scope; reviewer least privilege; no requester self-approval; immutable original evidence; attachment retention/access; pay-period locks checked atomically at decision. |
| Effort | Original 12–22 days has Low confidence for two unvalidated workflows. EX-OFF-02/03 demonstrates reasoned HR manual correction already works; make that escalation discoverable, measure off-system correction demand, then size time requests before expense resubmission. |
| Acceptance | Own/unrelated request tests; approval produces one authorized correction with reason/source link; retries and concurrent decisions do not duplicate; closed payroll cannot change silently; employee can see outcome without others' records. |
| KPIs | Correction turnaround; off-system correction requests; unresolved cases at payroll cutoff; duplicate/unauthorized corrections 0; percentage with full original-to-replacement trace. |

## Decision and sequence

Select bounded trust work in REC-01/02/03, the immediate guards of REC-04, and evidence work in REC-05/10; REC-11 accompanies confirmed links/layout fixes. Existing payroll and financial controls deserve preservation, not replacement. REC-08 applicability and REC-12 correction-demand discovery may precede optional payroll integration. REC-06 is a worker-payroll discovery/pilot candidate after approved accounting/version decisions. Defer REC-07 allocation infrastructure and REC-09 replacement-queue work; existing decision surfaces may receive small evidence-backed extensions. The roadmap owns the final funded top-ten subset; the original scores do not establish its order.

An owner/accountant should select the pilot outcomes and approve the permission/pay/accounting rules. That decision is about a concrete scoped backlog, not approval of a generic feature list. Existing cutover plans, comments and public vendor pages cannot substitute for that acceptance.
