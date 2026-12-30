import { describe, expect, it } from "vitest";
import { activeNavItem, navItemsFor, needsExactMatch, phoneNavFor, isHiddenOnPhone } from "./navItems";
import type { Role } from "../api/auth";

const asUser = (role: Role, employeeId?: number) => ({ id: 1, username: "u", role, employeeId });

const MODULES = [
  "Worker Directory",
  "Daily Attendance",
  "Staff Attendance",
  "Staff Leave",
  "Payroll Summary",
  "Staff Payroll Summary",
  "Deductions",
  "Leave Management",
  "Finance Overview",
  "Accounts",
  "Bank statements",
  "Expenses",
  "Monthly Expense",
  "Bills",
  "Income",
  "Tax Invoices",
  "Progress Claims",
  "Petty Cash",
  "Cheques",
  "Vouchers",
  "Payees",
  "Partners",
  "VAT",
  "Books",
  "Finance Reports",
  "Finance Setup",
  "HR Letters",
  "Site Progress",
];

function labelsFor(role: Role) {
  return navItemsFor(asUser(role)).map((item) => item.label);
}

describe("navItemsFor", () => {
  it("gives an Administrator the Dashboard, the modules, User Manager and Settings, in order", () => {
    expect(labelsFor("Administrator")).toEqual([
      "Dashboard",
      "Today",
      ...MODULES,
      "User Manager",
      "Audit Log",
      "Backups",
      "Settings",
    ]);
  });

  it("gives a Manager the Administrator's tabs except the Audit Log", () => {
    expect(labelsFor("Manager")).toEqual(["Dashboard", "Today", ...MODULES, "User Manager", "Backups", "Settings"]);
  });

  it("gives a Viewer (Partner) every screen except User Manager and Settings", () => {
    expect(labelsFor("Viewer")).toEqual(["Dashboard", "Today", ...MODULES.filter((label) => label !== "Finance Setup")]);   // the partner reads the finance screens; setting them up is for the Manager and Administrator
  });

  it("gives HR every screen except User Manager and Settings", () => {
    expect(labelsFor("HR")).not.toContain("User Manager");
    expect(labelsFor("HR")).not.toContain("Settings");
    expect(labelsFor("HR")).not.toContain("Site Progress");
    expect(labelsFor("HR")).toEqual(expect.arrayContaining(["Dashboard", "Payroll Summary", "Deductions"]));
  });

  it("gives a Supervisor Worker Directory, Daily Attendance, Leave Management, HR Letters (to request certificates) and Site Progress", () => {
    expect(labelsFor("Supervisor")).toEqual([
      "Worker Directory",
      "Daily Attendance",
      "Leave Management",
      "HR Letters",
      "Site Progress",
    ]);
  });

  it("gives all implemented modules a route", () => {
    const paths = Object.fromEntries(
      navItemsFor(asUser("Administrator")).map((item) => [item.label, item.path]),
    );

    expect(paths).toEqual({
      Dashboard: "/dashboard",
      Today: "/today",
      "Worker Directory": "/workers",
      "Daily Attendance": "/attendance",
      "Payroll Summary": "/payroll",
      "Deductions": "/deductions",
      "Leave Management": "/leave",
      "Finance Overview": "/finance",
      Accounts: "/finance/accounts",
      "Bank statements": "/finance/statements",
      Expenses: "/finance/expenses", "Monthly Expense": "/finance/monthly-expense",
      Bills: "/finance/bills",
      Income: "/finance/income",
      "Tax Invoices": "/invoices",
      "Progress Claims": "/progress-claims",
      "Petty Cash": "/finance/petty-cash", Cheques: "/finance/cheques", Vouchers: "/finance/vouchers", Payees: "/finance/payees", Partners: "/finance/partners",
      VAT: "/finance/vat", Books: "/finance/books", "Finance Reports": "/finance/reports", "Finance Setup": "/finance/setup",
      "Staff Attendance": "/staff",
      "Staff Payroll Summary": "/staff-payroll",
      "Staff Leave": "/staff-leave",
      "HR Letters": "/letters",
      "Site Progress": "/progress",
      "User Manager": "/users",
      "Audit Log": "/audit",
      Backups: "/backups",
      Settings: "/settings",
    });
  });
});

describe("My Attendance and My Leave", () => {
  it("show only for a login that is linked to an office employee record", () => {
    expect(labelsFor("HR")).not.toContain("My Attendance");
    expect(navItemsFor(asUser("HR", 7)).map((item) => item.label).slice(0, 4)).toEqual(["My Attendance", "My Leave", "My Letters", "My Profile"]);
  });

  it("are all an Employee-role login sees", () => {
    expect(navItemsFor(asUser("Employee", 7)).map((item) => item.label)).toEqual(["My Attendance", "My Leave", "My Letters", "My Profile"]);
    expect(navItemsFor(asUser("Employee"))).toEqual([]);
  });
});

describe("pages a role leaves out on phones", () => {
  const hiding = { ...asUser("Manager"), hiddenOnPhone: ["progress", "finance-books"] };

  it("are not in the phone menu, and stay in the desktop one", () => {
    const { tabs, more } = phoneNavFor(hiding);
    const phone = [...tabs, ...more].map((item) => item.key);
    expect(phone).not.toContain("progress");
    expect(phone).not.toContain("finance-books");
    expect(phone).toContain("finance-overview");
    expect(navItemsFor(hiding).map((item) => item.key)).toContain("progress");
  });

  it("are recognised by their address, without taking the page above or below with them", () => {
    expect(isHiddenOnPhone(hiding, "/progress")).toBe(true);
    expect(isHiddenOnPhone(hiding, "/finance/books")).toBe(true);
    expect(isHiddenOnPhone(hiding, "/finance")).toBe(false);
    expect(isHiddenOnPhone(asUser("Manager"), "/progress")).toBe(false);
  });
});

describe("phoneNavFor", () => {
  const labels = (items: { label: string }[]) => items.map((item) => item.label);

  it("puts the dashboard first and moves the rarely used screens behind More for a Manager", () => {
    const { tabs, more } = phoneNavFor(asUser("Manager"));

    expect(labels(tabs)).toEqual(["Dashboard", "Today", "Daily Attendance", "Worker Directory"]);
    expect(labels(more)).toEqual([
      "Payroll Summary",
      "Leave Management",
      "Finance Overview",
  "Accounts",
  "Bank statements",
      "Expenses",
      "Monthly Expense",
      "Bills",
      "Income",
      "Tax Invoices",
      "Progress Claims",
      "Petty Cash",
      "Cheques",
      "Vouchers",
      "Payees",
      "Partners",
      "VAT",
      "Books",
      "Finance Reports",
      "Finance Setup",
      "Deductions",
      "Staff Attendance",
      "Staff Payroll Summary",
      "Staff Leave",
      "Site Progress",
      "HR Letters",
      "User Manager",
      "Backups",
      "Settings",
    ]);
  });

  it("gives an Administrator the same split as a Manager", () => {
    const admin = phoneNavFor(asUser("Administrator"));
    const manager = phoneNavFor(asUser("Manager"));
    // Only the Administrator has the Audit Log, under More.
    expect(admin.tabs).toEqual(manager.tabs);
    expect(admin.more.filter((item) => item.key !== "audit")).toEqual(manager.more);
  });

  it("shows a Supervisor their five screens with no More", () => {
    const { tabs, more } = phoneNavFor(asUser("Supervisor"));

    expect(labels(tabs)).toEqual(["Daily Attendance", "Worker Directory", "Leave Management", "Site Progress", "HR Letters"]);
    expect(more).toEqual([]);
  });

  it.each(["Administrator", "Manager", "Supervisor"] as const)(
    "never needs more than five bottom-bar slots for a %s",
    (role) => {
      const { tabs, more } = phoneNavFor(asUser(role));
      expect(tabs.length + (more.length > 0 ? 1 : 0)).toBeLessThanOrEqual(5);
    },
  );

  it("keeps every screen reachable exactly once", () => {
    const { tabs, more } = phoneNavFor(asUser("Manager"));
    expect(labels([...tabs, ...more]).sort()).toEqual(labels(navItemsFor(asUser("Manager"))).sort());
  });
});

describe("activeNavItem", () => {
  const items = navItemsFor(asUser("Manager"));

  it("picks the screen under /finance, not the overview that is a prefix of it", () => {
    expect(activeNavItem(items, "/finance")?.label).toBe("Finance Overview");
    expect(activeNavItem(items, "/finance/expenses")?.label).toBe("Expenses");
    expect(activeNavItem(items, "/finance/partners")?.label).toBe("Partners");
    expect(activeNavItem(items, "/finance/reports")?.label).toBe("Finance Reports");
  });

  it("finds nothing for an unknown path", () => expect(activeNavItem(items, "/nowhere")).toBeUndefined());

  it("asks the overview link to match exactly, and leaves the others alone", () => {
    expect(needsExactMatch(items, items.find((i) => i.key === "finance-overview")!)).toBe(true);
    expect(needsExactMatch(items, items.find((i) => i.key === "finance-expenses")!)).toBe(false);
  });
});

it("gives HR, the accountant, every Finance screen including setup", () => {
  const hr = navItemsFor(asUser("HR")).map((item) => item.path);
  // Bank statements are the one Finance screen the accountant does not start with.
  const manager = navItemsFor(asUser("Manager")).map((item) => item.path).filter((path) => path?.startsWith("/finance") && path !== "/finance/statements");
  expect(hr).toEqual(expect.arrayContaining(manager));
  expect(hr).toContain("/finance/setup");
  expect(navItemsFor(asUser("Supervisor")).some((item) => item.path?.startsWith("/finance"))).toBe(false);
});
