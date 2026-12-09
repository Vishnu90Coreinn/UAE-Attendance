# Roles and permissions: analysis and design

Date: 1 December 2026. Analysis only; no application code was changed.

**Decision (1 December 2026, final):** permissions are **action-level keys** grouped by action (view, create, edit, delete, approve, export and a few special ones). This replaces the None / View / Edit / Full page levels considered earlier the same day. It is not one permission per button.

## 1. How this was checked

- Ran the API and web app locally and walked the screens signed in as Administrator.
- The "My ..." self-service pages need a login linked to an employee record, so those come from the code.
- Other roles were not clicked through. "Who today" comes from the server policies and the web role checks.
- Dialogs were not all opened, so a few in-dialog actions come from the code.

## 2. How access works today

- Six fixed roles, one per user, stored as a text column `User.Role`: Administrator, Manager, Supervisor, HR, Viewer (shown as "Partner"), Employee.
- Server: 8 named policies over 252 endpoints (129 of them write data), plus `ViewerReadOnlyMiddleware`, `EmployeeScopeMiddleware` and role checks inside services.
- Web: `permissions.ts`, `navItems.ts`, `RequireRole` and role checks in 34 files.
- One per-user switch exists: `CanSubmitExpenses`.
- The user is re-read from the database on every request (`Program.cs`, `OnTokenValidated`), so permission changes can apply immediately.

## 3. Permission catalogue

These are also the starting values for each current role, chosen to match today exactly.
**M** Manager, **S** Supervisor, **H** HR, **P** Partner. Administrator has every key. Employee has none (self-service only).

### Dashboard, workers, attendance, leave

| Key | Allows | Who today |
|---|---|---|
| `dashboard.view` | Dashboard figures and lists | M H P |
| `workers.view` | List and profile | M S H P |
| `workers.pay.view` | See pay, daily pay, bank and card details | M H P |
| `workers.export` | Download worker record | M H P |
| `workers.create` | Add worker | M |
| `workers.edit` | Edit details | M H |
| `workers.pay.edit` | Edit pay and rates | M |
| `workers.deactivate` | Activate or deactivate | M |
| `workers.delete` | Delete | M |
| `workers.login.link` | Link an existing login | M H |
| `workers.login.manage` | Create or remove a worker login | M |
| `attendance.view` | See a day | M S H P |
| `attendance.edit` | Mark, hours, save, clear, copy yesterday | M S |
| `attendance.approve` | Approve or reject; lock-level changes | M |
| `attendance.export` | PDF and Excel | M S H P |
| `leave.view` | Requests, balances, photo | M S H P |
| `leave.create` | New request; delete own pending | M S |
| `leave.approve` | Approve or reject | M |
| `leave.delete` | Delete any request | M |
| `leave.export` | Monthly report and export | M S H P |

### Payroll, deductions, office staff

| Key | Allows | Who today |
|---|---|---|
| `payroll.view` | Monthly report | M H P |
| `payroll.export` | PDF and payslips | M H P |
| `payroll.pay` | Record or void salary payments, attach files | M H |
| `payroll.finalise` | Finalise or reopen month | M |
| `deductions.view` | See deductions and advances | M H P |
| `deductions.add` | Add deductions (waits for approval without `deductions.approve`) | M H |
| `deductions.edit` | Change or remove deductions already there | M H |
| `deductions.types` | Manage deduction types | M H |
| `deductions.advances` | Give advances, attach files (waits for approval without `deductions.approve`) | M H |
| `deductions.advances.cancel` | Void advances | M H |
| `deductions.approve` | Approve or reject deductions and advances others added | M |
| `deductions.own` | Change one's own deductions and advances | M |
| `staffAttendance.view` | Roll call, day, report | M H P |
| `staffAttendance.edit` | Add or void punches | M H |
| `staffAttendance.export` | Excel and PDF | M H P |
| `staffLeave.view` | Requests, balances, documents | M H P |
| `staffLeave.approve` | Approve or reject | M |
| `staffLeave.types` | Manage leave types | M |
| `staffLeave.export` | Export | M H P |
| `staffPayroll.view` | Summary | M H P |
| `staffPayroll.export` | Excel and PDF | M H P |
| `staffPayroll.payslip` | Download payslips | M P |
| `staffPayroll.finalise` | Finalise or reopen month | M |

### Invoices, letters, site progress

| Key | Allows | Who today |
|---|---|---|
| `invoices.view` | List and preview | M H P |
| `invoices.export` | CSV and PDF | M H P |
| `invoices.create` | New and duplicate | M |
| `invoices.edit` | Edit draft | M |
| `invoices.delete` | Delete draft | M |
| `invoices.issue` | Issue | M |
| `invoices.cancel` | Cancel | M |
| `invoices.payment.add` | Record payment | M H |
| `invoices.payment.remove` | Remove payment | M |
| `invoices.clients` | Add or edit clients | M |
| `letters.view` | All requests (without it, only one's own) | M H P |
| `letters.request` | Raise a request, see own | M S |
| `letters.prepareOwn` | Prepare requests one raised | M |
| `letters.prepareAll` | Prepare any site worker request | H |
| `letters.prepareEmployee` | Prepare office employees' requests | M |
| `letters.approve` | Approve or return | M |
| `letters.download` | Open and download approved letters | M H P |
| `progress.view` | Status and history | M S P |
| `progress.export` | PDF and CSV | M S P |
| `progress.edit` | Update floors and notes, add floor | M S |
| `progress.lock` | Lock or unlock floor | M |
| `progress.projects` | New or edit project | M |
| `progress.delete` | Delete a day's report | M |

### Finance

| Key | Allows | Who today |
|---|---|---|
| `finance.overview.view` | Overview and needs-attention | M H P |
| `finance.accounts.view` | Accounts, balances, IBAN | M H P |
| `finance.accounts.manage` | Add, edit, activate, deactivate | M H |
| `finance.accounts.transfer` | Transfer and void transfer | M H |
| `finance.expenses.view` | Expenses and receipts | M H P |
| `finance.expenses.create` | Add | M H |
| `finance.expenses.edit` | Edit | M H |
| `finance.expenses.void` | Void | M H |
| `finance.expenses.approve` | Approve or reject staff expenses | M H |
| `finance.expenses.import` | Import from Excel | M H |
| `finance.income.view` | Income | M H P |
| `finance.income.create` | Add | M H |
| `finance.income.edit` | Edit | M H |
| `finance.income.void` | Void | M H |
| `finance.income.import` | Import from Excel | M H |
| `finance.bills.view` | Bills and files | M H P |
| `finance.bills.create` | Enter bills, attach or remove files | M H |
| `finance.bills.pay` | Pay and take back a payment | M H |
| `finance.bills.void` | Void | M H |
| `finance.pettyCash.view` | Petty cash | M H P |
| `finance.pettyCash.manage` | Add account, give or take back cash | M H |
| `finance.cheques.view` | Cheques | M H P |
| `finance.cheques.edit` | Add and edit | M H |
| `finance.cheques.status` | Change status | M H |
| `finance.vouchers.view` | View and download | M H P |
| `finance.vouchers.edit` | Edit voucher | M H |
| `finance.payees.view` | Payees | M H P |
| `finance.payees.manage` | Add and edit | M H |
| `finance.partners.view` | Partners and capital | M H P |
| `finance.partners.manage` | Add and edit partners | M H |
| `finance.partners.capital` | Add, return, correct, void capital | M H |
| `finance.vat.view` | VAT report | M H P |
| `finance.vat.export` | Excel, PDF, CSV | M H P |
| `finance.books.view` | Statements, owed, records | M H P |
| `finance.books.export` | Excel, PDF, CSV | M H P |
| `finance.books.journals` | Post and reverse journals, sync | M H |
| `finance.books.recurring` | Recurring entries | M H |
| `finance.books.chart` | Chart of accounts | M H |
| `finance.books.closeYear` | Close year | M H |
| `finance.books.admin` | Account mapping, reopen year, rebuild | Administrator only |
| `finance.reports.view` | Reports | M H P |
| `finance.reports.export` | Excel, PDF, CSV | M H P |
| `finance.setup.categories` | Categories and VAT defaults | M H |
| `finance.setup.taxPeriod` | VAT period | M H |
| `finance.setup.monthLock` | Lock or unlock month | M H |
| `finance.setup.staff` | Who can enter expenses | M H |
| `finance.setup.numbering` | Voucher numbers | M H |

The Finance Setup page shows when a role has any `finance.setup.*` key.

### Administration

| Key | Allows | Who today |
|---|---|---|
| `users.view` | See users | M |
| `users.manage` | Add, change role, deactivate, delete, reset password | M (assignable roles only, see safety rule 2) |
| `roles.manage` | **New:** create and edit roles | M (within the limits in the step 5 notes) |
| `settings.view` | See settings | M |
| `settings.company` | Company, payroll, signatures | M |
| `settings.documents` | Letterhead, logo, seal, bank details | M |
| `settings.staff` | Office location, hours, holidays | M |

### Outside the catalogue

- Self-service (sign in and out, own leave, own letters, own profile) follows whether the login is linked to an employee record.
- Submitting own expenses keeps the existing per-user "can submit expenses" switch.

## 4. Design

### Principle

Permission keys are fixed in code, because each one guards real code. Roles are data: the Administrator creates them by ticking keys.

### Data

```
Role            Id, Name, Description, IsSystem, AssignableByUserManagers
RolePermission  RoleId, PermissionKey
User            RoleId   (replaces the Role text column)
```

One role per user. No per-user overrides. The six current roles are seeded with the values above.

### Server

- One file, `Permissions.cs`, lists every key with its label and group.
- Each endpoint declares its key, for example `[RequirePermission(Permissions.Invoices.Issue)]`, replacing the 8 policies.
- A role's keys are loaded in `OnTokenValidated`, not stored in the token, so changes apply on the next request.
- Endpoints that declare nothing are refused, apart from an explicit list (sign-in, health, self-service, push). A test enforces this. This replaces both middlewares.
- Role-name checks in services (wage hiding, letters, attendance and site locks, advances, expense submitters) become key checks.
- Push notifications are sent by role name today (`NotifyRolesAsync`). They must select by key, or custom roles will receive nothing.
- Where one screen needs another's data (the account list inside the expense form), the read endpoint accepts either key.
- Some endpoints serve several actions (an update that changes both details and pay). These need a second check inside the service.

### Web

- `/api/auth/me` returns the key list.
- `can("invoices.issue")` replaces `isManagement`, `canViewAll`, `isReadOnly` and `canEditFinance`.
- Menu and routes check the page's view key. The landing page is the first page the user can open.

### Roles screen

A **Roles** tab in User Manager: list of roles with user counts; create, copy, rename, delete (only when unused). The editor groups keys by module in collapsible sections, with "select all" per module and search. Ticking an action also ticks that page's view key, and unticking view clears the page's actions. `letters.request` is the exception: it must not tick `letters.view`, which would show every request instead of one's own. Sensitive keys (pay, delete, finalise, users, roles) are marked. Changes are written to the audit log.

### Fixed safety rules

1. At least one active Administrator always exists; the Administrator role cannot be edited.
2. Nobody can grant a key they do not hold, or edit their own role.
   - Each role has a setting, "can be assigned by user managers". Someone with `users.manage` but not `roles.manage` can assign, and manage users in, only those roles. Seeded on for Supervisor, HR, Partner and Employee; off for Manager and Administrator.
   - A "no more access than your own" comparison would not work: HR holds `letters.prepareAll`, which Manager does not, so Managers could no longer assign HR. It would also let a Manager create other Managers, which is not allowed today.
3. Finalised payroll months and locked finance months stay locked for every role.

## 5. Delivery

| Step | Work | Result |
|---|---|---|
| 1 | Test that records today's allow or deny for every endpoint and role | Safety net |
| 2 | Key catalogue, tables, migration, seeded roles | No visible change |
| 3 | Move server checks to keys, module by module | Step 1 test still passes |
| 4 | Move web checks to `can()` | No visible change |
| 5 | Roles screen and assigning custom roles | Feature visible |
| 6 | Check each role in the browser, update guides | Release |

One pull request per step.

### Step 1 status

Done (branch `test/endpoint-access-snapshot`):

- `apps/api.Tests/Integration/EndpointAccessSnapshotTests.cs` calls every endpoint as each account and compares with `endpoint-access.txt` beside it. It covers all 252 endpoints, plus one extra row for linking an existing login.
- One record-level rule had no test (HR giving or voiding their own salary advance); added to `SalaryAdvanceTests.cs`.

What it showed for step 3: some settings are **read** by accounts that cannot open the Settings page. HR and Partner can read document and office staff settings, and Supervisor, HR and Partner can read payroll settings, because other screens need them. Those reads must stay open to those roles, not require `settings.view`.

### Step 2 status

Done: the key catalogue (`apps/api/Auth/Permissions.cs`), the `Roles` and `RolePermissions` tables, and the six built-in roles (migration `AddRolesAndPermissions`). `RoleSeedTests` checks the seeded roles against the recorded access. Nothing reads these tables yet.

One change from section 4: `Users` is not altered. `User.Role` already holds the role name, limited to the six values by a database constraint, so step 3 can find the role by name. The switch to `RoleId` moves to step 5, together with removing that constraint, so there are never two copies of a user's role.

`Employee` is also seeded as a system role, because the app creates those logins itself.

### Step 3 status

Done (branch `feat/permission-checks`): every endpoint outside sign-in, health, notifications and self-service declares a permission key, keys are read from the database on each request, and the service and push checks use keys. The recorded access is unchanged for the six built-in roles.

Still decided by role name, to settle before custom roles in step 5:

- `ViewerReadOnlyMiddleware` and `EmployeeScopeMiddleware` are kept as a second guard for Partner and Employee. Editing the Partner role to add write keys would have no effect while the first one stays, so either Partner is locked or the guard becomes a role setting.
- Who counts as office staff for "can submit expenses" and for holding petty cash (Employee, Supervisor, HR).
- Managers and Administrators need no "can submit expenses" switch.
- `Users.Role` is still limited to the six names.

To refine in step 4 or 5: where one screen reads another's data, the list of accepted keys was chosen for the built-in roles and a custom role may need more of them. Finance search returns every kind of record to anyone with one finance view key.

### Step 4 status

Done (branch `feat/web-permissions`): `/api/auth/me` sends the keys, and menus, routes and buttons use `can()`. Test users take their keys from `docs/role-permissions.json`, which an API test holds equal to the seeded roles. Checked in the running app as Administrator, Manager, HR and Supervisor; not as Partner.

Two visible changes:

- Partner now sees the office staff payslip buttons; the server already allowed the download.
- HR no longer gets add and edit in the clients dialog on Payees (section 6).

Before custom roles are offered in step 5, these still assume the built-in roles:

- Export and download buttons are shown to anyone who can open the page, without checking the `.export` key. The server refuses them correctly.
- Finance setup shows every card to anyone with any `finance.setup.*` key.
- A role change reaches an open browser only when the page is reloaded.
- User Manager still offers the fixed list of role names.

### Step 5 status

Done (branch `feat/web-permissions`, which now holds all steps): **User Manager → Roles** creates, copies, edits and deletes roles; custom roles can be given to accounts.

How it was settled:

- **Managers manage roles too** (`roles.manage`, added to Manager). Anyone other than the Administrator: changes roles marked "Managers can give and change this role" and their own role (not a locked one); removing something from their own role is confirmed first, since only the Administrator can restore it; adds or removes only permissions they hold; cannot give or take `roles.manage`; makes new roles that are marked automatically; and cannot change that mark. Only the Administrator gives `roles.manage`. User management still treats only the Administrator role as unrestricted. Someone with `users.manage` cannot change their own role.
- Administrator and Employee are locked. Manager, HR, Supervisor and Partner can be edited but keep their names.
- "Read only" is a role setting (on for Partner). Such a role holds only view and download keys and can save nothing.
- `Users.Role` stays the role's **name**, now a database foreign key to `Roles.Name` with renames cascading. This replaces the `RoleId` column proposed in section 4.
- Some keys require others (`apps/api/Auth/PermissionRules.cs`); ticking one ticks them. Dashboard requires the pages it summarises.
- Office staff (petty cash, expense submitters) is everyone except Administrator, Manager and read-only roles.
- Any signed-in user except Employee can read the company settings, which head every screen.

The role editor shows one row per page (named and grouped as in the menu) with **No access / View / Full**; opening a row gives the individual actions, and a mix shows as "Custom". Seeing pay is a single switch. This is only a way of presenting the action keys, which stay the permission model. `workers.pay.edit` now requires `workers.pay.view`.

A role can also leave menus out **on phones** (below 768px wide): `Roles.HiddenOnPhone`, set under "On phones" in the role editor. It hides the menu entry and shows "Open this on a computer" at its address. It is a convenience, not security: the server does not check it, and only the dashboard's quick actions are removed, not every link inside pages.

Known limits:

- A role change reaches an open browser's menus after a reload; the server applies it at once.
- Managers and Administrators, by name, still need no "can submit expenses" switch.
- Finance search returns every kind of record to anyone with any finance view key.
- Single-key roles were checked page by page for refused requests on loading, not for every action inside dialogs.

## 6. Found while analysing

- Finance → Payees → clients dialog offers add and edit to HR, but the server allows only Manager and Administrator to save clients (`PayeesPage.tsx` passes `canWrite={canEdit}`). Found in the code, not tried in the browser. **Fixed in step 4.**

## 7. Open decisions

1. Who manages roles: Administrator only (assumed above).
2. Limiting a role to certain sites or departments: not in the first version (assumed above).
