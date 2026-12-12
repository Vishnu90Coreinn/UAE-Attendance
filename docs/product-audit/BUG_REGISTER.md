# Bug and issue register

2026-11-26. Consolidated cross-map of SECURITY_REVIEW.md SEC-01–08 and UI_UX_AUDIT.md UX-01–17. No application changes are included. Stable BUG IDs below are tracking IDs; an item may be a policy decision, conditional security risk or product opportunity rather than an established defect. Do not count all entries as confirmed product bugs.

**Evidence rules:** SOURCE-CONFIRMED means the described code path/omission is visible in current source. Unless a section explicitly cites live evidence, reproduction steps are proposed validation steps, not executed results. Source-only items remain runtime unexecuted. Selected synthetic live checks are explicitly identified below; source inference is not promoted beyond the assertions executed. “Expected” states the acceptance condition to approve, not an invented existing requirement. “Suspected root cause” remains inference even where the immediate mechanism is visible. Test only in disposable synthetic fixtures with authorization; security/network/credential cases are not instructions to attack production. High/Medium/Low are audit prioritization, not demonstrated loss or exploit severity.

| Tracking ID | Original ID | Area | Severity | Classification | Status |
|---|---|---|---|---|---|
| BUG-001 | SEC-01 | Worker leave / medical attachment | High | Policy/security review | SOURCE-CONFIRMED + LIVE synthetic Supervisor/Viewer attachment HTTP200; policy acceptance open |
| BUG-002 | SEC-02 | Directory / worker and office employee profile | High | Policy/security review | SOURCE-CONFIRMED + selected LIVE observation |
| BUG-003 | SEC-03 | Push subscription / server outbound request | Medium | Conditional security risk | SOURCE-CONFIRMED; runtime unexecuted |
| BUG-004 | SEC-04 | Authentication / logout and persistent session | Medium | Session policy/security review | SOURCE-CONFIRMED; runtime unexecuted |
| BUG-005 | SEC-05 | Books / GET ledger accounts and reports | High | Integrity/audit defect | SOURCE-CONFIRMED + LIVE cold account seed; converged read unchanged |
| BUG-006 | SEC-06 | Hosting / forwarded headers and login limiter | Medium | Deployment-conditional security risk | SOURCE-CONFIRMED; runtime unexecuted |
| BUG-007 | SEC-07 | Authentication / change password | Medium | Security hardening defect | SOURCE-CONFIRMED; runtime unexecuted |
| BUG-008 | SEC-08 | Office attendance / retention | Low | Privacy policy review | SOURCE-CONFIRMED; runtime unexecuted |
| BUG-009 | UX-01 | Finance / supplier bill VAT | Policy decision | Observed default, not failed test | SOURCE-CONFIRMED + selected LIVE observation |
| BUG-010 | UX-02 | Finance / expense-income tax options | High | Functional defect | SOURCE-CONFIRMED + selected LIVE observation |
| BUG-011 | UX-03 | Payroll / deductions draft | High | Data-loss defect | SOURCE-CONFIRMED + LIVE Home navigation discards unsaved draft |
| BUG-012 | UX-04 | Invoices / draft editor | High | Data-loss defect | SOURCE-CONFIRMED + LIVE Cancel reproduction |
| BUG-013 | UX-05 | Supervisor / home route | Medium | Product opportunity, not established defect | SOURCE-CONFIRMED; runtime unexecuted |
| BUG-014 | UX-06 | Phone / bottom navigation | Medium | Product opportunity, not established defect | SOURCE-CONFIRMED; runtime unexecuted |
| BUG-015 | UX-07 | Books / setup links and invoice details | Medium | Navigation limitation; setup-target defect | SOURCE-CONFIRMED; runtime unexecuted |
| BUG-016 | UX-08 | Attendance/site progress / draft recovery | Medium | Resilience opportunity, not established defect | SOURCE-CONFIRMED; runtime unexecuted |
| BUG-017 | UX-09 | Attendance / partial-day save | Medium | Policy/workflow opportunity, not established defect | SOURCE-CONFIRMED; runtime unexecuted |
| BUG-018 | UX-10 | Books / accessible tabs | Medium | Accessibility implementation defect | SOURCE-CONFIRMED; runtime unexecuted |
| BUG-019 | UX-11 | Finance / historical month-lock summary | Medium | Potentially misleading summary | SOURCE-CONFIRMED; runtime unexecuted |
| BUG-020 | UX-12 | Employee / direct operational routes | Medium | Access-state UX defect; backend boundary holds | SOURCE-CONFIRMED; runtime unexecuted |
| BUG-021 | UX-13 | Employee / camera failure recovery | Medium | Product opportunity, not established defect | SOURCE-CONFIRMED; runtime unexecuted |
| BUG-022 | UX-14 | Directory / worker profile title | Low | Labeling defect | SOURCE-CONFIRMED; runtime unexecuted |
| BUG-023 | UX-15 | Finance setup / VAT index | Low | Navigation omission | SOURCE-CONFIRMED; runtime unexecuted |
| BUG-024 | UX-16 | API errors / non-JSON failure | Low | Error recovery defect | SOURCE-CONFIRMED; runtime unexecuted |
| BUG-025 | UX-17 | Finance entries / linked payment source | Medium | Workflow/navigation limitation | SOURCE-CONFIRMED; runtime unexecuted |
| BUG-026 | QA-INFRA-01 | Frontend automated test execution | Medium | Initial execution failure; bounded rerun passed | INITIAL FAILED; BOUNDED PASSED 97 files / 883 tests |
| BUG-027 | QA-INFRA-02 | API integration disposable database setup | Medium | Test-infrastructure failure; business tests blocked | INITIAL FULL STOPPED; FINAL SERIAL PASSED 1355 tests |
| BUG-028 | LIVE-OVERFLOW-WORKERS | Workers at phone/tablet widths | Medium | Confirmed page-level geometry; task obstruction unverified | LIVE geometry confirmed |
| BUG-029 | LIVE-OVERFLOW-PROGRESS | Site Progress at tablet width | Medium | Confirmed page-level geometry; task obstruction unverified | LIVE geometry confirmed |
| BUG-030 | UX-18 / EX-LEV-05 | Worker leave picker | Medium | Invalid selectable category; backend guard passes | LIVE confirmed |
| BUG-031 | UX-19 / EX-LET-QUEUE | Manager certificate request queue | Low | Workflow discoverability; record accessible | LIVE observation |

## BUG-001 — SEC-01: Worker leave / medical attachment

- **Module/page:** Worker leave / medical attachment.
- **Severity / classification:** High; Policy/security review.
- **User impact:** AnyUser policy and ID-only query permit Supervisor attachment reads without ownership/site scope. Employee role is blocked on this legacy route.
- **Status:** LIVE EX-PRIV-01 confirms Supervisor and Viewer both download the fictional worker sick-note attachment (HTTP200, image/jpeg). Source lacks requester/site assignment scope. Policy acceptance remains unestablished; this is not evidence of real-data compromise.
- **Preconditions:** Supervisor account; another worker has a synthetic note.
- **Steps to reproduce / validate:** Sign in as Supervisor; obtain an unrelated leave ID; request GET /api/leave/{id}/attachment.
- **Expected:** Medical-note access should follow an explicitly approved confidential-document policy.
- **Actual source behavior:** AnyUser policy and ID-only query permit Supervisor attachment reads without ownership/site scope. Employee role is blocked on this legacy route.
- **Live evidence:** evidence/execution-live-results.json observations EX-PRIV-01; isolated API5211/web5274 synthetic database.
- **Supporting evidence:** apps/api/Controllers/LeaveController.cs:54-63; apps/api/Services/LeaveService.cs:36-37; see SECURITY_REVIEW.md and evidence/source-security.md.
- **Suspected root cause (inference):** Authorization separates read/write but not medical sensitivity.
- **Recommended fix / disposition:** Introduce explicit medical-document permission and assignment checks; confirm approved policy before declaring current access forbidden.

## BUG-002 — SEC-02: Directory / worker and office employee profile

- **Module/page:** Directory / worker and office employee profile.
- **Severity / classification:** High; Policy/security review.
- **User impact:** Wage redaction removes bank/pay but retains Emirates ID, passport, emergency contact and notes for shared records.
- **Status:** SOURCE-CONFIRMED + LIVE synthetic read confirmed passport field present with pay redacted for Supervisor (HTTP 200). Employee read 403 and Supervisor DELETE 403. No real PII used. Policy acceptance remains open; observed access is not automatically forbidden access.
- **Preconditions:** Supervisor; worker profile populated with fictional identity/contact data.
- **Steps to reproduce / validate:** Open workers list/profile or GET /api/workers?includeInactive=true; inspect response keys.
- **Expected:** Only identity/contact fields justified for the operational role should be returned.
- **Actual source behavior:** Wage redaction removes bank/pay but retains Emirates ID, passport, emergency contact and notes for shared records.
- **Live evidence:** evidence/api-synthetic-results.json LIVE-A-Supervisor, LIVE-A-Employee, LIVE-A-DELETE. Only field-presence/redaction/status assertions recorded; broader field/scope behavior remains source-derived.
- **Supporting evidence:** apps/api/Controllers/WorkersController.cs:14-34; apps/api/Services/WorkerService.cs:77-93,727-737; apps/api/Services/WageRedactor.cs:23-28; see SECURITY_REVIEW.md and evidence/source-security.md.
- **Suspected root cause (inference):** Shared response DTO/redactor focuses on wages, not comprehensive sensitive-data minimization.
- **Recommended fix / disposition:** Approve field-level role policy, split DTOs and add assignment scope. Exposure is source-confirmed; policy violation remains conditional.

## BUG-003 — SEC-03: Push subscription / server outbound request

- **Module/page:** Push subscription / server outbound request.
- **Severity / classification:** Medium; Conditional security risk.
- **User impact:** Any HTTPS host can be persisted and passed to WebPushClient. Successful SSRF is not established.
- **Status:** SOURCE-CONFIRMED; runtime reproduction NOT EXECUTED in source review. Validate the stated condition before release disposition.
- **Preconditions:** Push configured; test account; isolated controlled HTTPS endpoint and valid subscription keys.
- **Steps to reproduce / validate:** In an isolated environment register the controlled endpoint, then trigger a notification for that user.
- **Expected:** Server push delivery should reach authorized push-service destinations under controlled egress.
- **Actual source behavior:** Any HTTPS host can be persisted and passed to WebPushClient. Successful SSRF is not established.
- **Supporting evidence:** apps/api/Controllers/PushController.cs:26-48; apps/api/Services/Push/PushNotifier.cs:38-49,101-105; see SECURITY_REVIEW.md and evidence/source-security.md.
- **Suspected root cause (inference):** Subscription validation checks scheme and length but not destination trust/address.
- **Recommended fix / disposition:** Constrain destinations/egress, validate DNS and redirect behavior, cap subscriptions; do not probe private or third-party targets.

## BUG-004 — SEC-04: Authentication / logout and persistent session

- **Module/page:** Authentication / logout and persistent session.
- **Severity / classification:** Medium; Session policy/security review.
- **User impact:** Logout clears client state only; copied bearer remains valid until expiry/account/stamp invalidation. Configured expiry is seven days; localStorage is script-readable.
- **Status:** SOURCE-CONFIRMED; runtime reproduction NOT EXECUTED in source review. Requirement/policy acceptance remains open; do not record as a proven forbidden action.
- **Preconditions:** Disposable signed-in account; copied test bearer token retained securely.
- **Steps to reproduce / validate:** Sign out, then test the retained token against /api/auth/me in an isolated test session.
- **Expected:** Approved logout policy should specify whether the signed-out session is revoked.
- **Actual source behavior:** Logout clears client state only; copied bearer remains valid until expiry/account/stamp invalidation. Configured expiry is seven days; localStorage is script-readable.
- **Supporting evidence:** apps/web/src/contexts/AuthContext.tsx:23-38,55-59,119-121; apps/api/appsettings.json:6; apps/api/Controllers/AuthController.cs:18-97; see SECURITY_REVIEW.md and evidence/source-security.md.
- **Suspected root cause (inference):** Stateless access token design lacks per-session revocation.
- **Recommended fix / disposition:** Define shared-device policy; add revocable server session and shorter token lifecycle if required. No XSS was demonstrated.

## BUG-005 — SEC-05: Books / GET ledger accounts and reports

- **Module/page:** Books / GET ledger accounts and reports.
- **Severity / classification:** High; Integrity/audit defect.
- **User impact:** ChartAsync invokes SyncAsync; synchronization can create accounts/post/reverse journals. Mutation is data-dependent, not every request.
- **Status:** LIVE EX-SEC-01 cold Viewer GET accounts: HTTP200; LedgerAccounts 0→30; Journals 0→0; AuditLogs count5→5 and hash unchanged. EX-SEC-02 converged Viewer Books visit: LedgerAccounts34, Journals18, JournalLines42 and AuditLogs98 counts/hashes unchanged. This proves cold initialization side effects, not arbitrary Viewer journal control or every GET mutating.
- **Preconditions:** Disposable database with unsynchronized source entries; Viewer account; before/after snapshot.
- **Steps to reproduce / validate:** Snapshot journal/account tables; GET /api/finance/ledger/accounts as Viewer; compare state and attribution.
- **Expected:** GET/read-only role should not create or alter persisted business records.
- **Actual source behavior:** ChartAsync invokes SyncAsync; synchronization can create accounts/post/reverse journals. Mutation is data-dependent, not every request.
- **Live evidence:** evidence/execution-live-results.json EX-SEC-01/02 and before/after SQL snapshots; baseline cold and converged states are separate fixtures.
- **Supporting evidence:** apps/api/Controllers/LedgerController.cs:45-47; apps/api/Services/Finance/FinanceLedgerService.cs:64-77,196-206,399,449-451; apps/api/Program.cs:188; see SECURITY_REVIEW.md and evidence/source-security.md.
- **Suspected root cause (inference):** Read path doubles as ledger repair mechanism.
- **Recommended fix / disposition:** Move sync to explicit authorized command/worker with distinct audit identity; test no persistent changes under report GET. This is not arbitrary Viewer control of journal values.

## BUG-006 — SEC-06: Hosting / forwarded headers and login limiter

- **Module/page:** Hosting / forwarded headers and login limiter.
- **Severity / classification:** Medium; Deployment-conditional security risk.
- **User impact:** Known proxy/network lists are cleared when flag enabled; all callers trusted at application layer. Direct exposure is unverified.
- **Status:** SOURCE-CONFIRMED; runtime reproduction NOT EXECUTED in source review. Validate the stated condition before release disposition.
- **Preconditions:** Hosting:BehindProxy enabled and server directly reachable; isolated ingress test.
- **Steps to reproduce / validate:** Compare login rate-limit source-IP behavior with controlled forwarded headers through allowed and direct paths.
- **Expected:** Only trusted proxy addresses should supply forwarded client IP/scheme.
- **Actual source behavior:** Known proxy/network lists are cleared when flag enabled; all callers trusted at application layer. Direct exposure is unverified.
- **Supporting evidence:** apps/api/Program.cs:201-218,277-289; see SECURITY_REVIEW.md and evidence/source-security.md.
- **Suspected root cause (inference):** Proxy-only access requirement relies on deployment network isolation.
- **Recommended fix / disposition:** Set explicit trusted proxies and verify network ingress rules. Do not call production exploitable without topology evidence.

## BUG-007 — SEC-07: Authentication / change password

- **Module/page:** Authentication / change password.
- **Severity / classification:** Medium; Security hardening defect.
- **User impact:** Route has no limiter metadata and failed verification deliberately does not increment lockout counters.
- **Status:** SOURCE-CONFIRMED; runtime reproduction NOT EXECUTED in source review. Validate the stated condition before release disposition.
- **Preconditions:** Disposable account and its valid token; bounded negative test.
- **Steps to reproduce / validate:** Submit a small controlled sequence of wrong current-password changes; inspect response and throttle/security events.
- **Expected:** Repeated current-password checks should have account-specific guessing controls.
- **Actual source behavior:** Route has no limiter metadata and failed verification deliberately does not increment lockout counters.
- **Supporting evidence:** apps/api/Controllers/AuthController.cs:59-68; apps/api/Services/AuthService.cs:117-134; apps/api/Program.cs:201-218; see SECURITY_REVIEW.md and evidence/source-security.md.
- **Suspected root cause (inference):** Authenticated token possession treated as sufficient reason to omit credential-guess controls.
- **Recommended fix / disposition:** Add per-account throttling and failed current-password security events. Do not run brute force against real accounts.

## BUG-008 — SEC-08: Office attendance / retention

- **Module/page:** Office attendance / retention.
- **Severity / classification:** Low; Privacy policy review.
- **User impact:** One-year job removes selfie/raw coordinates/accuracy but leaves DistanceMeters and OutsideOffice.
- **Status:** SOURCE-CONFIRMED; runtime reproduction NOT EXECUTED in source review. Requirement/policy acceptance remains open; do not record as a proven forbidden action.
- **Preconditions:** Disposable old punch with selfie, coordinates, distance/outside status.
- **Steps to reproduce / validate:** Advance isolated retention time; run retention once; compare sensitive fields.
- **Expected:** Retention policy should explicitly identify raw and derived location retention.
- **Actual source behavior:** One-year job removes selfie/raw coordinates/accuracy but leaves DistanceMeters and OutsideOffice.
- **Supporting evidence:** apps/api/Services/Staff/StaffRetentionService.cs:38-44; apps/api/Data/Entities/Staff.cs:21-29; see SECURITY_REVIEW.md and evidence/source-security.md.
- **Suspected root cause (inference):** Cleanup field list excludes derived location.
- **Recommended fix / disposition:** Decide justified retention for derived data; purge or document it. Verify actual job history and backup policy separately.

## BUG-009 — UX-01: Finance / supplier bill VAT

- **Module/page:** Finance / supplier bill VAT.
- **Severity / classification:** High; Observed tax default / policy decision.
- **User impact:** Standard tax type is preselected; category changes do not derive a default. No incorrect stored bill was established.
- **Status:** SOURCE-CONFIRMED + LIVE-V01 and EX-VAT-DEFAULT observed a fresh bill selected “Standard Rated (VAT)” without explicit user tax choice. Policy suitability and erroneous stored financial outcome are not established.
- **Preconditions:** Bill dialog has loaded tax types; intended bill is not Standard VAT.
- **Steps to reproduce / validate:** Open new supplier bill; add a category/line without manually choosing VAT; inspect selected rate and totals.
- **Expected:** Tax choice should reflect an approved explicit or validated default policy.
- **Actual source behavior:** Standard tax type is preselected; category changes do not derive a default. No incorrect stored bill was established.
- **Live evidence:** evidence/synthetic-results.json LIVE-V01; evidence/bill-vat-default-redacted.png. Default is an observation, not a failed test absent an approved accountant/product default policy. No bill error/tax-loss outcome is claimed.
- **Supporting evidence:** apps/web/src/features/finance/BillDialog.tsx:29,40-42,104-108; apps/api/Services/Finance/FinanceBillService.cs:129-150; see UI_UX_AUDIT.md and evidence/source-ux.md.
- **Suspected root cause (inference):** Bill tax default differs from entry dialog explicit-choice pattern.
- **Recommended fix / disposition:** Require explicit tax choice or approved supplier/category default; show net/tax/recoverable totals. Confirm product policy.

## BUG-010 — UX-02: Finance / expense-income tax options

- **Module/page:** Finance / expense-income tax options.
- **Severity / classification:** High; Functional defect.
- **User impact:** Failure is ignored; empty types hide tax controls, disable required-choice check and send 0, interpreted server-side as no VAT.
- **Status:** LIVE persisted fault reproduced in isolated synthetic environment: EX-FIN-06 injected tax-catalog503 hid VAT controls/alerts, then saved expense201 amount105, TaxTypeId=null, TaxAmount=0 against receipt fixture net100/VAT5/total105. EX-FIN-07 voided it with reason (200/Voided). No production transaction affected.
- **Preconditions:** Tax-types request fails; otherwise valid expense/income form.
- **Steps to reproduce / validate:** Intercept /tax-types with an error in isolated frontend test; complete entry and attempt Save.
- **Expected:** Critical tax configuration failure should show recovery and prevent unintended tax-free save.
- **Actual source behavior:** Failure is ignored; empty types hide tax controls, disable required-choice check and send 0, interpreted server-side as no VAT.
- **Execution evidence:** evidence/execution-live-results.json EX-FIN-05 normal loaded-catalog required choice, EX-FIN-06 persisted fault, EX-FIN-07 reasoned void; evidence/execution-expense-tax-catalog-failure.png.
- **Earlier live evidence:** evidence/synthetic-results.json LIVE-V02; evidence/expense-tax-failure-redacted.png. Controlled dependency failure; no production outage implied.
- **Supporting evidence:** apps/web/src/features/finance/EntryDialog.tsx:100,174,183,324; apps/api/Services/Finance/FinanceEntryService.cs:316; see UI_UX_AUDIT.md and evidence/source-ux.md.
- **Suspected root cause (inference):** Ready-empty and request failure collapse to the same empty array state.
- **Recommended fix / disposition:** Model loading/error/ready distinctly; block save until valid configuration known, preserve draft and provide Retry.

## BUG-011 — UX-03: Payroll / deductions draft

- **Module/page:** Payroll / deductions draft.
- **Severity / classification:** High; Data-loss defect.
- **User impact:** Only beforeunload protection exists; in-app route unmount loses local draft without shared route guard.
- **Status:** LIVE EX-DED-01 reproduced unsaved deduction draft loss after internal Home navigation: zero native confirmations/custom dialogs; returned amount empty. No saved deduction record loss is claimed. EX-DED-02/03 separately verified reason validation and successful10 deduction persistence.
- **Preconditions:** Editable unfinalized month; unsaved deduction changes.
- **Steps to reproduce / validate:** Change deduction; click sidebar route or browser Back; return to deductions.
- **Expected:** Unsaved draft departure should require explicit save/discard decision.
- **Actual source behavior:** Only beforeunload protection exists; in-app route unmount loses local draft without shared route guard.
- **Live evidence:** evidence/execution-live-results.json EX-DED-01–03.
- **Supporting evidence:** apps/web/src/features/deductions/DeductionsPage.tsx:81-94,137-145,230-234; see UI_UX_AUDIT.md and evidence/source-ux.md.
- **Suspected root cause (inference):** Route blocker omitted while browser unload alone is guarded.
- **Recommended fix / disposition:** Use shared dirty navigation guard; verify save failure and finalized-month behavior.

## BUG-012 — UX-04: Invoices / draft editor

- **Module/page:** Invoices / draft editor.
- **Severity / classification:** High; Data-loss defect.
- **User impact:** Cancel immediately changes page mode; component-local draft has no route/unload dirty guard.
- **Status:** LIVE EX-INV-01 reproduced unsaved invoice line loss on internal Home navigation: returned line empty, zero native/custom confirmations, no invoice write. Earlier explicit Cancel also discarded local input without confirmation. Accidental navigation is the stronger defect evidence; explicit Cancel semantics require product decision. No saved invoice loss is claimed.
- **Preconditions:** New or editable invoice draft with unsaved multi-line changes.
- **Steps to reproduce / validate:** Edit lines; click Cancel or navigate away; reopen draft.
- **Expected:** Material unsaved changes should require explicit discard or save.
- **Actual source behavior:** Cancel immediately changes page mode; component-local draft has no route/unload dirty guard.
- **Navigation evidence:** evidence/execution-live-results.json EX-INV-01 and execution-invoice-dirty-before-navigation.png.
- **Earlier Cancel evidence:** evidence/invoice-draft-results.json: draftLostWithoutConfirmation=true, editorClosed=true, reopenedLineEmpty=true, reopenedNotesEmpty=true, browserConfirmations=0, customConfirmations=0, invoiceWrites=0.
- **Supporting evidence:** apps/web/src/features/invoices/InvoiceEditor.tsx:30-50,222; apps/web/src/features/invoices/InvoicesPage.tsx:138-139; see UI_UX_AUDIT.md and evidence/source-ux.md.
- **Suspected root cause (inference):** Editor lifecycle unmounts local state without dirty-state mediation.
- **Recommended fix / disposition:** Add guard to Cancel/internal navigation/unload and a Save draft option.

## BUG-013 — UX-05: Supervisor / home route

- **Module/page:** Supervisor / home route.
- **Severity / classification:** Medium; Product opportunity, not established defect.
- **User impact:** Current route sends Supervisor to workers directory.
- **Status:** SOURCE-CONFIRMED; runtime reproduction NOT EXECUTED in source review. Requirement/policy acceptance remains open; do not record as a proven forbidden action.
- **Preconditions:** Supervisor sign-in without a preserved requested deep link.
- **Steps to reproduce / validate:** Sign in and observe default route.
- **Expected:** Primary start page should follow approved Supervisor daily priorities.
- **Actual source behavior:** Current route sends Supervisor to workers directory.
- **Supporting evidence:** apps/web/src/App.tsx:133-136; see UI_UX_AUDIT.md and evidence/source-ux.md.
- **Suspected root cause (inference):** Generic role fallback predates task-oriented home decisions.
- **Recommended fix / disposition:** Validate priorities; consider Today attendance and Site Progress. Do not mark routing wrong without product acceptance.

## BUG-014 — UX-06: Phone / bottom navigation

- **Module/page:** Phone / bottom navigation.
- **Severity / classification:** Medium; Product opportunity, not established defect.
- **User impact:** First four eligible nav entries may be HR/own-service pages; Finance is in More.
- **Status:** SOURCE-CONFIRMED; runtime reproduction NOT EXECUTED in source review. Requirement/policy acceptance remains open; do not record as a proven forbidden action.
- **Preconditions:** Manager/Viewer on phone, with and without linked employee profile.
- **Steps to reproduce / validate:** Inspect four primary tabs and More; locate daily finance tasks.
- **Expected:** Primary tabs should reflect approved stable role priorities.
- **Actual source behavior:** First four eligible nav entries may be HR/own-service pages; Finance is in More.
- **Supporting evidence:** apps/web/src/components/navItems.ts:70-85; apps/web/src/components/PhoneShell.tsx:142-144; see UI_UX_AUDIT.md and evidence/source-ux.md.
- **Suspected root cause (inference):** Positional slicing controls primary navigation rather than role task priority.
- **Recommended fix / disposition:** Define stable role/context tab model after usage validation; keep max five tabs.

## BUG-015 — UX-07: Books / setup links and invoice details

- **Module/page:** Books / setup links and invoice details.
- **Severity / classification:** Medium; Navigation limitation; setup-target defect.
- **User impact:** Books starts Trial balance; tabs/accounts and invoice detail mode are local state rather than URL-addressable.
- **Status:** SOURCE-CONFIRMED; runtime reproduction NOT EXECUTED in source review. Validate the stated condition before release disposition.
- **Preconditions:** Access to Books and invoices; selected tab/account/invoice.
- **Steps to reproduce / validate:** Open Chart from setup; choose Books subview or invoice; reload/copy URL/back.
- **Expected:** Setup link should open the promised view; shareable detail state should survive navigation when supported.
- **Actual source behavior:** Books starts Trial balance; tabs/accounts and invoice detail mode are local state rather than URL-addressable.
- **Supporting evidence:** apps/web/src/features/finance/BooksPage.tsx:294-298; apps/web/src/features/finance/FinanceSetupPage.tsx:16; apps/web/src/features/invoices/InvoicesPage.tsx:48,84; see UI_UX_AUDIT.md and evidence/source-ux.md.
- **Suspected root cause (inference):** View identity is held in component state.
- **Recommended fix / disposition:** Encode validated view/account/period/record IDs in URL; target Chart/Mapping directly. Deep-link expansion is a product change; mislabeled target is a concrete issue.

## BUG-016 — UX-08: Attendance/site progress / draft recovery

- **Module/page:** Attendance/site progress / draft recovery.
- **Severity / classification:** Medium; Resilience opportunity, not established defect.
- **User impact:** Source has guards and Discard/Cancel, but no durable draft mechanism or Save and leave. No current forced-loss runtime test.
- **Status:** SOURCE-CONFIRMED; runtime reproduction NOT EXECUTED in source review. Requirement/policy acceptance remains open; do not record as a proven forbidden action.
- **Preconditions:** Unsaved attendance or floor progress; crash/tab loss in isolated test.
- **Steps to reproduce / validate:** Make unsaved changes; inspect exit choices; test recovery after forced process loss separately.
- **Expected:** Approved recovery policy should state draft durability and available exit choices.
- **Actual source behavior:** Source has guards and Discard/Cancel, but no durable draft mechanism or Save and leave. No current forced-loss runtime test.
- **Supporting evidence:** apps/web/src/features/attendance/AttendancePage.tsx:83-95,158-165; apps/web/src/features/progress/SiteProgressPage.tsx:62-82,132-140,332; apps/web/src/components/AttendanceNavigationGuard.tsx:24-32; see UI_UX_AUDIT.md and evidence/source-ux.md.
- **Suspected root cause (inference):** Component-local edit state with guard-only recovery.
- **Recommended fix / disposition:** Add Save and leave; design privacy-scoped recovery if required. Do not infer offline capability.

## BUG-017 — UX-09: Attendance / partial-day save

- **Module/page:** Attendance / partial-day save.
- **Severity / classification:** Medium; Policy/workflow opportunity, not established defect.
- **User impact:** Only changed rows save; unrecorded warning exists, no explicit completeness confirmation. Partial saves may be intentional.
- **Status:** SOURCE-CONFIRMED; runtime reproduction NOT EXECUTED in source review. Requirement/policy acceptance remains open; do not record as a proven forbidden action.
- **Preconditions:** Day with some unrecorded workers and valid changed rows.
- **Steps to reproduce / validate:** Mark only some workers; Save day; inspect warning and confirmation.
- **Expected:** Partial-day save policy should explain pay consequence and allow deliberate choice.
- **Actual source behavior:** Only changed rows save; unrecorded warning exists, no explicit completeness confirmation. Partial saves may be intentional.
- **Supporting evidence:** apps/web/src/features/attendance/AttendancePage.tsx:244-266,519-521; see UI_UX_AUDIT.md and evidence/source-ux.md.
- **Suspected root cause (inference):** Save validates individual changes rather than day completeness.
- **Recommended fix / disposition:** Offer marked/unmarked summary and explicit Save partial; do not automatically mark all present.

## BUG-018 — UX-10: Books / accessible tabs

- **Module/page:** Books / accessible tabs.
- **Severity / classification:** Medium; Accessibility implementation defect.
- **User impact:** role=tab and aria-selected exist; roving tabIndex, arrow/Home/End and aria-controls/linked panel absent in inspected JSX. Screen-reader result unexecuted.
- **Status:** SOURCE-CONFIRMED; runtime reproduction NOT EXECUTED in source review. Validate the stated condition before release disposition.
- **Preconditions:** Keyboard-only user; Books grouped tabs mounted.
- **Steps to reproduce / validate:** Tab into tabs; try arrow/Home/End keys; inspect role relationships with accessibility tree.
- **Expected:** Declared tab widget should provide coherent keyboard focus and tab/tabpanel associations.
- **Actual source behavior:** role=tab and aria-selected exist; roving tabIndex, arrow/Home/End and aria-controls/linked panel absent in inspected JSX. Screen-reader result unexecuted.
- **Supporting evidence:** apps/web/src/features/finance/BooksPage.tsx:326-340; see UI_UX_AUDIT.md and evidence/source-ux.md.
- **Suspected root cause (inference):** Tab styling/roles implemented without full widget interaction model.
- **Recommended fix / disposition:** Implement proper tab widget or use plain navigation buttons; verify real keyboard and screen reader.

## BUG-019 — UX-11: Finance / historical month-lock summary

- **Module/page:** Finance / historical month-lock summary.
- **Severity / classification:** Medium; Potentially misleading summary.
- **User impact:** Newest lock/gap/lock-through calculated only in recent twelve-month window while label can imply all-history boundary.
- **Status:** SOURCE-CONFIRMED; runtime reproduction NOT EXECUTED in source review. Validate the stated condition before release disposition.
- **Preconditions:** Locked/open finance history beyond displayed twelve months.
- **Steps to reproduce / validate:** Create controlled old open/locked months; inspect Locked up to and gap/action scope.
- **Expected:** Summary/action labels should describe the actual history considered.
- **Actual source behavior:** Newest lock/gap/lock-through calculated only in recent twelve-month window while label can imply all-history boundary.
- **Supporting evidence:** apps/web/src/features/finance/FinanceMonthLocksCard.tsx:13-18,65-70,99; see UI_UX_AUDIT.md and evidence/source-ux.md.
- **Suspected root cause (inference):** Bounded display dataset reused to express a global-sounding summary.
- **Recommended fix / disposition:** Qualify period in label or derive complete affected history; surface exceptions before sequential lock.

## BUG-020 — UX-12: Employee / direct operational routes

- **Module/page:** Employee / direct operational routes.
- **Severity / classification:** Medium; Access-state UX defect; backend boundary holds.
- **User impact:** Several operational routes mount without RequireRole; backend denies their API calls. No unauthorized data access established.
- **Status:** SOURCE-CONFIRMED; runtime reproduction NOT EXECUTED in source review. Validate the stated condition before release disposition.
- **Preconditions:** Employee account; direct worker/attendance/leave/letters URL.
- **Steps to reproduce / validate:** Navigate directly to operational path excluded from Employee nav.
- **Expected:** Frontend should give coherent role access state and route back to self-service.
- **Actual source behavior:** Several operational routes mount without RequireRole; backend denies their API calls. No unauthorized data access established.
- **Supporting evidence:** apps/web/src/App.tsx:156-182,327; apps/web/src/components/navItems.ts:19-21; apps/api/Auth/EmployeeScope.cs:12-22; see UI_UX_AUDIT.md and evidence/source-ux.md.
- **Suspected root cause (inference):** Navigation visibility and route guards are inconsistent.
- **Recommended fix / disposition:** Apply frontend role gates and actionable denial page; update narrow scope message while preserving backend controls.

## BUG-021 — UX-13: Employee / camera failure recovery

- **Module/page:** Employee / camera failure recovery.
- **Severity / classification:** Medium; Product opportunity, not established defect.
- **User impact:** Live camera required; generic lock instructions may not suit installed PWA; no employee-side HR request flow visible. Manual HR punch exists.
- **Status:** SOURCE-CONFIRMED; runtime reproduction NOT EXECUTED in source review. Requirement/policy acceptance remains open; do not record as a proven forbidden action.
- **Preconditions:** Employee device with camera denied/unavailable; HR manual punch available.
- **Steps to reproduce / validate:** Open punch selfie dialog on denied/busy/unavailable camera and inspect instructions.
- **Expected:** Approved workflow should explain device failure and an authorized attendance fallback.
- **Actual source behavior:** Live camera required; generic lock instructions may not suit installed PWA; no employee-side HR request flow visible. Manual HR punch exists.
- **Supporting evidence:** apps/web/src/features/staff/SelfieDialog.tsx:18-21,44-73,156-162; apps/web/src/features/staff/StaffDayDialog.tsx; see UI_UX_AUDIT.md and evidence/source-ux.md.
- **Suspected root cause (inference):** Permission/device errors lack differentiated product recovery.
- **Recommended fix / disposition:** Tailor error guidance and explain HR manual recording; add request workflow only if approved, preserving attendance rules.

## BUG-022 — UX-14: Directory / worker profile title

- **Module/page:** Directory / worker profile title.
- **Severity / classification:** Low; Labeling defect.
- **User impact:** Best nav match resolves /workers/:id to directory label. Historical mojibake not reproduced.
- **Status:** SOURCE-CONFIRMED; runtime reproduction NOT EXECUTED in source review. Validate the stated condition before release disposition.
- **Preconditions:** Open worker profile detail route.
- **Steps to reproduce / validate:** Compare page header/title with visible profile content.
- **Expected:** Detail title should identify profile context using privacy-appropriate text.
- **Actual source behavior:** Best nav match resolves /workers/:id to directory label. Historical mojibake not reproduced.
- **Supporting evidence:** apps/web/src/components/Layout.tsx:58-60; apps/web/src/components/navItems.ts:90-93; see UI_UX_AUDIT.md and evidence/source-ux.md.
- **Suspected root cause (inference):** Shell title derives solely from nav-prefix matching.
- **Recommended fix / disposition:** Provide detail page title override and restore on exit; exclude sensitive identifiers.

## BUG-023 — UX-15: Finance setup / VAT index

- **Module/page:** Finance setup / VAT index.
- **Severity / classification:** Low; Navigation omission.
- **User impact:** tax-period card exists without corresponding jump link.
- **Status:** SOURCE-CONFIRMED; runtime reproduction NOT EXECUTED in source review. Validate the stated condition before release disposition.
- **Preconditions:** Finance setup page with VAT period card.
- **Steps to reproduce / validate:** Inspect page jump links; attempt index jump to tax period.
- **Expected:** Index should include all key setup sections.
- **Actual source behavior:** tax-period card exists without corresponding jump link.
- **Supporting evidence:** apps/web/src/features/finance/FinanceSetupPage.tsx:18-20,27; see UI_UX_AUDIT.md and evidence/source-ux.md.
- **Suspected root cause (inference):** Setup index not updated when tax-period card was added.
- **Recommended fix / disposition:** Add VAT filing-period link and verify sticky offset at small width/zoom.

## BUG-024 — UX-16: API errors / non-JSON failure

- **Module/page:** API errors / non-JSON failure.
- **Severity / classification:** Low; Error recovery defect.
- **User impact:** Fallback ApiError says Request failed (status); helpers may show this text directly. No current 502 runtime result.
- **Status:** SOURCE-CONFIRMED; runtime reproduction NOT EXECUTED in source review. Validate the stated condition before release disposition.
- **Preconditions:** Reverse proxy or endpoint returns controlled non-JSON 502/other error.
- **Steps to reproduce / validate:** Intercept test request with non-JSON error; inspect displayed user recovery.
- **Expected:** Failure should offer safe task recovery and support reference without requiring HTTP expertise.
- **Actual source behavior:** Fallback ApiError says Request failed (status); helpers may show this text directly. No current 502 runtime result.
- **Supporting evidence:** apps/web/src/api/client.ts:104-110; see UI_UX_AUDIT.md and evidence/source-ux.md.
- **Suspected root cause (inference):** Generic transport fallback serves directly as product-facing text.
- **Recommended fix / disposition:** Map common failures to useful recovery; preserve draft; avoid automatic retry where completion is uncertain.

## BUG-025 — UX-17: Finance entries / linked payment source

- **Module/page:** Finance entries / linked payment source.
- **Severity / classification:** Medium; Workflow/navigation limitation.
- **User impact:** Local edit correctly blocked; origin badge is plain span/tooltip, no direct source action.
- **Status:** SOURCE-CONFIRMED; runtime reproduction NOT EXECUTED in source review. Validate the stated condition before release disposition.
- **Preconditions:** Invoice or bill payment row visible in shared entries.
- **Steps to reproduce / validate:** Try Correct/Void for linked row; use origin badge to navigate to source.
- **Expected:** User directed to source document should have an accessible route to it.
- **Actual source behavior:** Local edit correctly blocked; origin badge is plain span/tooltip, no direct source action.
- **Supporting evidence:** apps/web/src/features/finance/EntriesPage.tsx:81-82,426,460; see UI_UX_AUDIT.md and evidence/source-ux.md.
- **Suspected root cause (inference):** Source identity displayed as annotation rather than navigation.
- **Recommended fix / disposition:** Add Open invoice/Open bill using stable ID and preserve entry filters/back context.

## BUG-026 — QA-INFRA-01: default frontend run does not complete cleanly

- **Module/page:** Frontend automated verification; Vitest fork-worker execution, not a user-facing page.
- **Severity / classification:** Medium; verification infrastructure failure with three failing/timed-out assertions requiring separate triage. This is not proof of seventeen application defects.
- **User impact:** Release confidence is incomplete because the default command exited nonzero, several workers did not start and not all assertions completed under this run.
- **Status:** Initial default run EXECUTED FAILED; bounded rerun EXECUTED PASSED: 97 files, 883 tests, exit 0, duration 659.40s. Initial output is retained. Resource/concurrency explanation remains a hypothesis, not a proven diagnosis.
- **Preconditions:** This audit checkout, installed frontend dependencies, default test-worker configuration and the audit host load at execution.
- **Steps to reproduce / validate:** Run the same default frontend command recorded in evidence/web-tests.txt; capture exit code, named failures, worker errors, duration and host conditions. Then run bounded concurrency and compare failure identities. Do not point SQL tests at application data.
- **Expected:** All scheduled test workers start; all assertions finish within justified limits; command exits zero when assertions pass.
- **Actual:** 80 test files completed: 78 passed, 2 failed. Of 748 recorded tests, 745 passed and 3 failed; 17 worker errors were reported. Evidence includes worker start timeouts; overall exit code 1, duration 189.06s. This completed-file count does not prove every discovered file ran.
- **Supporting evidence:** evidence/web-tests.txt initial summary/stacks; evidence/web-tests-bounded.txt successful rerun; QA_TEST_RESULTS.md. Initial and rerun test populations differ (80 completed files/748 recorded tests versus 97 files/883 tests); do not summarize the initial run as complete coverage.
- **Suspected root cause (inference):** Default worker concurrency/resource pressure may explain fork start timeouts. Individual test timeouts or genuine regressions remain possible until failure details and bounded rerun are compared. Do not call all failures infrastructure-only without that evidence.
- **Recommended fix / disposition:** Retain both runs. Bounded execution is a demonstrated successful verification path; inspect original named failures before claiming a specific cause. Recheck default execution under controlled host load if reliable default-command execution is a release requirement. No product regression was established by initial timeouts alone; no configuration change was implemented.

## Release interpretation

Prioritize source financial fallback/data-loss issues (UX-02/03/04), confidentiality policy decisions (SEC-01/02), and read-only ledger side effects (SEC-05) for controlled verification. Product opportunities remain backlog decisions. Production security conclusions require network/configuration evidence; accessibility conformance requires keyboard/screen-reader execution. The successful bounded frontend run resolves frontend suite execution for that configuration; the final full serial integration run passed 1355 tests and API unit tests passed 129. Passing automated assertions do not close unexecuted acceptance/security scenarios; final scenario disposition is in QA_TEST_RESULTS.md. Runtime audit results should retain role, build, viewport, synthetic fixture IDs and evidence path without secrets or real PII.

## BUG-027 — QA-INFRA-02: integration database setup lock failures

- **Module/page:** API SQL integration test harness / disposable database creation.
- **Severity / classification:** Medium; test infrastructure failure. Not a demonstrated application transaction defect.
- **User impact:** Initial run could not establish business coverage. Final serial suite executed all 1355 selected integration tests successfully; reliable default concurrency remains a separate harness concern.
- **Status:** Initial full run stopped after setup errors (136 failure lines, not distinct business failures); focused first run handshake failed, focused retry passed one scenario in 17s. FINAL full serial integration run PASSED 1355 tests, 0 failed/skipped, 8m53s, exit 0. Initial failures remain recorded; serial success does not prove their precise cause.
- **Preconditions:** Audit SQL test instance; full integration harness creating disposable databases; instance/model database concurrently used or locked.
- **Steps to reproduce / validate:** In an isolated SQL test instance, rerun a single integration fixture with database-creation trace; inspect model lock owners and disposable database setup. Compare serialized and full-suite execution before attributing the root cause. Never redirect integration fixtures to application data.
- **Expected:** Disposable database creation/migration completes before business assertions execute; setup contention has clear bounded retry or isolated scheduling.
- **Actual:** Captured SqlException repeatedly states “Could not obtain exclusive lock on database 'model'. Retry the operation later.” The root auditor also observed deadlock infrastructure errors and requested stopping. Runtime business assertions cannot be inferred from setup failures.
- **Focused retry evidence:** evidence/api-finance-scenario-retry.txt and matching TRX: 1 passed, 0 failed, 17s, exit 0. This is one scenario only.
- **Final serial evidence:** evidence/api-integration-serial.txt and matching TRX: 1355 passed, 0 failed, 0 skipped, duration 8m53s, exit 0.
- **Supporting evidence:** evidence/api-integration-tests.txt:14,34,54,74 (exclusive model-lock errors); full/focused run and stop outcome in QA_TEST_RESULTS.md. Typecheck and 129 API unit tests were reported passing by the root auditor; the final serial result independently establishes the executed integration assertions.
- **Suspected root cause (inference):** SQL instance/model lock contention during concurrent disposable-database creation. Specific lock owner, external process and test parallelization contribution remain unverified.
- **Recommended fix / disposition:** Preserve full/focused error logs, verify disposable database cleanup; use successful serial execution as the demonstrated verification path; inspect lock ownership and concurrency before asserting a root cause or altering harness defaults. Register any repeatable business assertion defect independently. No database repair or harness code changes were performed in this register task.

## BUG-028 — LIVE-OVERFLOW-WORKERS: workers page-level horizontal geometry

- **Module/page:** /workers, Manager and HR, 390x844 and 768x1024.
- **Severity / classification:** Medium; confirmed page-level overflow geometry. Actual task obstruction and final visual severity remain unverified.
- **User impact:** Potential horizontal scrolling or clipped content at common phone/tablet widths; actual affected element and task obstruction unverified.
- **Status:** LIVE smoke flagged both HR/Manager at 390/768px. Targeted Manager geometry now confirms document scrollWidth 521 at innerWidth 390, and scrollWidth 1001 at innerWidth 768.
- **Preconditions:** Supplied authorized Manager/HR account; current localhost build; listed viewports.
- **Steps to reproduce / validate:** Open /workers at each width; compare document/client scroll width; identify overflowing elements and visually inspect search, rows and actions. Distinguish deliberate inner table scrolling from page-level overflow.
- **Expected:** Important controls/content remain reachable without unintended page-level horizontal overflow.
- **Actual:** At Manager 390px, a SELECT extends to x496 and a button to x632; at 768px, TABLE bounds span x97–1232 with header buttons beyond viewport. Document scrollWidth is 521 and 1001 respectively. This establishes page-level geometry, but not inability to complete a task.
- **Supporting evidence:** evidence/layout-results.json Manager workers checks, plus evidence/browser-Manager.json and evidence/browser-HR.json smoke visits.
- **Suspected root cause (inference):** The phone action strip and tablet table/headers exceed viewport bounds. Exact CSS containment/root cause still needs inspection.
- **Recommended fix / disposition:** Use confirmed element bounds to inspect containment, fix unintended page overflow, then verify action reachability and role/width/zoom. Distinguish intended inner scrolling from document overflow.

## BUG-029 — LIVE-OVERFLOW-PROGRESS: tablet progress page-level horizontal geometry

- **Module/page:** /progress, Manager, 768x1024.
- **Severity / classification:** Medium; confirmed page-level overflow geometry. Actual task obstruction remains unverified.
- **User impact:** Potential sideways scrolling/clipping during site-progress work; task obstruction unverified.
- **Status:** LIVE targeted Manager geometry confirms innerWidth 768 and document scrollWidth 1171.
- **Preconditions:** Supplied Manager account; current localhost build; tablet viewport 768x1024.
- **Steps to reproduce / validate:** Open /progress at 768px; compare page scroll width; inspect project/date/floor controls, table/cards and sticky actions; repeat with long synthetic labels.
- **Expected:** Main progress controls remain visible/reachable without unintended page-level horizontal overflow.
- **Actual:** TABLE spans x97–1183; row actions span x1055–1171 and select extends to x945. Document scrollWidth 1171 exceeds viewport 768. This confirms page-level geometry, not inability to reach an action by scrolling.
- **Supporting evidence:** evidence/layout-results.json progress check and evidence/browser-Manager.json /progress width768.
- **Suspected root cause (inference):** Wide progress table and row controls extend beyond tablet viewport; exact CSS containment cause remains an inference.
- **Recommended fix / disposition:** Inspect table containment using confirmed bounds, correct document overflow and recheck 390/768/1440 widths plus action reachability. Keep task obstruction unverified until exercised.

## Excluded invalid expectation

LIVE-W04 in evidence/synthetic-results.json initially expected rejection of hourlyRate=-1 while supplying monthlySalary=2400. This expectation was invalid: WorkerService.cs:583-603 treats monthly salary as authoritative and normalizes the hourly rate. Follow-up evidence/api-synthetic-results.json LIVE-C01 confirms hourly-only negative rate returns 400; LIVE-C02 confirms monthly salary normalizes conflicting hourly rate to 10 with expected 201. No negative-rate product defect is registered. Preserve the original failed assertion with this correction.

## Additional passing evidence and coverage limits

Manager live audit evidence/console-accessibility-results.json records 27 pages with zero captured console warnings/errors and zero failed requests; visible-unlabeled-input heuristic returned zero. Three worker-dialog keyboard checks passed. These checks do not establish full accessibility conformance, cross-role console behavior or absence of all browser errors. Source tab-widget finding remains open until its specific interaction is exercised.

Root and web npm advisory queries on 2026-11-26 returned zero reported vulnerabilities according to the root audit. API vulnerable-package query also exited 0 and listed no vulnerable packages (evidence/dependency-api.json). Zero reported advisories is a query result, not assurance against unknown vulnerabilities. Actual six-role API matrix passed 26 assertions (evidence/api-role-matrix.json); Administrator 22 pages and Viewer 20 pages rendered, with two expected Viewer denials (evidence/focused-Administrator.json, evidence/focused-Viewer.json). These selected checks are not exhaustive role/ownership coverage.

## BUG-030 — UX-18 / EX-LEV-05: office employee offered in worker leave picker

- **Module/page:** Legacy worker Leave request dialog.
- **Severity / classification:** Medium UX defect; backend category validation works.
- **User impact:** User can select an offered office employee and complete a form that the server cannot accept; error says Select an active worker rather than explaining the separate Staff Leave workflow.
- **Status:** LIVE confirmed EX-LEV-04/05. Office employee was selectable; submit400; existing staff annual request remained approved. No cross-engine overwrite or lost saved leave established.
- **Preconditions:** Fictional active office employee linked to separate staff leave engine; Manager/Supervisor worker leave form.
- **Steps to reproduce:** Open worker Leave request; select offered office employee; supply otherwise valid dates/type; submit.
- **Expected:** Picker offers active Worker-category records or deliberately routes office employee choice to Staff Leave with a clear explanation.
- **Actual:** Office employee offered; backend400 workerId=Select an active worker; staff approved leave remains intact.
- **Supporting evidence:** evidence/execution-live-results.json EX-LEV-04/05; execution-worker-leave-invalid-office-choice.png.
- **Suspected root cause (inference):** Shared worker picker population is not category-filtered for this workflow, while service correctly restricts legacy leave to Worker.
- **Recommended fix:** Filter by valid category and explain worker-versus-office leave ownership; preserve server guard and test category changes/stale selections.

## BUG-031 — UX-19 / EX-LET-QUEUE: Manager default queue hides next preparation task

- **Module/page:** Desktop Manager certificate requests.
- **Severity / classification:** Low discoverability issue; request is accessible, not lost or inaccessible.
- **User impact:** Default Awaiting approval(0) says No requests while Requested(1)/All(1) contains the office request the Manager must first prepare; next action may be missed.
- **Status:** LIVE observation EX-LET-QUEUE; no request data loss or authorization failure.
- **Preconditions:** One fictional Requested office certificate; Manager desktop page defaults to Awaiting approval.
- **Steps to reproduce:** Open Manager requests default; compare zero Awaiting approval with All/Requested and available preparation action.
- **Expected:** Default empty state or task summary directs the Manager to requests they can prepare.
- **Actual:** Default No requests despite requested work in another accessible filter.
- **Supporting evidence:** evidence/execution-live-results.json observations EX-LET-QUEUE.
- **Suspected root cause (inference):** Default filter emphasizes approval stage rather than all role-actionable stages.
- **Recommended fix:** Extend existing request filter/count/empty-state guidance; validate role responsibility before changing default. Do not introduce a separate persisted task engine without demonstrated need.

## Unadjudicated and capability observations

EX-JNL-01 recorded Post enabled for unbalanced input but API rejects400. Enabled button alone does not prove invalid posting or missing inline validation: actual UI submit/error/focus behavior is under root adjudication. No journal defect is added from its raw Failed status yet; preserve balanced-post guard, existing source uniqueness/transactions and reversal logic. EX-LET-04 returning404 safely denies an unapproved PDF; unsupported exact409 expectation is corrected in root evidence, not a defect. EX-GAP-PAYSLIP is a self-service capability/policy observation (Employee own staff payslip403; HR export exists), not unauthorized access or a payroll calculation bug. EX-PAY-OB01 payroll explanation and EX-PAYEE-OB01 search/scale remain product opportunities, not demonstrated calculation failures.
