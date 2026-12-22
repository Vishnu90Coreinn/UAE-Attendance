import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "../../api/auth";
import { useAuth } from "../../contexts/AuthContext";
import { DashboardPage } from "./DashboardPage";
import { spendingSlices } from "./panels";
import * as data from "./useDashboardData";
import * as financeApi from "../../api/finance";
import { previousMonth } from "./useDashboardData";

vi.mock("../../contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("../../api/finance", async (importOriginal) => ({ ...(await importOriginal<typeof financeApi>()), getFinReport: vi.fn(), getFinChequeSummary: vi.fn() }));
vi.mock("../../api/payroll", async (importOriginal) => ({ ...(await importOriginal<object>()), getPayroll: vi.fn() }));
vi.mock("../../api/staff", async (importOriginal) => ({ ...(await importOriginal<object>()), getStaffPayroll: vi.fn() }));
vi.mock("./useDashboardData", async (importOriginal) => ({ ...(await importOriginal<typeof data>()), useDashboardData: vi.fn() }));

const empty = Array.from({ length: 7 }, (_, i) => ({ date: `2026-11-0${i + 1}`, label: `D${i}`, present: 0, absent: 0, onLeave: 0, notRecorded: 5, total: 5 }));
const payrollOf = (netPay: number, period = "2026-11", lines: unknown[] = []) => ({
  status: "ready",
  value: { period, status: "Draft", totals: { netPay, basicPay: 0, overtimePay: 0, totalDeductions: 0 }, lines },
});
const invoice = (over: object) => ({ id: 1, number: "INV-1", status: "Issued", displayStatus: "Issued", isOverdue: false, clientName: "C", project: "", lpoRef: "", invoiceDate: "2020-01-01", dueDate: "2999-01-01", total: 1000, amountPaid: 0, balanceDue: 1000, ...over });

interface Options {
  role?: Role;
  trend?: unknown;
  staff?: object;
  leave?: unknown[];
  invoices?: unknown[];
  lines?: unknown[];
  prev?: unknown;
  current?: string;
  attention?: object;
}

function setup({ role = "Manager", trend = empty, staff = {}, leave = [], invoices = [], lines = [], prev, current = "Draft", attention }: Options = {}) {
  vi.mocked(useAuth).mockReturnValue({ status: "signedIn", user: { id: 1, username: "boss", role }, token: "t", login: vi.fn(), logout: vi.fn() });
  vi.mocked(data.useDashboardData).mockReturnValue({
    trend: { status: "ready", value: trend },
    waiting: { status: "ready", value: { submitted: [], rejected: [], submittedTotal: 0, rejectedTotal: 0 } },
    leave: { status: "ready", value: leave },
    staff: { status: "ready", value: { date: "2026-11-22", dayType: null, total: 4, signedIn: 3, late: 1, absent: 0, outsideOffice: 0, missingSignOut: 0, onLeave: 0, notInYet: 1, attention: [], ...staff } },
    staffLeave: { status: "ready", value: [] },
    invoices: { status: "ready", value: invoices },
    payroll: { status: "ready", value: { period: "2026-11", status: current, totals: { netPay: 1100, basicPay: 0, overtimePay: 0, totalDeductions: 0 }, lines } },
    finance: { status: "ready", value: { totalBalance: 5000, accounts: [{ kind: "Bank", balance: 4000 }, { kind: "Cash", balance: 1000 }], spending: [{ categoryId: 1, name: "Rent", amount: 100, share: 100 }], buckets: [{ start: "2026-10-01", label: "Oct", income: 0, expense: 70 }, { start: "2026-11-01", label: "Nov", income: 200, expense: 100 }] } },
    attention: { status: "ready", value: { overdueBills: { count: 0, amount: 0 }, billsDueSoon: { count: 0, amount: 0 }, overdueCheques: { count: 0, amount: 0 }, chequesDueSoon: { count: 0, amount: 0 }, overdueInvoices: { count: 0, amount: 0 }, pendingApprovals: 0, openMonth: null, vatPeriod: "Oct–Dec", vatDue: "2027-01-28", vatDaysLeft: 90, ...attention } },
    staffPayroll: { status: "ready", value: { totalNet: 0, totalSalary: 0, totalDeductions: 0, rows: [] } },
    prevPayroll: prev ?? { status: "loading" },
    prevStaffPayroll: { status: "ready", value: { totalNet: 0, totalSalary: 0, totalDeductions: 0, rows: [] } },
    updatedAt: null,
    refreshing: false,
    refresh: vi.fn(),
  } as never);
  render(
    <MemoryRouter>
      <DashboardPage />
    </MemoryRouter>,
  );
}

beforeEach(() => vi.resetAllMocks());

const present = empty.map((d) => ({ ...d, present: 5, notRecorded: 0 }));
const todoList = () => screen.getByRole("heading", { name: "To do" }).closest("section")!;

describe("DashboardPage", () => {
  it("lists what needs doing, late things first", () => {
    setup({ staff: { signedIn: 0 }, invoices: [invoice({ isOverdue: true, dueDate: "2020-02-01" })] });
    const links = within(todoList()).getAllByRole("link");
    expect(links[0]).toHaveTextContent("1 invoice overdue");
    expect(links[0]).toHaveTextContent("AED 1,000.00");
    expect(links[0]).toHaveAttribute("href", "/invoices");
    expect(links[1]).toHaveTextContent("Attendance not marked today");
  });

  it("still asks for site attendance when office staff have signed in", () => {
    setup({ staff: { signedIn: 1, total: 1 }, trend: empty });
    expect(within(todoList()).getByRole("link", { name: /Attendance not marked today/ })).toBeInTheDocument();
    const card = screen.getByRole("link", { name: /On the job today/ });
    expect(card).toHaveTextContent("Not marked");
    expect(card).toHaveTextContent("1of 6 recorded");
    expect(card).toHaveTextContent("Site– / 5");
    expect(card).toHaveTextContent("Office1 / 1");
    expect(card).not.toHaveTextContent("%");
  });

  it("says all clear when nothing needs the manager", () => {
    setup({ trend: present });
    expect(screen.getByText(/All clear/)).toBeInTheDocument();
  });

  it("shows the headline figures and the charts", () => {
    setup({ role: "Administrator", trend: present, invoices: [invoice({ balanceDue: 750 })] });
    const row = screen.getByRole("list", { name: "Headline figures" });
    expect(within(row).getByRole("link", { name: /Cash and bank/ })).toHaveTextContent("5,000.00");
    expect(within(row).getByRole("link", { name: /Owed to you/ })).toHaveTextContent("750.00");
    expect(within(row).getByRole("link", { name: /On the job today/ })).toHaveTextContent("8of 9 present");
    expect(within(row).getByRole("link", { name: /Net payroll/ })).toHaveTextContent("1,100.00");
    for (const name of ["Money in and out", "Where money went", "Site attendance, last 7 days", "To do"]) {
      expect(screen.getByRole("heading", { name })).toBeInTheDocument();
    }
  });

  it("says how net payroll moved against last month, and that a draft can still change", () => {
    setup({ prev: payrollOf(1000, "2026-10") });
    const card = screen.getByRole("link", { name: /Net payroll/ });
    expect(card).toHaveTextContent("Up 100.00 on October");
    expect(card).toHaveTextContent("Draft");
  });

  it("shows this month's spending first and lets another period be chosen", async () => {
    const user = userEvent.setup();
    const category = (name: string) => ({ expenseCategories: [{ categoryId: 1, name, amount: 90, count: 1, share: 100 }] }) as never;
    vi.mocked(financeApi.getFinReport).mockImplementation(async (from) => category(from.endsWith("-01-01") && from < "2025" ? "Everything" : "Fuel"));
    setup({ role: "Administrator", trend: present });
    expect(await screen.findByText("Fuel")).toBeInTheDocument();
    const picker = screen.getByRole("combobox", { name: "Spending period" });
    await user.selectOptions(picker, "5y");
    expect(await screen.findByText("Everything")).toBeInTheDocument();
    await user.selectOptions(picker, "12m");
    expect(screen.getByText("Rent")).toBeInTheDocument();
  });

  it("explains each money card with the figures behind it", async () => {
    vi.mocked(financeApi.getFinReport).mockResolvedValue({ totals: { opening: 8000, closing: 5000 }, expenseCategories: [] } as never);
    vi.mocked(financeApi.getFinChequeSummary).mockResolvedValue({ next: [{ direction: "Received", amount: 750, dueDate: "2027-01-04" }] } as never);
    setup({ role: "Administrator", trend: present, invoices: [invoice({ balanceDue: 750, isOverdue: true, dueDate: "2020-02-01" })] });
    const cash = screen.getByRole("link", { name: /Cash and bank/ });
    expect(await within(cash).findByText(/Down 3,000.00 since/)).toBeInTheDocument();
    expect(cash).toHaveTextContent("Bank4,000.00");
    expect(cash).toHaveTextContent("Cash and petty cash1,000.00");
    const owed = screen.getByRole("link", { name: /Owed to you/ });
    expect(await within(owed).findByText("Cheque due 4 Jan")).toBeInTheDocument();
    expect(owed).toHaveTextContent(/\d+ days late/);
    expect(owed).toHaveTextContent("Overdue750.00");
  });

  it("warns of the VAT deadline once it is near", () => {
    setup({ role: "Administrator", trend: present, attention: { vatDaysLeft: 10 } });
    expect(within(todoList()).getByRole("link", { name: /VAT return for Oct–Dec/ })).toHaveAttribute("href", "/finance/vat");
  });

  it("offers one primary action and puts the rest under New", async () => {
    const user = userEvent.setup();
    setup();
    expect(screen.getByRole("link", { name: "Mark attendance" })).toHaveAttribute("href", "/attendance");
    await user.click(screen.getByRole("button", { name: /New/ }));
    expect(screen.getByRole("menuitem", { name: "Add worker" })).toHaveAttribute("href", "/workers?new=1");
    expect(screen.getByRole("menuitem", { name: "New invoice" })).toHaveAttribute("href", "/invoices?new=1");
  });

  it("offers a Viewer no actions", () => {
    setup({ role: "Viewer" });
    expect(screen.queryByRole("link", { name: "Mark attendance" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /New/ })).not.toBeInTheDocument();
  });

  it("switches the quick action off once everybody is marked", () => {
    setup({ trend: present });
    expect(screen.getByRole("button", { name: "Attendance marked" })).toBeDisabled();
  });

  it("lists leave requests oldest first and flags dates that have passed", () => {
    const request = (id: number, name: string, createdUtc: string, startDate: string, endDate: string) => ({ id, workerName: name, leaveType: "Sick Leave", startDate, endDate, days: 2, createdUtc });
    setup({ trend: present, leave: [request(1, "Newer", "2999-01-01T00:00:00Z", "2999-12-14", "2999-12-15"), request(2, "Older", "2020-01-01T00:00:00Z", "2020-01-14", "2020-01-15")] });
    const rows = within(todoList()).getAllByRole("link");
    expect(rows[0]).toHaveTextContent("Older");
    expect(rows[0]).toHaveTextContent("dates have passed");
    expect(rows[1]).toHaveTextContent("Newer");
  });
});

describe("DashboardPage, attendance", () => {
  const day = (date: string, over: object) => ({ date, label: "D", present: 0, absent: 0, onLeave: 0, notRecorded: 0, total: 16, ...over });

  it("shows only the last seven days, each scaled once against the head-count", () => {
    // 2026-11-23 to 30; the 29th is a Sunday.
    const week = Array.from({ length: 8 }, (_, i) => day(`2026-11-${23 + i}`, { present: i === 6 ? 0 : 12, notRecorded: i === 6 ? 16 : 0, absent: i === 7 ? 4 : 0 }));
    setup({ trend: week });
    const panel = screen.getByRole("heading", { name: "Site attendance, last 7 days" }).closest("section")!;
    expect(within(panel).getAllByRole("listitem")).toHaveLength(7);
    expect(panel).not.toHaveTextContent("Mon 23 Nov");
    expect(panel).toHaveTextContent("Sun 29 Nov: Sunday, site off");
    expect(panel).toHaveTextContent("4 absent");
    expect(document.querySelector<HTMLElement>('[data-bar="2026-11-24"]')!.style.height).toBe("75%");
  });

  it("folds the smaller spending categories into Other", () => {
    const list = [50, 20, 10, 8, 7, 5].map((n, i) => ({ categoryId: i, name: `C${i}`, amount: n, share: n }));
    const slices = spendingSlices(list);
    expect(slices).toHaveLength(5);
    expect(slices[4]).toMatchObject({ name: "Other", amount: 12, share: 12 });
  });

  it("says attendance is not marked yet instead of showing 0%", () => {
    setup({ staff: { signedIn: 0 }, trend: empty });
    expect(screen.getByText(/Today: not marked yet/)).toBeInTheDocument();
    expect(screen.queryByText(/0%/)).not.toBeInTheDocument();
  });

  it("shows Sunday as the site's day off", () => {
    setup({ trend: [day("2026-11-21", { present: 16 }), day("2026-11-22", { notRecorded: 16 })] });
    expect(screen.getByText(/Today: sunday off/)).toBeInTheDocument();
  });
});

describe("previousMonth", () => {
  it("steps back across a year end", () => {
    expect(previousMonth("2026-01")).toBe("2025-12");
    expect(previousMonth("2026-12")).toBe("2026-11");
  });
});
