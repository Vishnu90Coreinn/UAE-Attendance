# Audit progress and resume contract

## Execution continuation — 26 November 2026

Resume checkpoint, 27 November. The original approved localhost app was restarted and reported service and database OK. Administrator and Employee authenticated and eight routes were read back. Finance Reports and Site Progress downloads were exercised. The original isolated write-test service is stopped and the uniquely named database has been retained. The browser recheck used the original approved app for selected reads and downloads. [Consolidated results](QA_TEST_RESULTS.md), [competitor research](COMPETITOR_RESEARCH.md), [roadmap](PRODUCT_ROADMAP.md).

Artifact validation on 27 November exited zero. It found all 16 documents, zero broken local Markdown links, zero supplied test credential or signing-key matches in scanned text artifacts, and zero tracked file changes. The validator retains the original audit date as its baseline label. [Validation output](evidence/audit-validation.json).

Remaining acceptance work includes valid workbook import preview/commit, linked cheque reconciliation, an isolated month-lock write/reopen journey, remaining dialogs and boundary combinations, full accessibility and actual-device checks, deployment restore and cutover reconciliation. The expense-import entry probe timed out on the restarted app. Unresolved raw journal and reactivation outcomes remain in the case ledger. Customer cutover and bank output validation need representative extracts, the account mapping and acceptance from the owner/accountant. Resume synthetic writes only after bringing back an isolated database or pairing a fresh synthetic database with the documented fixture sequence.

This section supersedes earlier completion wording where coverage was only source or route smoke. Existing reports are being corrected in place; no second assessment is being created. Independent reviewer: `independent_audit_review`, separate from the original authors.

### Execution checklist

- [x] Confirm unchanged source baseline and preserve original evidence; HEAD remains2036dfdd20442c0122c1d9844ccbf5facb3ddae9, no tracked application changes.
- [x] Reconcile report provenance: source inventory/security candidates are S; browser observations are B only for the named scenario/role/viewport; external competitor docs are E but marketing is not exercised functionality; scores/estimates/target-market assumptions are J. Independent reviewer is checking all16 documents for unsupported conclusions.
- [x] Verify local tools by execution: Node24.14.0, npm11.9.0, .NET10.0.300, external Playwright1.65.1, installed Chrome158.0.8127.38; real login page opened. Web search and fetch retrieved official Zoho/Playwright sources; one Odoo fetch timed out, which is a source-specific failure.
- [x] Confirm original test app at localhost5273/API5210; all six credentials and synthetic-write permission persist from this chat. Do not request them again unless a login actually fails.
- [x] Start unchanged binaries against the isolated LocalDB `HrPayroll_AuditExec_20261126_mwxki4kz` at API5211/web5274. The SQL probe recorded 50 migrations and checked the database name before measurements.
- [ ] Authentication/user administration: six roles, account creation/reset/deactivation, current-token behavior, last-admin/self safeguards using synthetic accounts only.
- [ ] Worker HR: directory CRUD/search/filter/sort/profile, duplicate/invalid fields, worker leave request/attachment/decision and balance/attendance synchronization.
- [ ] Worker pay: supervisor attendance submit/reject/resubmit/approve, hours/date boundaries, deductions, payroll totals/finalize/locked write/PDF/reopen. Preserve actual expected calculations.
- [ ] Office self-service: linked synthetic employee punch/camera/location denial/recovery, own leave/letters/profile, HR review and office payroll; distinguish browser-emulated devices from real hardware.
- [ ] Documents/site: client/invoice draft/issue/payment/void/PDF, dirty route navigation separately from explicit Cancel; project/floor/progress/lock/export and letters approval/download.
- [ ] Finance operations: expenses/income/receipts/splits/staff approval, bills/payment, transfers/petty cash, cheques/partners, filters/sorting/pagination and malformed requests; verify resulting totals, not toasts alone.
- [ ] Accounting: VAT settings/report, books/journals/recurring/locks/reversals/year-close and source reconciliation. Measure Viewer ledger GET database side effects rather than infer them from a call graph.
- [ ] Capture actual screenshots, console/network failures, desktop/tablet/phone state and executable scenario evidence after each module; update QA_TEST_RESULTS, BUG_REGISTER and UI_UX_AUDIT incrementally.
- [x] Research five documented workflows and seven competitors in total. Record an anonymous read-only Zoho demo, lead-gated demonstrations and the earlier Odoo trial access barrier. See [competitor research](COMPETITOR_RESEARCH.md).
- [ ] Validate each candidate missing feature against current code and actual menus/actions/exports. WPS flag, invoice PDF, project progress and development quotations are not substitutes for SIF, operational e-invoicing, project costing or quote conversion.
- [x] Apply the independent review. Credit the existing ledger and queues, narrow the ledger evidence to the measured behavior, exclude durable drafts from basic navigation guards, and defer project allocation until the data and case are established.
- [x] Publish an evidence-ranked [top ten](PRODUCT_ROADMAP.md) with dependencies and acceptance criteria. See the [feature cards](FEATURE_RECOMMENDATIONS.md) for estimates and their confidence.
- [ ] Verify fixture cleanup/isolation, final source diff, credentials/token absence, local links and all revised result totals; summarize actual coverage and remaining blockers.

### Tool readiness and exact MCP configuration

Playwright MCP tools are **not exposed in this session**. Browser execution is available through the installed Playwright library and Chrome, so it is not blocked by the connector. If the MCP interface itself is required, the locally verified Codex CLI syntax is:

```powershell
codex mcp add playwright -- npx -y @playwright/mcp@latest --browser chrome
codex mcp list
```

Reconnect/restart the client session to expose the newly configured server and verify that its browser tools appear. No global MCP configuration was changed by this audit. Microsoft documents the stdio server and Codex configuration at https://github.com/microsoft/playwright-mcp; `codex mcp add --help` was executed locally to verify the command separator. Node20+ is required by that server; this host has24.14.0. Web search/fetch need no setup in this session. A specific vendor site's timeout/authentication/terms barrier will be recorded rather than bypassed.

### Evidence review corrections to apply

Route render counts and passing component/API suites do not establish full browser lifecycle acceptance. Previous candidate gaps were deliberately Unable to verify, not established Missing features. Scores and person-day ranges were estimates without measured team velocity. A preselected bill VAT value is a verified observation, but defect severity depends on intended default policy; explicit invoice Cancel losing unsaved input is distinct from accidental route-navigation loss. Existing Journal.Revision and source/revision uniqueness must not be recommended as wholly new architecture. These items are under independent review and must be resolved before the final top10.

Audit date: 2026-11-26 (Asia/Calcutta). Baseline commit: `2036dfdd20442c0122c1d9844ccbf5facb3ddae9`. Documentation-only assessment; recommendations are not implementation approval.

## Scope and authorization

Target: single-company UAE glass/aluminium contractor operations, covering worker HR, office staff self-service, payroll, documents, site progress, invoices and finance/accounting. Source: current checkout, not historical `.claude/worktrees`. Preserve all pre-existing untracked documents and scripts. No root AGENTS.md or CLAUDE.md found. README and handover are historical context, not current feature acceptance.

User confirmed `http://localhost:5273` and API `http://localhost:5210`, supplied six private role accounts (the final Administrator/Viewer accounts during follow-up), and explicitly approved synthetic writes in the test environment. Credentials remain outside audit artifacts. Synthetic writes never authorize edits to existing business records or real payroll finalization.

## Phase status

| Phase | Status | Evidence / remaining work |
|---|---|---|
| 1 discovery | Source inventory complete | 34 concrete routes, 27 controllers, 233 HTTP action declarations, 51 DbSets; deployed parity unproven |
| 2 live exploration | Targeted exploration complete; exhaustive acceptance partial | Local Playwright/Chrome fallback; all six roles checked, major routes/forms sampled; remaining states/dialogs/devices explicit in QA results |
| 3 QA | Executed suite and targeted scenarios complete; manual backlog explicit | 129 unit, 1355 serial SQL integration, 883 frontend, 26 selected role assertions pass; live defects remain open |
| 4 competitors | Public-source review complete | Seven alternatives, source register with evidence classes; no trials accessed |
| 5 gap analysis | Provisional | Source and runtime confidence separated; missing features require targeted runtime confirmation |
| 6 innovation | Proposed | Data feasibility and discovery gates in recommendation cards |
| 7 UX | Source assessment complete; runtime partial | Historical review fixes distinguished from current findings |
| 8 feasibility/prioritization | Proposed | Directional estimates, explicit dependencies and acceptance tests |
| 9 documentation | Delivered | All 16 requested reports and evidence exist; local links/credential-value scan/tracked-file checks recorded in evidence/audit-validation.json |

## Execution log

- Repository began with unrelated untracked files; none were removed or changed.
- Initial documented dev ports were stopped. Port 5000 belonged to TimeSheet and was not used. Started this repository with `npm run dev`; Vite and API became available on confirmed ports.
- API startup uses its configured Development initialization; no application configuration or migrations were edited.
- API unit filter passed 129 tests; TypeScript check passed.
- Default frontend run: 745 passed, 3 timed out, 17 worker errors; bounded rerun passed 883 tests/97 files. Resource explanation remains a hypothesis.
- Integration harness inspected: Testing environment, unique `HrPayroll_Test_<guid>` database creation/drop, configuration override; integration run isolated from application database.
- Source security findings SEC-01 through SEC-08 recorded; no exploit attempted.
- SQL concurrent run stopped after 136 recorded failure lines, focused attempt hit handshake failure, focused retry passed, final full serial integration passed 1355 tests in 8m53s. Preserve every run; no application/harness source changes were made.
- Real browser broad observations: 4 account labels x32 routes x3 widths =384, including denied/error/loading/redirect snapshots; original Supervisor run unreliable. Focused Manager22, Supervisor6, Employee7, Administrator22 and Viewer22 page checks supplement them. Selected six-role API matrix passed26 assertions.
- Synthetic worker lifecycle and contract/authorization checks passed; exact marked fixtures cleaned. Initial LIVE-W04 expectation invalid because monthly salary is authoritative; corrected contract checks pass. No negative-rate defect filed.
- Bill VAT default, tax-options503 hidden VAT, invoice dirty Cancel loss and Workers/Progress overflow reproduced. Screenshots use synthetic/redacted content. No financial business entry was saved for these checks.
- Manager27-page console pass clean; worker-dialog keyboard checks pass. npm and NuGet advisory queries list no vulnerabilities as of audit date, without implying security certification.
- `npm run dev` was started for this audit and left available at the approved ports. All Playwright browser contexts closed. Interrupted SQL fixtures may leave disposable test databases; no unsafe broad cleanup attempted.

## Resume without repetition

1. Read this file, QA_TEST_RESULTS.md and evidence/browser-*.json before repeating any test. Verify current HEAD and working tree against baseline.
2. Check localhost services and current process ownership. Do not start a second API over an existing instance.
3. Preserve successful bounded frontend/serial integration results and original failures; repeat suites only after changes, new failures or justified new scope.
4. Complete accessible role dialogs and synthetic lifecycle scenarios; use distinct `AUDIT-20261126-*` records. Capture only fictional records or redacted screenshots. Never persist tokens, credentials, session files or real personnel response bodies.
5. All six roles have selected live evidence; extend the remaining field/document/ownership/export/GET-side-effect matrix using private accounts without recording credentials.
6. Runtime-check candidate gaps (WPS/SIF, end-of-service, project costing, Arabic output) before changing their provisional classification to Missing.
7. Complete accessibility contrast/assistive technology/device behavior beyond the recorded keyboard/name/console checks; route smoke checks alone do not close those scenarios.
8. Update roadmap only after accountant/user validation. No application code implementation, release or migration cutover is authorized by this audit.

## Evidence conventions

Source-verified means a code path exists, not that deployment behavior passed. Runtime observed means executed with the specific role/viewport; it does not imply all controls or data cases work. Public vendor documentation describes capability but is not an exercised competitor test. Customer anecdotes are not representative failure statistics. All financial/legal readiness is conditional on appropriate accountant/regulatory review; no compliance certification is asserted.

- Execution checkpoint Users: {"Passed":6,"Failed":1}. Browser create/reset/deactivate/reactivate and API self/escalation/token checks executed on isolated synthetic accounts. Required-field errors use aria-invalid and visible messages; the initial role-alert-only probe was corrected. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Security/ledger: {"Failed":1}. Before/ViewerGET/after quiescent SELECT probes show first read created30 ledger accounts, journals remain0 and AuditLogs unchanged5. Only account seeding is reproduced; no Viewer-controlled journal amount or arbitrary financial write is claimed. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Workers: {"Passed":10,"Failed":2}. Browser creation of site/office personnel, search/empty/edit/PDF and three-width layouts executed; duplicate/negative input and linked Employee login checked with API. Synthetic data only. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Attendance: {"Passed":5}. Supervisor submit→Manager reject→Supervisor correct→Manager approve executed in browsers; exact82.22AED verified. Three API boundaries rejected. Worker attendance exports/payroll lock tested next. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Worker leave: {"Passed":3}. Browser request/upload/approval synchronized one sick-leave day to8hours/AED80. Invalid ranges/overlap rejected. Synthetic note downloadable by Supervisor and Viewer; policy acceptance remains a separate question. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Deductions: {"Failed":1,"Passed":2}. Browser reason validation/save exercised. Real client-side Home navigation discards dirty amount/reason without native/custom confirmation; distinct from explicit Discard and saved-data loss. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Worker payroll: {"Passed":8}. Salary-policy arithmetic, browser finalization/PDF/frozen-rate behavior/reasoned reopen and API locks/revision/role/future checks executed. Initial792.22 and reopened872.22 independently reconciled. No real pay run touched. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Invoices: {"Failed":1,"Passed":6}. New draft→issue→PDF→partial bank payment completed in browser; subtotal200/VAT10/total210/paid50/balance160 reconciled. Dirty in-app navigation loss is now independently reproduced, not inferred from explicit Cancel. Duplicate issue and overpayment refused. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Finance/entries: {"Passed":4,"Failed":1}. Receipt-backed105 gross/5VAT expense saved. Loaded catalog correctly blocks blank VAT; injected503 hides VAT and allows105/0VAT to persist. Fault fixture and extra setup fixture explicitly voided in isolated database. No claim of actual customer tax error. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Supplier bills: {"Passed":3}. Accrued200net/10VAT/210gross; browser partial100 bank payment leaves110 payable. Overpayment and direct void after payment refused. VAT default is an observation pending default-policy decision. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Finance/accounts: {"Passed":4}. Bank1000 opening +invoice50 -expense105 -bill100 =845. Bank→cash100 transfer yields bank745/cash100 with unchanged845 total; same-account transfer rejected. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Finance/income: {"Passed":1}. Browser income210/10VAT saved independently of invoice payments. Later ledger reconciliation must count invoice revenue once and cash receipt separately. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Payees: {"Passed":1}. Browser creation of reusable supplier with default expense category verified. No module search input exists; no search test pass is claimed. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Partners: {"Passed":3}. Browser partner setup +capital50 and return10 executed. Capital is separate from operating income/expense; net partner capital40 verified in response. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Cheques: {"Passed":4}. Browser issued post-dated40 commitment, corrected due date, handed over, cleared. Unlinked cheque changed no book cash balance; commitment cleared to0. Linked-cheque payment behavior is a separate remaining scenario. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Finance setup: {"Passed":2}. Browser selected staff expense permission and synthetic monthly VAT period saved. Configuration is fictional and does not establish actual customer tax applicability. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Staff expenses: {"Passed":3}. Employee browser submission→Manager browser approval completed; pending20 excluded from bank until approval, then995→975. Employee self-approval403. Own-list scope checked against isolated records. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Petty cash: {"Passed":4}. Browser custody account→fund40→employee spend10→manager approve→return30 completed. Final custody0 and company cash1065 independently reconciled; transfers themselves were not expenses. Evidence: evidence/execution-live-results.json.

- Execution checkpoint VAT: {"Passed":2}. Monthly synthetic report matches output20/input15/net5 and UI warns about two intentionally unrecorded-VAT expenses30. CSV export executed. No real tax filing or compliance conclusion. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Ledger/books: {"Passed":3}. Existing8 checks across18 journals pass. Independent accrual revenue400/expenses330/profit70; cash1065, AR160, AP110, assets1240 =liabilities130+equity1110. Source/payment reversals did not double-count. Manual and recurring journal lifecycle still to test. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Office attendance: {"Passed":4}. Employee phone-sized synthetic-camera/GPS sign-in/out and HR missing-punch corrections executed. HR09:00→17:00 gives8hours; correction reason required. Physical hardware/liveness remains untested. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Office leave: {"Passed":2}. Employee Nov27–30 request charges3 working days excludingSunday; Manager confirmation approval reflected27 remaining. Worker/calendar and office/working-day policies intentionally differ. Cross-engine routing checked next. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Worker leave: {"Passed":4,"Failed":1}. Additional category probe: office employee is offered by worker-leave form but API correctly rejects it400 Select an active worker. This is misleading picker/error UX, not duplicate leave-data acceptance. Screenshot retained. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Office payroll: {"Passed":2}. HR reviewed salary3000/net3000 under disabled absent/late deductions and exportedPDF. No office approval/finalization workflow was observed; worker snapshot approval must not be credited to staff payroll. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Letters: {"Passed":5,"Failed":1}. Employee request→Manager preparation→submit→approve/reference→Employee PDF download executed. HR office-preparation restriction and preapproval409 confirmed. Manager must switch from default Awaiting approval to All to find office Requested work; existing inbox extension is preferable to a replacement queue. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Authentication: {"Passed":6}. All six synthetic roles have now logged in through the real browser; original six supplied accounts were not modified. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Viewer permissions: {"Passed":2}. Read-only journal controls and directPOST403 verified. Separate warm Books visit changed neither34 accounts,18 journals,42 lines nor98 audit rows. First cold GET seeding remains reproduced; not every read writes. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Manual journals: {"Failed":1,"Passed":2}. Browser unbalanced guard, balanced30 prepaid/expense reclassification, reasoned reversal and duplicate409 executed. Prior70 profit restored. Existing journal invariants/reversal chain are working features, not proposed additions. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Recurring journals: {"Passed":3}. Browser template5 created, dueNovember posts1, retryAPIposts0, stoppreventsDecember whilepostedmonthretained. Profit70→75 dueexplicitnoncashreclassification; this is not duplicate revenue. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Year end: {"Passed":3}. Synthetic2025 net0 manual fixture: browser close succeeded and locked12months; current2026close409; Managerreopen403; Adminreasonedreopen200 leaves12locksintact. Originaldata/environment untouched. Evidence: evidence/execution-live-results.json.

- Execution checkpoint Site progress: {"Passed":3}. Browser created project/floor, persisted100% handover, locked floor and searched. Supervisor locked edit denial and three viewport screenshots captured; no labor-cost linkage inferred from progress KPIs. Evidence: evidence/execution-live-results.json.
