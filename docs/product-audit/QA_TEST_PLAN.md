# QA test plan

Date: 2026-11-26. Target: approved localhost test environment. Use fictional employees, medical images, receipts, clients and bank references; no changes to existing business data. Stable scenario IDs below are the cross-document contract. Status is maintained in QA_TEST_RESULTS.md. Each scenario family must be expanded into concrete cases before sign-off; route smoke coverage is not lifecycle coverage.

## Test layers and decision rules

- Source review locates intended behavior, guards and transaction boundaries; it cannot pass a business scenario.
- Existing unit and browser-component tests validate their assertions only. jsdom is not a real browser and cannot prove responsive layout, camera, downloads or navigation integration.
- SQL integration tests use unique disposable databases, real migrations, Testing configuration and synthetic fixtures. Do not direct them to the application database.
- Real Chrome: desktop 1440x1000, tablet 768x1024, phone 390x844. Exercise keyboard and reduced motion separately. Timezone cases use UAE business time, not the host's time.
- Passed = executed assertions satisfied; Failed = executed assertion failed; Blocked = prerequisite prevented execution; Not Tested = no execution. Preserve infrastructure errors distinctly from product defects.

## Module scenarios

| ID | Module | Positive workflow | Negative / boundary / realistic cases |
|---|---|---|---|
| QA-01 | Authentication | Each supplied role signs in, reload retains session, logout returns to login | Unknown user; invalid password; five attempts/lockout on disposable account; expired/reset token; safe return path; cross-tab logout |
| QA-02 | Permission boundary | Direct routes and API actions match 6-role matrix | Unrelated Employee IDs; Supervisor medical attachment; HR finance; Manager admin assignment; Viewer POST and GET side effects |
| QA-03 | Worker directory | Add fictional worker, edit, search, filter, profile, export, deactivate | Duplicate ID, invalid bank/identity input, long Unicode names, rate 0/negative/max/decimal, no search results, paging boundary, concurrent edit |
| QA-04 | Worker attendance | Record Present/Absent, save day, approve, correct/reject/resubmit, export | Missing versus Absent; 0/24/>24 total hours; 2/3 decimals; future UAE date; paid leave overlap; duplicate save; locked payroll; dirty navigation |
| QA-05 | Worker leave | Request with synthetic note, approve, balance and attendance synchronization | Overlap, end before start, leap date, exhausted entitlement, reject/delete reversal, forbidden attachment reads |
| QA-06 | Worker payroll | Reconcile components, deductions, finalize, PDF snapshot, reasoned reopen | Rate change after finalize; future month; approval pending; two concurrent finalizers; unsupported PDF characters; decimal rounding; empty month |
| QA-07 | Deductions | Add/edit fictional deduction, verify payslip amount and type | Negative/overpay amount policy, finalized month, deleted type, duplicate save, internal navigation with dirty edits |
| QA-08 | Office attendance | Employee punch, selfie/location, HR review/manual correction | Denied GPS/camera, low accuracy, outside office, missing/duplicate punch, overnight/day boundary, unrelated employee selfie, device time spoof |
| QA-09 | Office leave/payroll | Linked staff request/decision, holidays and salary calculation | Unlinked login; partial day; join/leave midmonth; missing punches; overlapping leave; worker-vs-staff policy distinction |
| QA-10 | Letters | Employee request, HR prepare, manager return/approve, employee download | Wrong owner; blank/long/Arabic text; signature/template missing; reissue history; stale approval/version |
| QA-11 | Site progress | Synthetic project, floors, dated note, floor update/lock, CSV/PDF | Invalid area/unit, duplicate floor, stale edits, internal navigation dirty state, HR denial, unlocked changes by Supervisor |
| QA-12 | Invoices | Synthetic client/draft, lines/VAT totals, issue, payment, PDF, void | Duplicate number; long item text; partial/excess payment; repeat payment; issue conflict; dirty editor navigation; ledger amount matches |
| QA-13 | Expenses/income | Receipt/split entry, submit/approve/reject, reports, reversal | Missing VAT lookup; invalid attachment/path/type/size; wrong account; pending excluded; retry duplicate; locked period; correction history |
| QA-14 | Bills/payees | Supplier bill, partial/final payment, payable reconciliation | Default VAT unnoticed; duplicate supplier reference; overpayment; void paid bill; missing payee/account |
| QA-15 | Accounts/petty cash | Transfer, custodian spending/settlement, account statement | Same source/destination; insufficient policy; cash vs cheque balance; staff ownership; duplicate settlement |
| QA-16 | Cheques/partners | Issue/receive, due/clear/bounce/cancel, capital/drawings | Duplicate serial; missing bank; pre-cutover outstanding cheque; linked-entry double count; future commitment |
| QA-17 | VAT | Configure assigned period, category mapping, review/export, settlement | Quarter/month mismatch, reverse charge, zero/exempt/unregistered, locked changes, unsupported statutory assumptions |
| QA-18 | Ledger/books | Source-to-journal drill-through, trial balance, P&L/balance sheet, recurring/year close | Debit-credit equality; control account mismatch; mapping change; historical read side effects; retry sync; locked year; opening equity nonzero |
| QA-19 | Migration | Import synthetic Daftra-shaped opening data, validate preview, reconcile, rollback rehearsal | Duplicate import; malformed rows; dates before cutover; existing invoices/payments double count; missing attachments; signed TB mismatch |
| QA-20 | Users/settings | Manager administers permitted roles and settings | Last admin/self deletion; elevated role grant; stale token after reset; invalid company config; Viewer direct API writes |
| QA-21 | Navigation/UX | Each accessible route at 3 widths, filters/back/refresh, dialog focus | Horizontal overflow; offscreen controls; long lists/names; empty/error/loading states; saved toast vs actual persistence |
| QA-22 | Accessibility | Keyboard-only path, dialog focus/return, field errors, table headings | Tab widgets arrow navigation, screen-reader names, contrast, 200% zoom, reduced motion, touch targets |
| QA-23 | PWA/push | Install/offline fallback, subscription on/off, relevant notification | Offline save honesty; denied permission; stale subscription; arbitrary push endpoint in isolated network only |
| QA-24 | Operations/security | Health, correlation, sanitized errors, backup restore rehearsal | DB outage; receipt-store unavailable; disk full; proxy spoofing test; headers/TLS; retention execution; dependency advisories |

## Entry/exit gates

Entry: confirmed test URL, authorized accounts, recoverable database/files snapshot for destructive lifecycle tests, traceable synthetic fixtures. Exit: zero unresolved Critical/High release-blocking defects, accountant reconciliation signed, six-role negative API matrix executed, representative phone workflows and exports verified, restore proven, all remaining Blocked/Not Tested cases explicitly accepted. A large test count alone does not meet these gates.
