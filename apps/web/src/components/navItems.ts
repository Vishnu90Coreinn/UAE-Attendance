import type { CurrentUser, Role } from "../api/auth";
import { can, FINANCE_SETUP_KEYS, type Permission } from "../permissions";

export interface NavItem {
  key: string;
  label: string;
  /** Short name for the phone's bottom bar, where the full label does not fit. */
  shortLabel: string;
  /** Holding any one of these keys shows the tab. Self-service tabs have none. The server enforces access independently. */
  permissions?: readonly Permission[];
  /** Only these roles see the tab. */
  onlyForRoles?: readonly Role[];
  /** Roles that never see the tab, whatever their keys. */
  notForRoles?: readonly Role[];
  /** Route of the screen. Tabs without one are disabled placeholders until their slice is built. */
  path?: string;
  /** Shown only to a login that is linked to an office employee record. */
  needsEmployee?: boolean;
  /** Shown only to office staff a Manager has allowed to submit expenses. */
  needsExpenseEntry?: boolean;
}

/** The five prototype tabs in prototype order, then Settings. Each becomes a real route in its own slice. */
export const NAV_ITEMS: readonly NavItem[] = [
  { key: "my-attendance", label: "My Attendance", shortLabel: "Sign in", path: "/my-attendance", needsEmployee: true },
  { key: "my-leave", label: "My Leave", shortLabel: "My Leave", path: "/my-leave", needsEmployee: true },
  { key: "my-letters", label: "My Letters", shortLabel: "My Letters", path: "/my-letters", needsEmployee: true },
  { key: "my-expenses", label: "My Expenses", shortLabel: "Expenses", notForRoles: ["Administrator", "Manager", "Viewer"], path: "/my-expenses", needsExpenseEntry: true },
  { key: "my-profile", label: "My Profile", shortLabel: "Profile", path: "/my-profile", needsEmployee: true },
  { key: "dashboard", label: "Dashboard", shortLabel: "Home", permissions: ["dashboard.view"], path: "/dashboard" },
  { key: "today", label: "Today", shortLabel: "Today", permissions: ["dashboard.view"], path: "/today" },
  { key: "workers", label: "Worker Directory", shortLabel: "Workers", permissions: ["workers.view"], path: "/workers" },
  { key: "attendance", label: "Daily Attendance", shortLabel: "Attendance", permissions: ["attendance.view"], path: "/attendance" },
  { key: "staff", label: "Staff Attendance", shortLabel: "Staff", permissions: ["staffAttendance.view"], path: "/staff" },
  { key: "staff-leave", label: "Staff Leave", shortLabel: "Staff Leave", permissions: ["staffLeave.view"], path: "/staff-leave" },
  { key: "payroll", label: "Payroll Summary", shortLabel: "Payroll", permissions: ["payroll.view"], path: "/payroll" },
  { key: "staff-payroll", label: "Staff Payroll Summary", shortLabel: "Staff Pay", permissions: ["staffPayroll.view"], path: "/staff-payroll" },
  { key: "deductions", label: "Deductions", shortLabel: "Deductions", permissions: ["deductions.view"], path: "/deductions" },
  { key: "leave", label: "Leave Management", shortLabel: "Leave", permissions: ["leave.view"], path: "/leave" },
  { key: "finance-overview", label: "Finance Overview", shortLabel: "Finance", permissions: ["finance.overview.view"], path: "/finance" },
  { key: "finance-accounts", label: "Accounts", shortLabel: "Accounts", permissions: ["finance.accounts.view"], path: "/finance/accounts" },
  { key: "finance-statements", label: "Bank statements", shortLabel: "Statements", permissions: ["finance.statements.view"], path: "/finance/statements" },
  { key: "finance-expenses", label: "Expenses", shortLabel: "Expenses", permissions: ["finance.expenses.view"], path: "/finance/expenses" },
  { key: "finance-monthly-expense", label: "Monthly Expense", shortLabel: "Monthly", permissions: ["finance.monthlyExpense.view"], path: "/finance/monthly-expense" },
  { key: "finance-bills", label: "Bills", shortLabel: "Bills", permissions: ["finance.bills.view"], path: "/finance/bills" },
  { key: "finance-income", label: "Income", shortLabel: "Income", permissions: ["finance.income.view"], path: "/finance/income" },
  { key: "invoices", label: "Tax Invoices", shortLabel: "Invoices", permissions: ["invoices.view"], path: "/invoices" },
  { key: "progress-claims", label: "Progress Claims", shortLabel: "Claims", permissions: ["claims.view"], path: "/progress-claims" },
  { key: "finance-petty-cash", label: "Petty Cash", shortLabel: "Petty cash", permissions: ["finance.pettyCash.view"], path: "/finance/petty-cash" },
  { key: "finance-cheques", label: "Cheques", shortLabel: "Cheques", permissions: ["finance.cheques.view"], path: "/finance/cheques" },
  { key: "finance-vouchers", label: "Vouchers", shortLabel: "Vouchers", permissions: ["finance.vouchers.view"], path: "/finance/vouchers" },
  { key: "finance-payees", label: "Payees", shortLabel: "Payees", permissions: ["finance.payees.view"], path: "/finance/payees" },
  { key: "finance-partners", label: "Partners", shortLabel: "Partners", permissions: ["finance.partners.view"], path: "/finance/partners" },
  { key: "finance-vat", label: "VAT", shortLabel: "VAT", permissions: ["finance.vat.view"], path: "/finance/vat" },
  { key: "finance-books", label: "Books", shortLabel: "Books", permissions: ["finance.books.view"], path: "/finance/books" },
  { key: "finance-reports", label: "Finance Reports", shortLabel: "Reports", permissions: ["finance.reports.view"], path: "/finance/reports" },
  { key: "finance-setup", label: "Finance Setup", shortLabel: "Setup", permissions: FINANCE_SETUP_KEYS, path: "/finance/setup" },
  { key: "letters", label: "HR Letters", shortLabel: "Letters", permissions: ["letters.view", "letters.request"], path: "/letters" },
  { key: "progress", label: "Site Progress", shortLabel: "Progress", permissions: ["progress.view"], path: "/progress" },
  { key: "users", label: "User Manager", shortLabel: "Users", permissions: ["users.view"], path: "/users" },
  { key: "audit", label: "Audit Log", shortLabel: "Audit", permissions: ["audit.view"], path: "/audit" },
  { key: "backups", label: "Backups", shortLabel: "Backups", onlyForRoles: ["Administrator", "Manager"], path: "/backups" },
  { key: "settings", label: "Settings", shortLabel: "Settings", permissions: ["settings.view"], path: "/settings" },
];

export function navItemsFor(user: CurrentUser): NavItem[] {
  return NAV_ITEMS.filter((item) =>
    (!item.permissions || can(user, ...item.permissions))
    && !item.notForRoles?.includes(user.role)
    && (!item.onlyForRoles || item.onlyForRoles.includes(user.role))
    && (!item.needsEmployee || user.employeeId != null)
    && (!item.needsExpenseEntry || user.canSubmitExpenses === true));
}

/** Whether the user's role leaves this screen out on a phone. It hides it there; it does not take the access away. */
export function isHiddenOnPhone(user: CurrentUser, pathname: string): boolean {
  const here = activeNavItem(navItemsFor(user), pathname.split("?")[0]);
  return !!here && !!user.hiddenOnPhone?.includes(here.key);
}

/** Most to least used on a phone: the first screens get bottom-bar slots, the rest go behind "More". */
const PHONE_ORDER = ["my-attendance", "my-leave", "my-letters", "my-expenses", "my-profile", "dashboard", "today", "attendance", "workers", "payroll", "leave", "finance-overview", "finance-accounts", "finance-statements", "finance-expenses", "finance-monthly-expense", "finance-bills", "finance-income", "invoices", "progress-claims", "finance-petty-cash", "finance-cheques", "finance-vouchers", "finance-payees", "finance-partners", "finance-vat", "finance-books", "finance-reports", "finance-setup", "deductions", "staff", "staff-payroll", "staff-leave", "progress", "letters", "users", "backups", "settings"];
/** A bottom bar holds five slots at most; when "More" is needed it takes the last one. */
const PHONE_SLOTS = 5;

export function phoneNavFor(user: CurrentUser): { tabs: NavItem[]; more: NavItem[] } {
  const rank = (item: NavItem) => {
    const index = PHONE_ORDER.indexOf(item.key);
    return index === -1 ? PHONE_ORDER.length : index;
  };
  const items = navItemsFor(user)
    .filter((item) => item.path && !user.hiddenOnPhone?.includes(item.key))
    .sort((a, b) => rank(a) - rank(b));
  if (items.length <= PHONE_SLOTS) return { tabs: items, more: [] };
  return { tabs: items.slice(0, PHONE_SLOTS - 1), more: items.slice(PHONE_SLOTS - 1) };
}

/** The item whose path matches best, which is the longest: /finance/expenses is Expenses, not the /finance overview above it. */
export function activeNavItem(items: NavItem[], pathname: string): NavItem | undefined {
  return items
    .filter((item) => item.path && (pathname === item.path || pathname.startsWith(`${item.path}/`)))
    .sort((a, b) => b.path!.length - a.path!.length)[0];
}

/** True when another item's path sits under this item's path, so this item's link must match exactly to be highlighted. */
export function needsExactMatch(items: NavItem[], item: NavItem): boolean {
  return !!item.path && items.some((other) => other !== item && !!other.path && other.path.startsWith(`${item.path}/`));
}
