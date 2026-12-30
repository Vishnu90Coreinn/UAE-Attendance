import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as authApi from "../api/auth";
import * as settingsApi from "../api/settings";
import { COMPANY_NAME } from "../branding";
import { setAuthToken } from "../api/client";
import { AuthProvider, TOKEN_STORAGE_KEY } from "../contexts/AuthContext";
import { Layout } from "./Layout";

vi.mock("../api/auth");
vi.mock("../api/settings");

type TestRole = authApi.CurrentUser["role"];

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
  "Income",
  "Tax Invoices",
  "Progress Claims",
  "Expenses",
  "Monthly Expense",
  "Bills",
  "Vouchers",
  "Petty Cash",
  "Cheques",
  "Accounts",
  "Bank statements",
  "Payees",
  "Partners",
  "VAT",
  "Books",
  "Finance Reports",
  "Finance Setup",
  "HR Letters",
  "Site Progress",
];

/** Renders the Layout under the real AuthProvider with a restored session for the given role. */
async function renderLayout(
  role: TestRole = "Administrator",
  username = "admin",
  initialPath = "/workers",
) {
  localStorage.setItem(TOKEN_STORAGE_KEY, "stored-tok");
  vi.mocked(authApi.getMe).mockResolvedValue({ id: 1, username, role });

  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<p>login screen</p>} />
          <Route element={<Layout />}>
            <Route path="workers" element={<p>page content</p>} />
            <Route path="other" element={<p>other content</p>} />
          </Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );

  await screen.findByText(`Logged in as ${username} (${role})`);
}

function tabLabels() {
  const nav = screen.getByRole("navigation", { name: "Main" });
  return Array.from(nav.querySelectorAll("a, button")).map(
    (tab) => tab.textContent,
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.mocked(settingsApi.getPayrollSettings).mockResolvedValue({
    companyName: COMPANY_NAME,
    tagline: "Official HR & Payroll System",
    contactEmail: "hr@example.com",
    overtimeRatePerHour: 2.22,
    maxBasicHoursPerDay: 8,
    shiftDescription: "Shift",
    preparedByLabel: "HR",
    approvedByLabel: "GM",
  });
});

afterEach(() => {
  vi.resetAllMocks();
  setAuthToken(null);
});

describe("Layout", () => {
  it("reads signed-in company branding from payroll settings", async () => {
    vi.mocked(settingsApi.getPayrollSettings).mockResolvedValue({
      companyName: "Configured Company",
      tagline: "Configured Tagline",
      contactEmail: "hr@example.com",
      overtimeRatePerHour: 2.22,
      maxBasicHoursPerDay: 8,
      shiftDescription: "Shift",
      preparedByLabel: "HR",
      approvedByLabel: "GM",
    });
    await renderLayout();
    expect(
      await screen.findByText("Configured Company"),
    ).toBeInTheDocument();
    expect(screen.getByText("Configured Tagline")).toBeInTheDocument();
  });
  it("shows the module tabs and Settings in order to an Administrator", async () => {
    await renderLayout("Administrator");

    expect(tabLabels()).toEqual(["Dashboard", "Today", ...MODULES, "User Manager", "Audit Log", "Backups", "Settings"]);
  });

  it("opens only the area you are in, and lets you open another by hand", async () => {
    const user = userEvent.setup();
    await renderLayout("Administrator");
    const expand = screen.queryByRole("button", { name: "Expand navigation" });
    if (expand) await user.click(expand);
    const nav = screen.getByRole("navigation", { name: "Main" });

    expect(within(nav).getByRole("button", { name: "Workforce" })).toHaveAttribute("aria-expanded", "true");
    expect(within(nav).getByRole("button", { name: "Finance" })).toHaveAttribute("aria-expanded", "false");
    expect(within(nav).getByRole("button", { name: "Pay & leave" })).toHaveAttribute("aria-expanded", "false");

    await user.click(within(nav).getByRole("button", { name: "Finance" }));
    expect(within(nav).getByRole("button", { name: "Finance" })).toHaveAttribute("aria-expanded", "true");
    // Opening one does not fold the one you are working in.
    expect(within(nav).getByRole("button", { name: "Workforce" })).toHaveAttribute("aria-expanded", "true");
  });

  it("starts with every area open for a Manager", async () => {
    const user = userEvent.setup();
    await renderLayout("Manager", "manager1");
    const expand = screen.queryByRole("button", { name: "Expand navigation" });
    if (expand) await user.click(expand);
    const nav = screen.getByRole("navigation", { name: "Main" });

    for (const name of ["Workforce", "Office staff", "Pay & leave", "Finance"])
      expect(within(nav).getByRole("button", { name })).toHaveAttribute("aria-expanded", "true");
  });

  it("splits Finance into money in, money out, accounts and reporting", async () => {
    const user = userEvent.setup();
    await renderLayout("Administrator");
    const expand = screen.queryByRole("button", { name: "Expand navigation" });
    if (expand) await user.click(expand);
    const nav = screen.getByRole("navigation", { name: "Main" });
    for (const label of ["Money in", "Money out", "Accounts", "Reporting"]) expect(within(nav).getByText(label, { selector: "p" })).toBeInTheDocument();
  });

  it("renders every built screen as a link", async () => {
    await renderLayout("Administrator");
    const nav = screen.getByRole("navigation", { name: "Main" });

    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual([
      "Dashboard",
      "Today",
      "Worker Directory",
      "Daily Attendance",
      "Staff Attendance",
      "Staff Leave",
      "Payroll Summary",
      "Staff Payroll Summary",
      "Deductions",
      "Leave Management",
      "Finance Overview",
      "Income",
      "Tax Invoices",
      "Progress Claims",
      "Expenses",
      "Monthly Expense",
      "Bills",
      "Vouchers",
      "Petty Cash",
      "Cheques",
      "Accounts",
      "Bank statements",
      "Payees",
      "Partners",
      "VAT",
      "Books",
      "Finance Reports",
      "Finance Setup",
      "HR Letters",
      "Site Progress",
      "User Manager",
      "Audit Log",
      "Backups",
      "Settings",
    ]);
    expect(
      within(nav).getByRole("link", { name: "Worker Directory" }),
    ).toHaveAttribute("href", "/workers");
    expect(within(nav).getByRole("link", { name: "Settings" })).toHaveAttribute(
      "href",
      "/settings",
    );
    expect(
      within(nav).getByRole("link", { name: "Daily Attendance" }),
    ).toHaveAttribute("href", "/attendance");
    expect(within(nav).getByRole("link", { name: "User Manager" })).toHaveAttribute("href", "/users");
    expect(
      within(nav).getByRole("link", { name: "Leave Management" }),
    ).toHaveAttribute("href", "/leave");
  });

  it("marks the current page's tab with aria-current and the brand highlight", async () => {
    await renderLayout("Supervisor", "sup.omar", "/workers");

    const link = screen.getByRole("link", { name: "Worker Directory" });
    expect(link).toHaveAttribute("aria-current", "page");
    expect(link.className).toContain("bg-white/10");
    expect(link.className).toContain("text-white");
    expect(link.className).toContain("min-h-11");
  });

  it("does not mark the tab current on another page", async () => {
    await renderLayout("Administrator", "admin", "/other");

    const link = screen.getByRole("link", { name: "Worker Directory" });
    expect(link).not.toHaveAttribute("aria-current");
    expect(link.className).not.toContain("bg-white/10");
  });

  it("navigates to the worker directory when its tab is clicked", async () => {
    await renderLayout("Administrator", "admin", "/other");
    const user = userEvent.setup();
    expect(screen.getByText("other content")).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Worker Directory" }));

    expect(await screen.findByText("page content")).toBeInTheDocument();
  });

  it("shows a Manager the same tabs as an Administrator", async () => {
    await renderLayout("Manager", "mgr.sam");

    expect(tabLabels()).toEqual(["Dashboard", "Today", ...MODULES, "User Manager", "Backups", "Settings"]);
  });

  it("shows a Supervisor only the site tabs and HR Letters", async () => {
    await renderLayout("Supervisor", "sup.omar");

    expect(tabLabels()).toEqual([
      "Worker Directory",
      "Daily Attendance",
      "Leave Management",
      "HR Letters",
      "Site Progress",
    ]);
    for (const name of ["Payroll Summary", "User Manager", "Settings"]) {
      expect(screen.queryByRole("link", { name })).not.toBeInTheDocument();
    }
  });

  it("shows who is logged in and their role in the header", async () => {
    await renderLayout("Supervisor", "sup.omar");

    const header = screen.getByRole("banner");
    expect(
      within(header).getByText("Logged in as sup.omar (Supervisor)"),
    ).toBeInTheDocument();
    const user = userEvent.setup();
    expect(within(header).queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
    await user.click(within(header).getByRole("button", { name: "Account menu for sup.omar" }));
    expect(within(header).getByRole("menuitem", { name: "Change password" })).toBeInTheDocument();
    expect(within(header).getByRole("menuitem", { name: "Sign out" })).toBeInTheDocument();
  });

  it("names the screen in the browser tab", async () => {
    await renderLayout();
    await waitFor(() => expect(document.title).toMatch(/· DE AKS BE$/));
  });

  it("reaches user management through the User Manager tab, not a duplicate header shortcut", async () => {
    await renderLayout("Administrator");
    expect(within(screen.getByRole("banner")).queryByRole("link", { name: "User Access" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "User Manager" })).toHaveAttribute("href", "/users");
  });

  it("renders the routed page", async () => {
    await renderLayout();

    expect(screen.getByText("page content")).toBeInTheDocument();
  });

  it("offers a skip link that targets the main content", async () => {
    await renderLayout();

    expect(
      screen.getByRole("link", { name: "Skip to main content" }),
    ).toHaveAttribute("href", "#main");
    expect(screen.getByRole("main")).toHaveAttribute("id", "main");
  });

  it("signs out: clears the session and lands on the login screen", async () => {
    await renderLayout();
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /^Account menu for/ }));
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));

    expect(await screen.findByText("login screen")).toBeInTheDocument();
    expect(screen.queryByText("page content")).not.toBeInTheDocument();
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it("opens the change-password dialog from the header button", async () => {
    await renderLayout();
    const user = userEvent.setup();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Account menu for/ }));
    await user.click(screen.getByRole("menuitem", { name: "Change password" }));

    const dialog = await screen.findByRole("dialog", {
      name: "Change password",
    });
    expect(within(dialog).getByLabelText("Current password")).toHaveFocus();
  });

  it("returns focus to the account menu button when the change-password dialog is cancelled", async () => {
    await renderLayout();
    const user = userEvent.setup();
    const opener = screen.getByRole("button", { name: /^Account menu for/ });

    await user.click(opener);
    await user.click(screen.getByRole("menuitem", { name: "Change password" }));
    await user.click(await screen.findByRole("button", { name: "Cancel" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(opener).toHaveFocus();
  });
});
