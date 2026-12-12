# Role and permission fixes

Approved scope: the user requested fixes for all findings from the local review and the client's My Expenses screenshot.

1. Add regression tests before implementation: payroll dependencies and legacy permission enforcement; protected-role assignment despite stale flags; RoleEditor self-service visibility and saved hidden keys; export visibility; active-session access refresh.
2. Require salary visibility for payroll and staff payroll through the permission catalogue. Suppress salary-dependent keys at authentication when an existing role lacks salary visibility, without granting extra access or altering unrelated finance authorization. Keep seeded permission sets unchanged.
3. Offer self-service pages, including My Expenses, in the role's phone-menu settings; preserve valid hidden keys across edits. Keep phone hiding separate from authorization. Gate My Expenses on the user's expense-submission eligibility.
4. Refresh access after role/user/expense-submitter mutations and forbidden responses, on focus/visibility/online, and every 30 seconds while visible. Guard against late responses from previous sessions; retain sessions on transient network failures.
5. Hide payroll export without its key. Protect Administrator, Manager and Employee account assignment independently of stale flags, preserving a Manager's ability to trim their own role. Normalize protected delegation flags with a migration.
6. Run regression tests, relevant API integration tests, the web suite, TypeScript and production build. Restart the local API and verify API/browser flows with disposable accounts; remove fixtures afterwards. Review the final diff without committing unrelated files.

Validation must include stale tokens, permission removal, phone-only hiding without desktop access loss, self-service eligibility, and role/user lifecycle constraints. The client server is outside this local change; deployment is separate.
