import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as financeApi from "../../api/finance";
import * as leaveApi from "../../api/leave";
import * as workersApi from "../../api/workers";
import { useAuth } from "../../contexts/AuthContext";
import * as data from "../dashboard/useDashboardData";
import { TodayPage } from "./TodayPage";

vi.mock("../../contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("../../api/finance", async (importOriginal) => ({ ...(await importOriginal<typeof financeApi>()), listFinEntries: vi.fn(), approveFinExpense: vi.fn(), rejectFinExpense: vi.fn() }));
vi.mock("../../api/leave", async (importOriginal) => ({ ...(await importOriginal<typeof leaveApi>()), approveLeave: vi.fn(), rejectLeave: vi.fn() }));
vi.mock("../../api/workers", async (importOriginal) => ({ ...(await importOriginal<typeof workersApi>()), listExpiringDocuments: vi.fn() }));
vi.mock("../dashboard/useDashboardData", async (importOriginal) => ({ ...(await importOriginal<typeof data>()), useDashboardData: vi.fn() }));

const ready = <T,>(value: T) => ({ status: "ready" as const, value });
const quiet = { overdueBills: { count: 0, amount: 0 }, billsDueSoon: { count: 0, amount: 0 }, overdueCheques: { count: 0, amount: 0 }, chequesDueSoon: { count: 0, amount: 0 }, overdueInvoices: { count: 0, amount: 0 }, pendingApprovals: 0, openMonth: null, vatPeriod: "Oct–Dec", vatDue: "2999-01-28", vatDaysLeft: 90 };
const invoice = { id: 1, number: "INV-1", status: "Issued", displayStatus: "Issued", isOverdue: true, clientName: "C", project: "", lpoRef: "", invoiceDate: "2020-01-01", dueDate: "2020-02-01", total: 1000, amountPaid: 0, balanceDue: 1000 };
const request = (id: number, workerName: string, createdUtc: string, startDate: string) => ({ id, workerName, leaveType: "Sick Leave", startDate, endDate: startDate, days: 1, createdUtc });

interface Options {
  invoices?: unknown[];
  leave?: unknown[];
  attention?: object;
  submitted?: { date: string; count: number }[];
}

function setup({ invoices = [], leave = [], attention = {}, submitted = [] }: Options = {}) {
  vi.mocked(useAuth).mockReturnValue({ status: "signedIn", user: { id: 1, username: "boss", role: "Manager" }, token: "t", login: vi.fn(), logout: vi.fn() });
  const refresh = vi.fn();
  vi.mocked(data.useDashboardData).mockReturnValue({
    trend: ready([{ date: "2026-11-01", label: "D", present: 5, absent: 0, onLeave: 0, notRecorded: 0, total: 5 }]),
    waiting: ready({ submitted, rejected: [], submittedTotal: 0, rejectedTotal: 0 }),
    leave: ready(leave),
    staffLeave: ready([]),
    staff: ready({ missingSignOut: 0, outsideOffice: 0 }),
    invoices: ready(invoices),
    payroll: ready({ status: "Draft", lines: [] }),
    attention: ready({ ...quiet, ...attention }),
    refresh,
  } as never);
  render(
    <MemoryRouter>
      <TodayPage />
    </MemoryRouter>,
  );
  return { refresh };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(financeApi.listFinEntries).mockResolvedValue({ items: [] } as never);
});

describe("TodayPage", () => {
  it("puts late things above what is due today", () => {
    setup({ invoices: [invoice], leave: [request(1, "Newer", "2999-01-01T00:00:00Z", "2999-12-14"), request(2, "Older", "2020-01-01T00:00:00Z", "2020-01-14")] });
    const late = screen.getByRole("region", { name: "Overdue" });
    expect(within(late).getByRole("listitem", { name: "1 invoice overdue" })).toHaveTextContent("AED 1,000.00");
    expect(within(late).getByRole("listitem", { name: "Leave request from Older" })).toHaveTextContent("dates have passed");
    expect(within(screen.getByRole("region", { name: "Action required" })).getByRole("listitem", { name: "Leave request from Newer" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("3 items requiring attention/2 pending approvals");
  });

  it("groups old attendance as overdue and ended periods as action required", () => {
    setup({ submitted: [{ date: "2020-01-01", count: 12 }], attention: { openMonth: "November 2026" } });
    expect(within(screen.getByRole("region", { name: "Overdue" })).getByRole("listitem", { name: "Attendance awaiting approval" })).toHaveTextContent("12 entries");
    expect(within(screen.getByRole("region", { name: "Action required" })).getByRole("listitem", { name: "Close November 2026" })).toBeInTheDocument();
  });

  it("shows overdue VAT with a positive overdue age", () => {
    setup({ attention: { vatDaysLeft: -3 } });
    expect(within(screen.getByRole("region", { name: "Overdue" })).getByRole("listitem")).toHaveTextContent("3 days overdue");
  });

  it("filters the list without losing the approval total", async () => {
    const user = userEvent.setup();
    setup({ invoices: [invoice], leave: [request(7, "Sam", "2999-01-01T00:00:00Z", "2999-12-14")] });
    await user.click(screen.getByRole("button", { name: "Approvals 1" }));
    expect(screen.queryByRole("listitem", { name: "1 invoice overdue" })).not.toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "Leave request from Sam" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("2 items requiring attention");
  });

  it("warns of the VAT deadline once it is near", () => {
    setup({ attention: { vatDaysLeft: 10 } });
    expect(screen.getByRole("link", { name: "Open VAT: VAT return for Oct–Dec" })).toHaveAttribute("href", "/finance/vat");
  });

  it("lists expired and expiring documents, linked to the profile", async () => {
    vi.mocked(workersApi.listExpiringDocuments).mockResolvedValue([
      { workerId: 4, workerCode: "EMP-4", workerName: "Ali", document: "Visa", expiry: "2026-12-01", daysLeft: -3 },
      { workerId: 4, workerCode: "EMP-4", workerName: "Ali", document: "Emirates ID", expiry: "2026-12-28", daysLeft: 24 },
    ]);
    setup();
    const late = await screen.findByRole("region", { name: "Overdue" });
    expect(within(late).getByRole("listitem", { name: "Visa of Ali expired 3 days ago" })).toHaveTextContent("EMP-4");
    expect(screen.getByRole("link", { name: "Open documents: Emirates ID of Ali expires in 24 days" })).toHaveAttribute("href", "/workers/4?tab=documents");
  });

  it("tells cheques to fund apart from cheques to deposit", () => {
    const one = { count: 1, amount: 150 };
    setup({ attention: { issuedDueSoon: one, toDeposit: one } });
    expect(screen.getByRole("listitem", { name: "1 cheque to fund within 7 days" })).toHaveTextContent("keep funds in the bank");
    expect(screen.getByRole("listitem", { name: "1 cheque to deposit" })).toBeInTheDocument();
  });

  it("says all clear when nothing is waiting", () => {
    setup();
    expect(screen.getByText("All clear")).toBeInTheDocument();
  });

  it("approves leave on the row and takes it off the list", async () => {
    const user = userEvent.setup();
    vi.mocked(leaveApi.approveLeave).mockResolvedValue({} as never);
    const { refresh } = setup({ leave: [request(7, "Sam", "2999-01-01T00:00:00Z", "2999-12-14")] });
    await user.click(screen.getByRole("button", { name: "Approve: Leave request from Sam" }));
    await waitFor(() => expect(screen.queryByRole("listitem", { name: "Leave request from Sam" })).not.toBeInTheDocument());
    expect(leaveApi.approveLeave).toHaveBeenCalledWith(7);
    expect(refresh).toHaveBeenCalled();
  });

  it("asks before rejecting leave", async () => {
    const user = userEvent.setup();
    vi.mocked(leaveApi.rejectLeave).mockResolvedValue({} as never);
    setup({ leave: [request(7, "Sam", "2999-01-01T00:00:00Z", "2999-12-14")] });
    await user.click(screen.getByRole("button", { name: "Reject: Leave request from Sam" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(leaveApi.rejectLeave).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Reject: Leave request from Sam" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Reject" }));
    await waitFor(() => expect(leaveApi.rejectLeave).toHaveBeenCalledWith(7));
  });

  it("lists staff expenses one by one and asks why before rejecting", async () => {
    const user = userEvent.setup();
    vi.mocked(financeApi.listFinEntries).mockResolvedValue({ items: [{ id: 4, entryNo: "EXP-4", entryDate: "2026-11-01", categoryName: "Fuel", party: "ADNOC", amount: 120 }] } as never);
    vi.mocked(financeApi.rejectFinExpense).mockResolvedValue({} as never);
    setup({ attention: { pendingApprovals: 1 } });
    const row = await screen.findByRole("listitem", { name: "Expense from ADNOC" });
    expect(row).toHaveTextContent("AED 120.00");
    expect(screen.queryByRole("listitem", { name: /staff expense/ })).not.toBeInTheDocument();
    await user.click(within(row).getByRole("button", { name: "Reject: Expense from ADNOC" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByRole("textbox", { name: "Reason" }), "No receipt");
    await user.click(within(dialog).getByRole("button", { name: "Reject" }));
    await waitFor(() => expect(financeApi.rejectFinExpense).toHaveBeenCalledWith(4, "No receipt"));
  });
});
