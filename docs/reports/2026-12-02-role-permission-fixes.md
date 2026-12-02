# Role and permission fixes — 2 December 2026

## Behavior

- The role editor now offers My Expenses and the other self-service pages under **On phones**. These options control the phone menu and phone page availability; each account still needs its own employee/expense-submission eligibility. Finance Expenses and My Expenses remain independent.
- Hidden self-service settings survive subsequent role edits. To address the client's screenshot, untick **My Expenses** in that HR role's **On phones** settings and save. Hiding Finance Expenses alone intentionally does not hide My Expenses.
- Active sessions refresh account access after local access changes or forbidden requests, when returning to the app, and every 30 seconds while visible. Changes on another device therefore need no sign-out. The API enforces permissions immediately. Refreshes do not hold up completed saves; an overlapping old read cannot overwrite a newer invalidation.
- Payroll and staff payroll require salary visibility. The role editor shows that dependency, and turning salary visibility off removes dependent payroll access. Older inconsistent roles cannot use payroll, exports, payslips or the dashboard to bypass the missing salary permission. No additional salary permissions are silently granted during authentication.
- Payroll PDF export is offered only to users with the export permission; the API continues enforcing it independently.
- User managers cannot assign, reset, deactivate or delete Administrator or Manager accounts, or assign or delete Employee accounts, through generic user management, regardless of stale delegation flags. The one exception: they can reset the password of, deactivate and reactivate Employee logins, but cannot change their role or delete them. Creating and linking Employee logins stays with worker records. Managers can still trim their own role's permissions.

## Deployment

The change is local and has not been deployed to the client's server. Deploy both API and web assets through the normal release process. Migration `20261202060531_ProtectRoleDelegation` clears delegation flags for Administrator, Manager and Employee; it has been applied to the local development database. Deployments with startup migration disabled must apply it explicitly. The migration's rollback intentionally keeps the safer flag values.

Existing custom roles that selected payroll but omitted salary visibility must be reviewed by the Administrator: retain salary access explicitly, or leave payroll unavailable. Phone settings preserve desktop permissions.

## Verification

Regression tests cover role-editor save behavior, export visibility, account eligibility, refresh triggers, stale-refresh races, payroll dependencies, legacy role enforcement, and stale delegation flags. Production web build and live local browser/API checks passed. Temporary QA accounts and roles were removed.

Run:

```powershell
dotnet test apps/api.tests
npm --prefix apps/web run test -- --maxWorkers=6
npm --prefix apps/web run build
```

Full-suite validation passed with 1,565 API tests and 951 web tests. After adding the final legacy-role edit/template guard, the affected suites passed again with 74 API tests and 137 web tests, and the production web build passed. The final legacy guard also verifies that an explicitly selected Payroll page includes salary visibility, while metadata-only edits cannot restore it.
