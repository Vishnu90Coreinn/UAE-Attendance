# Regression test plan

Run after an approved implementation; no implementation is included in this audit.

| Change or risk | Minimum regression and invariant | Layer |
|---|---|---|
| Permission/DTO changes SEC-01/02 | Supervisor receives operational fields only, cannot read unrelated medical note; HR/manager approved access and Employee own access remain | API six-role matrix + real browser |
| Ledger synchronization SEC-05 | GET/HEAD before/after database checks show zero writes; explicit sync records actor; failure/retry cannot duplicate or unbalance journal; locks retain history | SQL integration + audit-log assertion |
| Session/password/push SEC-03/04/07 | Revoke session; reset invalidates token; change-password throttles; safe push provider accepted, forbidden destination rejected with no egress | Security integration/controlled network |
| Draft protection UX | Edit attendance/deductions/invoice/progress, internal navigation and reload prompt; cancel retains; save clears; cross-tab conflict is explicit | Component + real Chrome |
| VAT choice/error recovery | Failed/empty VAT lookup disables taxable submit and offers retry; explicit no-VAT valid; supplier bill default visible and confirmed | Component + API + accountant vectors |
| Payroll bridge | Attendance approved amounts equal payslip/finalized snapshot/ledger; reopen reason traceable; no double post after retry; later rate changes frozen | Shared calculation vectors + SQL workflow |
| Finance cutover | Signed trial balance line-by-line equality; opening equity zero; receivables/payables agree; old payments/cheques not duplicated; lock only after approval | Synthetic rehearsal + accountant witness |
| Responsive navigation | Role landing and all 34 routes at 390/768/1440 widths; no inaccessible actions; dialogs keyboard-operable | Real browser, six roles |
| Project profitability | Allocation totals conserve hours/cost/revenue; unallocated visible; correction/reopen propagates exactly once; unauthorized project hidden | SQL + report exports |
| Release/PWA | Production web build and API publish, health through ingress, cache upgrade, offline message, rollback and restore | Build/deployment rehearsal |

Before each run preserve commit, runtime version, timezone, fixture IDs, command, exit code, screenshots with synthetic content, test totals and unresolved issues. Do not overwrite failing evidence. Existing API unit suite and bounded frontend suite are baseline gates; extend assertions only where the changed behavior adds a meaningful risk.

High-priority manual scenarios: missing punch on payday, leave approval after attendance entry, payment retry on weak connection, two managers finalizing one month, invoice payment dated before cutover, failed receipt upload before approval, expired session with dirty form, Viewer opening Books. Validate totals in UI, export and source records, not only toast text.
