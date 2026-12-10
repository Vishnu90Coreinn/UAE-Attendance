# QA execution results

## Consolidated execution results — 27 November 2026

The isolated run recorded **119 scenarios: 110 Passed and 9 Failed** across browser and API checks. All six synthetic roles signed in through Chrome. The ledger includes 36 screenshot records, 19 console records and 19 HTTP error records, including expected denials and injected failures. The earlier suites and 384 route observations are separate. [Scenario ledger](evidence/execution-live-results.json).

Confirmed adverse results include Worker Directory overflow at 768 and 390 pixels, unsaved deductions and invoice inputs lost on internal navigation, a tax-catalog outage that allowed a zero-VAT expense to persist, an ineligible office employee offered in Worker Leave, and first-use ledger initialization during a report read. The journal API rejected unbalanced input. The enabled journal button and initial reactivation 401 require further adjudication. Preapproval letter download denial is Passed after correcting the unsupported expectation of an exact HTTP 409. The historical letter checkpoint below preserves its original tally.

On the restarted app at 5273, Administrator and Employee sign-ins and eight selected route readbacks completed. Finance Reports produced XLSX, PDF and CSV. Site Progress produced PDF and CSV. The downloads prove initiation and format. Existing business files were deleted from temporary browser storage. The expense import browser entry probe timed out. A valid workbook preview and commit remain Not Tested. Five isolated exports were checked by PDF text extraction, including frozen worker payroll, issued invoice, office payroll and approved certificate. Exact visual layout remains unverified. [Role readbacks](evidence/execution-resume-readback.json), [finance exports](evidence/execution-reports-exports.json), [site exports and import probe](evidence/execution-resume-additional.json), [PDF text evidence](evidence/execution-pdf-text.json).

Date: 2026-11-26. Baseline `2036dfdd20442c0122c1d9844ccbf5facb3ddae9`. Local browser target `http://localhost:5273`, API `http://localhost:5210`. User explicitly approved synthetic test writes. Only marked fictional worker records were deliberately created/deleted in the application; no real payroll, finance, leave or staff records were edited. Ledger report GETs may themselves synchronize persistent accounting records (SEC-05); their incidental database effects were not measured.

## Automated execution ledger

| Execution | Status | Exact outcome / scope | Evidence |
|---|---|---|---|
| `npm --prefix apps/web run lint` | Passed | TypeScript `tsc --noEmit`, exit 0. This is type checking, not a style/accessibility lint audit. | [log](evidence/web-typecheck.txt) |
| `npm --prefix apps/web run build` | Passed | Typecheck plus Vite production bundle, exit 0. Not API publish/deployment verification. | [log](evidence/web-build.txt) |
| `dotnet test apps/api.tests --filter 'FullyQualifiedName~HrPayroll.Api.Tests.Unit'` | Passed | 129 passed, 0 failed, 0 skipped; reported test duration 7s. Real SQL integration excluded. | [log](evidence/api-unit-tests.txt), [TRX](evidence/api-unit.trx) |
| Default frontend test command | Failed | 745 passed, 3 test timeouts, 17 worker errors; only 80 files completed (78 passed/2 failed), 748 recorded assertions. Duration 189.06s, exit 1. | [original log](evidence/web-tests.txt) |
| `npm --prefix apps/web run test -- --maxWorkers=2` | Passed | 97 files, 883 passed, 0 failed; duration 659.40s, exit 0. Preserves the same test code; original timeout cause remains a hypothesis. | [bounded log](evidence/web-tests-bounded.txt) |
| Initial full API Integration filter | Failed | Interrupted after repeated disposable DB creation/model-lock failures and other setup/SQL errors; 136 `Failed` lines at stop. Incomplete population, not a total or 136 proved product defects. Exit 1. | [original log](evidence/api-integration-tests.txt) |
| Focused `FinanceEndToEndScenarioTests` | Blocked | Runner records 1 failed/0 passed because disposable DB pre-login handshake timed out; scenario body not accepted. Cleanup also reports exception. | [log](evidence/api-finance-scenario.txt), [TRX](evidence/api-finance-scenario.trx) |
| Focused finance scenario retry | Passed | 1 passed, 0 failed, 17s; isolated SQL fixture. Reconciles a synthetic multi-step finance scenario, not actual customer cutover. | [log](evidence/api-finance-scenario-retry.txt), [TRX](evidence/api-finance-scenario-retry.trx) |
| Full Integration filter with serial xUnit collections | Passed | 1,355 passed, 0 failed, 0 skipped; reported duration 8m53s, exit0. Command adds `-- xUnit.ParallelizeTestCollections=false xUnit.MaxParallelThreads=1`. | [serial log](evidence/api-integration-serial.txt), [TRX](evidence/api-integration-serial.trx) |

The default web failure names are SiteProgressPage phone note editing and two WorkerFormDialog overtime-rate boundaries. They all ran in the later 883-test successful population. This supports a stable bounded verification path; it does not establish an original root cause or erase the failed run. Full SQL serial results are independent from the focused retry and must be assessed separately.

## Real browser coverage and limits

Playwright MCP was not exposed in this session; the provided CUA service timed out twice at initialization. Fallback used **Playwright 1.65.1 from the npm cache with installed Chrome**, in headless real-browser mode. Package installation was outside the repository. No project dependency, lockfile or application source was changed. Scripts are retained in evidence with credentials supplied only via process environment; no browser storage state, cookies, tokens or API bodies were saved.

The broad harness swept 32 fixed authenticated URLs at desktop 1440x1000, tablet 768x1024 and phone 390x844 for four supplied account labels: **384 navigation observations**. `/workers/:id` was not included in the broad sweep; synthetic API detail reads were tested separately. Login was visited in each session. Visits include access-denied pages, unlinked-account 404s, transient redirects and loading snapshots. They are **not 384 passed functional scenarios**. Original Supervisor sweep fell back to login in 95 visits and is unusable as authenticated coverage; focused role-confirmed follow-up supersedes it.

| Focused role check | Status | Executed scope | Evidence |
|---|---|---|---|
| Manager login + 22 module pages | Passed | Role from login response verified. Pages rendered with no page error, visible alert, loading marker or overflow at focused desktop width. Only navigation/render assertions. | [focused Manager](evidence/focused-Manager.json) |
| Manager form launch actions | Passed | 9 launches: expense, income, cheque, payee, partner, account, project and user dialogs (8); invoice opens inline editor rather than a dialog. No business saves during these launches. | [focused Manager](evidence/focused-Manager.json) |
| Supervisor own allowed workspace | Passed | Role verified; Workers, Attendance, Leave, Progress render; Dashboard and Finance display access denial. | [focused Supervisor](evidence/focused-Supervisor.json) |
| Linked Employee own workspace | Passed | Role and employee link/expense permission verified; My Attendance, My Leave, My Letters, My Profile, My Expenses render. Finance denied. | [focused Employee](evidence/focused-Employee.json) |
| Employee direct Workers URL | Failed | API returns 403 as required, but client displays a load error rather than consistent forbidden-page navigation. No unauthorized worker data was returned. | [focused Employee](evidence/focused-Employee.json), [API permission evidence](evidence/api-synthetic-results.json) |
| HR broad route sweep | Passed | Login and navigation collection completed; finance/progress restrictions and unlinked staff self-page errors included. Not full HR business acceptance or all-role permission proof. | [HR observations](evidence/browser-HR.json) |
| Administrator focused pages | Passed | Actual role verified; 22 selected module URLs rendered without denied/error/loading markers. No existing user/account changes. | [focused Administrator](evidence/focused-Administrator.json) |
| Viewer/Partner focused pages | Passed | Actual role verified; 20 selected module URLs render, Users and Settings show access denial. Ledger read side effects remain a separate source finding, not validated by render checks. | [focused Viewer](evidence/focused-Viewer.json) |

All four broad sweeps recorded zero uncaught `pageerror` events. This is narrower than zero console/network errors. `net::ERR_ABORTED` requests are recorded and often reflect React development effects/navigation cancellation; they are not automatically application failures. HR/Manager self-service 404 responses occur for unlinked accounts; Employee direct protected requests produce 403. Review the focused evidence before classifying any such response as a bug. A dedicated console/keyboard check is recorded in evidence/console-accessibility-results.json when finished.

## Synthetic lifecycle, contract and security checks

| ID | Scenario | Status | Observed result / evidence |
|---|---|---|---|
| LIVE-W01 | Blank worker submit | Passed | UI validation alert shown; no worker created. |
| LIVE-W02 | Create fictional worker in real UI | Passed | POST 201; fictional name/code only. |
| LIVE-W03 | Duplicate fictional worker code | Passed | API 400, duplicate rejected. |
| LIVE-W04 | Conflicting negative hourly rate with valid monthly salary | Failed | Original assertion expected 400, got 201. **Invalid test expectation**, not filed as a defect; monthly salary is authoritative. Follow-up below proves intended normalization. |
| LIVE-W05 | Read persisted fictional worker | Passed | GET 200, expected exact fictional code. |
| LIVE-W06 | Delete created worker and verify absence | Passed | DELETE 204, subsequent GET 404. |
| LIVE-C01 | Hourly-only negative rate | Passed | API 400 when monthlySalary is null. |
| LIVE-C02 | Salary-authoritative normalization | Passed | monthlySalary=2400 and conflicting hourlyRate=-1 yields stored hourlyRate=10 and 201. Matches WorkerService.cs:583-603. |
| LIVE-A-Supervisor | Read fictional worker as Supervisor | Passed | GET 200; synthetic passport field present; wage field redacted. Confirms SEC-02 exposure, not whether policy permits it. |
| LIVE-A-HR | Read fictional worker as HR | Passed | GET 200. Passport/pay visibility observed; intended field policy requires owner confirmation. |
| LIVE-A-Employee | Employee worker-detail boundary | Passed | GET 403; no worker body exposure. |
| LIVE-A-DELETE | Supervisor worker deletion boundary | Passed | DELETE 403 on fictional worker. |
| LIVE-CLEANUP / LIVE-OLD-CLEANUP | Remove new fixture and verify earlier two exact fictional codes absent | Passed | New DELETE 204/GET404; old exact codes absent from queried list. No blanket deletion. |
| LIVE-V01 | Supplier bill VAT explicitness | Failed | Fresh form already selects Standard Rated (VAT). No bill saved. |
| LIVE-V02 | Tax-options network failure | Failed | Browser intercept supplies synthetic 503 for `/api/finance/tax-types`; expense dialog has 0 VAT inputs and 0 alerts. No expense submitted; persisted tax error not claimed. |

Evidence: [original UI lifecycle](evidence/synthetic-results.json), [contract and role follow-up](evidence/api-synthetic-results.json), [synthetic worker screenshot](evidence/synthetic-worker-form.png), [bill default screenshot](evidence/bill-vat-default-redacted.png), [fault-injected expense screenshot](evidence/expense-tax-failure-redacted.png). Mocked 503 exercises frontend error handling only, not actual backend outage behavior.

## Responsive and accessibility execution

| ID | Scenario | Status | Observed result |
|---|---|---|---|
| LIVE-R01 | Workers phone page-level width | Failed | 390px viewport, document scroll width 521px. Escaping filter/selection controls recorded. |
| LIVE-R02 | Workers tablet page-level width | Failed | 768px viewport, document scroll width 1001px; table bounds extend outside viewport. |
| LIVE-R03 | Progress tablet page-level width | Failed | 768px viewport, document scroll width 1171px. |
| LIVE-K01 | Worker dialog focus/Tab/Escape | Passed | Initial focus inside dialog; 35 Tab presses retain focus; Escape closes. Evidence/console-accessibility-results.json. Focus-return and screen-reader behavior not asserted. |
| LIVE-AX01 | Full WCAG/assistive technology/contrast conformance | Not Tested | Source review plus input-name/keyboard smoke cannot establish conformance. |

Evidence: [layout geometry including offending element bounds](evidence/layout-results.json); permitted sign-in captures [desktop](evidence/login-desktop.png) and [phone](evidence/login-phone.png). Layout evidence stores geometry/classes, not employee text. No actual device camera/GPS or installed-PWA behavior was tested.

## Scenario-family disposition and remaining work

| QA family | Status for remaining unexecuted coverage | Boundary |
|---|---|---|
| QA-01 authentication | Not Tested | Four valid logins tested; lockout/reset/cross-tab/live expiry cases still outstanding |
| QA-02 permissions | Not Tested | Selected 26-check six-role matrix passed; ownership/medical/export and ledger GET database-diff cases remain outstanding |
| QA-03 directory | Not Tested | Core fictional lifecycle/duplicate/rate contract tested; full field/boundary/search/sort/paging/concurrency set outstanding |
| QA-04–10 attendance, leave, payroll, deductions, staff, letters | Not Tested | Source/component and SQL coverage does not replace complete real-device lifecycle acceptance; existing real records were not finalized/edited |
| QA-11 site progress | Failed | Tablet overflow reproduced; project/floor lifecycle, exports/locks/dirty navigation still require controlled fixtures |
| QA-12 invoices | Not Tested | Inline editor launch observed; full issue/payment/void/export lifecycle remains pending live execution |
| QA-13–18 finance | Not Tested | Focused synthetic SQL scenario and form/VAT checks executed; not a live acceptance of every financial state/report |
| QA-19 migration | Not Tested | Signed customer opening balance/parallel-period reconciliation not performed |
| QA-20 user/settings | Not Tested | Dialog/source scopes reviewed; live privileged lifecycle intentionally not exercised on existing accounts |
| QA-21 responsiveness | Failed | Concrete workers/progress overflow; route sweeps do not cover every dialog/state/content length |
| QA-22 accessibility | Not Tested | Limited keyboard/name checks; screen reader/contrast/zoom/full tab semantics pending |
| QA-23 PWA/push | Not Tested | Automated source/component coverage; no actual install/offline/push end-to-end journey |
| QA-24 operations/security | Not Tested | Local tests only; no deployment penetration test, TLS/headers/restore/retention certification |

This assessment delivers actionable evidence while keeping unfinished acceptance visible. Do not mark an entire module Passed because its route rendered or its code/test file exists. No total pass percentage is meaningful across source findings, harness errors, automated assertions and manual scenario families, so none is asserted.

## Dedicated console and control-name result

The focused Manager pass visited 27 operational module URLs and recorded **0 warning/error console messages, 0 failed network requests and 0 HTTP responses >=400** during that pass. Every scanned visible input/select/textarea had a native label or ARIA naming attribute (0 unlabeled controls found). Three worker-dialog keyboard assertions passed. Evidence: [structured results](evidence/console-accessibility-results.json), [run summary](evidence/console-accessibility-run.txt). This clean pass does not erase expected denied requests, cancelled development requests or failures in other runs, and the label heuristic is not a computed-accessible-name or conformance audit.

## Six-role API follow-up and dependency queries

All **26 selected permission/authentication assertions passed**: actual roles match all six accounts; Users GET permits only Administrator/Manager; deliberately invalid worker POST reaches validation only for those roles (400) and is denied to others (403); nonexistent negative-ID worker DELETE is 404 for management and 403 for other roles; anonymous/invalid-bearer worker reads are 401. No record is created by invalid input and no real ID is sent for deletion. This bounded matrix is not exhaustive endpoint/field/ownership coverage. [Matrix](evidence/api-role-matrix.json), [summary](evidence/api-role-matrix-run.txt).

Current advisory queries completed on 2026-11-26: npm root and web audit report 0 listed vulnerabilities, exit 0; .NET API vulnerable/transitive query against configured NuGet sources exits 0 with no vulnerable packages listed. [web JSON](evidence/dependency-web.json), [root JSON](evidence/dependency-root.json), [API JSON](evidence/dependency-api.json). These are advisory database results for installed/resolved dependencies, not proof of absence of vulnerabilities or a supply-chain audit.

## Final invoice-draft and suite result

**LIVE-D01 — Failed:** a new invoice editor containing a fictional description and notes closes immediately on Cancel, without native or custom confirmation; reopening contains empty fields. No invoice POST/PUT/DELETE occurred. This reproduces UX-04 / BUG-012 without changing an existing invoice. [Structured observation](evidence/invoice-draft-results.json), [run summary](evidence/invoice-draft-run.txt).

The serial SQL integration run completed successfully: **1,355 passed, 0 failed, 0 skipped**, exit 0. Together with the separate 129 unit tests, this is 1,484 distinct API assertions in the two namespace-filtered runs; the focused finance retry is already included in the integration population and must not be counted again. The 883 frontend assertions and 26 selected API-role assertions are separately scoped. Initial failed runs remain valid historical execution evidence. Passing these checks does not accept the unresolved live defects, source security findings, production configuration, all device workflows or accountant cutover.

**LIVE-P01 — Passed:** the dynamic worker-profile route was subsequently exercised using a new fictional worker at 1440/768/390 pixels. All four profile tabs were clicked at each width; no tab alerts or page-level overflow were observed. The exact fixture was removed (DELETE 204, subsequent GET 404). This fills the dynamic-route smoke gap in the broad sweep; it does not exercise all profile actions/history scenarios. [Profile results](evidence/profile-results.json), [run summary](evidence/profile-run.txt).

### Execution continuation: Users

Browser create/reset/deactivate/reactivate and API self/escalation/token checks executed on isolated synthetic accounts. Required-field errors use aria-invalid and visible messages; the initial role-alert-only probe was corrected. Results: {"Passed":6,"Failed":1}. Scenario IDs: EX-USR-01, EX-USR-02, EX-USR-03, EX-USR-04, EX-USR-05, EX-USR-06, EX-USR-07. See [live execution evidence](evidence/execution-live-results.json); earlier test runs remain separate.

### Execution continuation: Security/ledger

Before/ViewerGET/after quiescent SELECT probes show first read created30 ledger accounts, journals remain0 and AuditLogs unchanged5. Only account seeding is reproduced; no Viewer-controlled journal amount or arbitrary financial write is claimed. Results: {"Failed":1}. Scenario IDs: EX-SEC-01. See [live execution evidence](evidence/execution-live-results.json); earlier test runs remain separate.

### Execution continuation: Workers

Browser creation of site/office personnel, search/empty/edit/PDF and three-width layouts executed; duplicate/negative input and linked Employee login checked with API. Synthetic data only. Results: {"Passed":10,"Failed":2}. Scenario IDs: EX-WRK-01, EX-WRK-02, EX-WRK-03, EX-WRK-04, EX-WRK-05, EX-WRK-06, EX-WRK-07, EX-WRK-08, EX-WRK-09, EX-WRK-R1440, EX-WRK-R768, EX-WRK-R390. See [live execution evidence](evidence/execution-live-results.json); earlier test runs remain separate.

### Execution continuation: Attendance

Supervisor submit→Manager reject→Supervisor correct→Manager approve executed in browsers; exact82.22AED verified. Three API boundaries rejected. Worker attendance exports/payroll lock tested next. Results: {"Passed":5}. Cases: EX-ATT-01, EX-ATT-02, EX-ATT-03, EX-ATT-04, EX-ATT-05. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Worker leave

Browser request/upload/approval synchronized one sick-leave day to8hours/AED80. Invalid ranges/overlap rejected. Synthetic note downloadable by Supervisor and Viewer; policy acceptance remains a separate question. Results: {"Passed":3}. Cases: EX-LEV-01, EX-LEV-02, EX-LEV-03. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Deductions

Browser reason validation/save exercised. Real client-side Home navigation discards dirty amount/reason without native/custom confirmation; distinct from explicit Discard and saved-data loss. Results: {"Failed":1,"Passed":2}. Cases: EX-DED-01, EX-DED-02, EX-DED-03. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Worker payroll

Salary-policy arithmetic, browser finalization/PDF/frozen-rate behavior/reasoned reopen and API locks/revision/role/future checks executed. Initial792.22 and reopened872.22 independently reconciled. No real pay run touched. Results: {"Passed":8}. Cases: EX-PAY-01, EX-PAY-02, EX-PAY-03, EX-PAY-04, EX-PAY-05, EX-PAY-06, EX-PAY-07, EX-PAY-08. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Invoices

New draft→issue→PDF→partial bank payment completed in browser; subtotal200/VAT10/total210/paid50/balance160 reconciled. Dirty in-app navigation loss is now independently reproduced, not inferred from explicit Cancel. Duplicate issue and overpayment refused. Results: {"Failed":1,"Passed":6}. Cases: EX-INV-01, EX-INV-02, EX-INV-03, EX-INV-04, EX-INV-05, EX-INV-06, EX-INV-07. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Finance/entries

Receipt-backed105 gross/5VAT expense saved. Loaded catalog correctly blocks blank VAT; injected503 hides VAT and allows105/0VAT to persist. Fault fixture and extra setup fixture explicitly voided in isolated database. No claim of actual customer tax error. Results: {"Passed":4,"Failed":1}. Cases: EX-FIN-03, EX-FIN-04, EX-FIN-05, EX-FIN-06, EX-FIN-07. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Supplier bills

Accrued200net/10VAT/210gross; browser partial100 bank payment leaves110 payable. Overpayment and direct void after payment refused. VAT default is an observation pending default-policy decision. Results: {"Passed":3}. Cases: EX-BIL-01, EX-BIL-02, EX-BIL-03. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Finance/accounts

Bank1000 opening +invoice50 -expense105 -bill100 =845. Bank→cash100 transfer yields bank745/cash100 with unchanged845 total; same-account transfer rejected. Results: {"Passed":4}. Cases: EX-FIN-01, EX-FIN-02, EX-FIN-08, EX-FIN-09. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Finance/income

Browser income210/10VAT saved independently of invoice payments. Later ledger reconciliation must count invoice revenue once and cash receipt separately. Results: {"Passed":1}. Cases: EX-FIN-10. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Payees

Browser creation of reusable supplier with default expense category verified. No module search input exists; no search test pass is claimed. Results: {"Passed":1}. Cases: EX-PAYEE-01. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Partners

Browser partner setup +capital50 and return10 executed. Capital is separate from operating income/expense; net partner capital40 verified in response. Results: {"Passed":3}. Cases: EX-PARTNER-01, EX-PARTNER-02, EX-PARTNER-03. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Cheques

Browser issued post-dated40 commitment, corrected due date, handed over, cleared. Unlinked cheque changed no book cash balance; commitment cleared to0. Linked-cheque payment behavior is a separate remaining scenario. Results: {"Passed":4}. Cases: EX-CHK-01, EX-CHK-02, EX-CHK-03, EX-CHK-04. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Finance setup

Browser selected staff expense permission and synthetic monthly VAT period saved. Configuration is fictional and does not establish actual customer tax applicability. Results: {"Passed":2}. Cases: EX-SET-01, EX-SET-02. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Staff expenses

Employee browser submission→Manager browser approval completed; pending20 excluded from bank until approval, then995→975. Employee self-approval403. Own-list scope checked against isolated records. Results: {"Passed":3}. Cases: EX-EXP-01, EX-EXP-02, EX-EXP-03. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Petty cash

Browser custody account→fund40→employee spend10→manager approve→return30 completed. Final custody0 and company cash1065 independently reconciled; transfers themselves were not expenses. Results: {"Passed":4}. Cases: EX-PET-01, EX-PET-02, EX-PET-03, EX-PET-04. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: VAT

Monthly synthetic report matches output20/input15/net5 and UI warns about two intentionally unrecorded-VAT expenses30. CSV export executed. No real tax filing or compliance conclusion. Results: {"Passed":2}. Cases: EX-VAT-01, EX-VAT-02. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Ledger/books

Existing8 checks across18 journals pass. Independent accrual revenue400/expenses330/profit70; cash1065, AR160, AP110, assets1240 =liabilities130+equity1110. Source/payment reversals did not double-count. Manual and recurring journal lifecycle still to test. Results: {"Passed":3}. Cases: EX-LED-01, EX-LED-02, EX-LED-03. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Office attendance

Employee phone-sized synthetic-camera/GPS sign-in/out and HR missing-punch corrections executed. HR09:00→17:00 gives8hours; correction reason required. Physical hardware/liveness remains untested. Results: {"Passed":4}. Cases: EX-OFF-01, EX-OFF-02, EX-OFF-03, EX-OFF-04. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Office leave

Employee Nov27–30 request charges3 working days excludingSunday; Manager confirmation approval reflected27 remaining. Worker/calendar and office/working-day policies intentionally differ. Cross-engine routing checked next. Results: {"Passed":2}. Cases: EX-OLEV-01, EX-OLEV-02. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Worker leave

Additional category probe: office employee is offered by worker-leave form but API correctly rejects it400 Select an active worker. This is misleading picker/error UX, not duplicate leave-data acceptance. Screenshot retained. Results: {"Passed":4,"Failed":1}. Cases: EX-LEV-01, EX-LEV-02, EX-LEV-03, EX-LEV-04, EX-LEV-05. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Office payroll

HR reviewed salary3000/net3000 under disabled absent/late deductions and exportedPDF. No office approval/finalization workflow was observed; worker snapshot approval must not be credited to staff payroll. Results: {"Passed":2}. Cases: EX-OPAY-01, EX-OPAY-02. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Letters

Employee request→Manager preparation→submit→approve/reference→Employee PDF download executed. HR office-preparation restriction and preapproval409 confirmed. Manager must switch from default Awaiting approval to All to find office Requested work; existing inbox extension is preferable to a replacement queue. Results: {"Passed":5,"Failed":1}. Cases: EX-LET-01, EX-LET-02, EX-LET-03, EX-LET-04, EX-LET-05, EX-LET-06. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Authentication

All six synthetic roles have now logged in through the real browser; original six supplied accounts were not modified. Results: {"Passed":6}. Cases: EX-AUTH-Supervisor, EX-AUTH-Manager, EX-AUTH-Administrator, EX-AUTH-Employee, EX-AUTH-HR, EX-AUTH-Viewer. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Viewer permissions

Read-only journal controls and directPOST403 verified. Separate warm Books visit changed neither34 accounts,18 journals,42 lines nor98 audit rows. First cold GET seeding remains reproduced; not every read writes. Results: {"Passed":2}. Cases: EX-VIEW-01, EX-VIEW-02. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Manual journals

Browser unbalanced guard, balanced30 prepaid/expense reclassification, reasoned reversal and duplicate409 executed. Prior70 profit restored. Existing journal invariants/reversal chain are working features, not proposed additions. Results: {"Failed":1,"Passed":2}. Cases: EX-JNL-01, EX-JNL-02, EX-JNL-03. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Recurring journals

Browser template5 created, dueNovember posts1, retryAPIposts0, stoppreventsDecember whilepostedmonthretained. Profit70→75 dueexplicitnoncashreclassification; this is not duplicate revenue. Results: {"Passed":3}. Cases: EX-REC-01, EX-REC-02, EX-REC-03. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Year end

Synthetic2025 net0 manual fixture: browser close succeeded and locked12months; current2026close409; Managerreopen403; Adminreasonedreopen200 leaves12locksintact. Originaldata/environment untouched. Results: {"Passed":3}. Cases: EX-YEAR-01, EX-YEAR-02, EX-YEAR-03. [Live evidence](evidence/execution-live-results.json).

### Execution continuation: Site progress

Browser created project/floor, persisted100% handover, locked floor and searched. Supervisor locked edit denial and three viewport screenshots captured; no labor-cost linkage inferred from progress KPIs. Results: {"Passed":3}. Cases: EX-SITE-01, EX-SITE-02, EX-SITE-03. [Live evidence](evidence/execution-live-results.json).
