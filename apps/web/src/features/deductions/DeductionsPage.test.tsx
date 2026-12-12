import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as advancesApi from "../../api/advances";
import type { SalaryAdvanceMonth } from "../../api/advances";
import * as deductionsApi from "../../api/deductions";
import * as requestsApi from "../../api/deductionRequests";
import type { DeductionRequest } from "../../api/deductionRequests";
import * as financeApi from "../../api/finance";
import { ApiError } from "../../api/client";
import type { MonthDeductions } from "../../api/deductions";
import { useAuth } from "../../contexts/AuthContext";
import { DeductionsPage } from "./DeductionsPage";
import { AppToaster } from "../../ui";
import { downloadVouchers } from "../finance/voucherPdf";

vi.mock("../../api/deductions");
vi.mock("../../api/deductionRequests");
vi.mock("../../api/advances");
vi.mock("../../api/finance");
vi.mock("../finance/voucherPdf", () => ({ downloadVouchers: vi.fn() }));
vi.mock("../../contexts/AuthContext", () => ({ useAuth: vi.fn() }));

const types = [
  { id: 1, name: "Advance / Loan", isActive: true },
  { id: 2, name: "Other Deductions", isActive: true },
];

function monthData(overrides: Partial<MonthDeductions> = {}): MonthDeductions {
  return {
    month: "2026-10",
    isFinalised: false,
    types,
    workers: [
      { workerId: 1, workerCode: "EMP-001", fullName: "Ahmed Khan", isActive: true, entries: [] },
    ],
    ...overrides,
  };
}

const advanceMonth = (over: Partial<SalaryAdvanceMonth> = {}): SalaryAdvanceMonth => ({
  month: "2026-10", isFinalised: false, advances: [],
  workers: [{ workerId: 1, workerCode: "EMP-001", fullName: "Ahmed Khan", category: "Worker", monthlySalary: 1500, isSelf: false }],
  ...over,
});
const advance = { entryId: 7, entryNo: "EXP-000040", workerId: 1, workerCode: "EMP-001", workerName: "Ahmed Khan", date: "2026-10-02", amount: 400, accountName: "Main cash", purpose: "Salary advance for October 2026", status: "Active" as const, voidReason: null, voucherCode: "PV-0012", voucherId: 12, attachments: [], isSelf: false };

// Results of actions are said in toasts, which need the toaster App mounts.
beforeEach(() => {
  render(<AppToaster />);
});

beforeEach(() => {
  window.matchMedia = ((query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

beforeEach(() => {
  // The page opens on the current month; pin the date (not the timers) so the fixtures' 2026-10 stays the current month.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-15T08:00:00Z") });
  vi.resetAllMocks();
  vi.mocked(useAuth).mockReturnValue({
    status: "signedIn",
    user: { id: 1, username: "u", role: "Manager" },
    token: "t",
    login: vi.fn(),
    logout: vi.fn(),
  });
  vi.mocked(deductionsApi.listDeductionTypes).mockResolvedValue(types);
  vi.mocked(deductionsApi.getDeductions).mockResolvedValue(monthData());
  vi.mocked(requestsApi.getDeductionRequests).mockResolvedValue([]);
  vi.mocked(advancesApi.getAdvances).mockResolvedValue(advanceMonth());
  vi.mocked(financeApi.listFinAccounts).mockResolvedValue([{ id: 3, name: "Main cash", kind: "Cash", isActive: true } as financeApi.FinAccount]);
});

afterEach(() => {
  vi.useRealTimers();
});

function renderPage() {
  const router = createMemoryRouter([{ path: "/deductions", element: <DeductionsPage /> }], { initialEntries: ["/deductions"] });
  return render(<RouterProvider router={router} />);
}

const signIn = (role: "HR" | "Viewer") => vi.mocked(useAuth).mockReturnValue({ status: "signedIn", user: { id: 3, username: "u", role }, token: "t", login: vi.fn(), logout: vi.fn() });

const people = () => monthData({
  workers: [
    { workerId: 1, workerCode: "EMP-001", fullName: "Ahmed Khan", isActive: true, fromAdvances: true, entries: [{ deductionTypeId: 1, amount: 400, note: "Salary advance 02 Oct" }] },
    { workerId: 2, workerCode: "OFF-002", fullName: "Sara Ali", category: "Employee", isActive: true, entries: [{ deductionTypeId: 2, amount: 25, note: "Fine" }] },
    { workerId: 3, workerCode: "EMP-003", fullName: "Nothing Taken", isActive: true, entries: [] },
  ],
});

async function openPerson(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByRole("button", { name: new RegExp(`^${name}`) }));
  return screen.findByRole("dialog", { name });
}

it("shows the month's totals and one row for each person, and narrows the list", async () => {
  vi.mocked(deductionsApi.getDeductions).mockResolvedValue(people());
  vi.mocked(advancesApi.getAdvances).mockResolvedValue(advanceMonth({ advances: [advance] }));
  const user = userEvent.setup();
  renderPage();

  expect(await screen.findByText("425.00")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Signed copy missing: 1/ })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /With deductions 2/ }));
  expect(screen.queryByRole("button", { name: /^Nothing Taken/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Office" }));
  expect(screen.queryByRole("button", { name: /^Ahmed Khan/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /Signed copy missing/ }));
  expect(screen.getByRole("button", { name: /^Ahmed Khan/ })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Sara Ali/ })).not.toBeInTheDocument();
});

it("adds a deduction from the person's panel, keeping the advance figure", async () => {
  vi.mocked(deductionsApi.getDeductions).mockResolvedValue(people());
  vi.mocked(deductionsApi.addDeductions).mockResolvedValue({ applied: 1, pending: 0, month: people() });
  const user = userEvent.setup();
  renderPage();
  const panel = await openPerson(user, "Ahmed Khan");

  await user.click(within(panel).getByRole("button", { name: "Add deduction" }));
  await user.type(within(panel).getByLabelText("Amount (AED)"), "50");
  await user.click(within(panel).getByRole("button", { name: "Save deduction" }));
  expect(within(panel).getByRole("alert")).toHaveTextContent("Enter the reason");
  expect(deductionsApi.addDeductions).not.toHaveBeenCalled();

  await user.type(within(panel).getByLabelText("Reason"), "Uniform");
  await user.click(within(panel).getByRole("button", { name: "Save deduction" }));
  await waitFor(() => expect(deductionsApi.addDeductions).toHaveBeenCalledWith("2026-10", 2, [{ workerId: 1, amount: 50, note: "Uniform" }]));
  expect(await screen.findByText("Deductions saved for Ahmed Khan.")).toBeInTheDocument();
});

it("edits a deduction in place, and removes one only after asking", async () => {
  vi.mocked(deductionsApi.getDeductions).mockResolvedValue(people());
  vi.mocked(deductionsApi.saveDeductions).mockResolvedValue(people());
  const user = userEvent.setup();
  renderPage();
  const panel = await openPerson(user, "Sara Ali");

  await user.click(within(panel).getByRole("button", { name: "Edit Other Deductions" }));
  const amountBox = within(panel).getByLabelText("Amount (AED)");
  expect(amountBox).toHaveValue(25);
  await user.clear(amountBox);
  await user.type(amountBox, "30");
  await user.click(within(panel).getByRole("button", { name: "Save deduction" }));
  await waitFor(() => expect(deductionsApi.saveDeductions).toHaveBeenLastCalledWith("2026-10", [{ workerId: 2, entries: [{ deductionTypeId: 2, amount: 30, note: "Fine" }] }]));

  await user.click(await within(panel).findByRole("button", { name: "Remove Other Deductions" }));
  expect(deductionsApi.saveDeductions).toHaveBeenCalledTimes(1);
  await user.click(within(panel).getByRole("button", { name: "Yes, remove" }));
  await waitFor(() => expect(deductionsApi.saveDeductions).toHaveBeenLastCalledWith("2026-10", [{ workerId: 2, entries: [] }]));
});

it("shows the person's advances in the panel and asks before losing typing", async () => {
  vi.mocked(deductionsApi.getDeductions).mockResolvedValue(people());
  vi.mocked(advancesApi.getAdvances).mockResolvedValue(advanceMonth({ advances: [advance] }));
  const user = userEvent.setup();
  renderPage();
  const panel = await openPerson(user, "Ahmed Khan");

  expect(within(panel).getByRole("link", { name: "Print voucher for EXP-000040" })).toHaveAttribute("href", "/finance/vouchers?entryId=7");
  expect(within(panel).getByRole("button", { name: "Void EXP-000040" })).toBeInTheDocument();
  await user.click(within(panel).getByRole("button", { name: "Add deduction" }));
  await user.type(within(panel).getByLabelText("Amount (AED)"), "5");
  await user.click(within(panel).getByRole("button", { name: "Close" }));
  await user.click(within(panel).getByRole("button", { name: "Discard changes" }));
  expect(screen.queryByRole("dialog", { name: "Ahmed Khan" })).not.toBeInTheDocument();
});

it("removes an old Advance / Loan figure that has no voucher", async () => {
  vi.mocked(deductionsApi.getDeductions).mockResolvedValue(monthData({
    workers: [{ workerId: 1, workerCode: "EMP-001", fullName: "Ahmed Khan", isActive: true, entries: [{ deductionTypeId: 1, amount: 200, note: "Old advance" }] }],
  }));
  vi.mocked(deductionsApi.saveDeductions).mockResolvedValue(monthData());
  const user = userEvent.setup();
  renderPage();
  const panel = await openPerson(user, "Ahmed Khan");

  await user.click(within(panel).getByRole("button", { name: "Remove it" }));
  await waitFor(() => expect(deductionsApi.saveDeductions).toHaveBeenCalledWith("2026-10", [{ workerId: 1, entries: [] }]));
});

it("locks the panel for a finalised month", async () => {
  vi.mocked(deductionsApi.getDeductions).mockResolvedValue(monthData({ isFinalised: true }));
  const user = userEvent.setup();
  renderPage();

  expect(await screen.findByText(/this month is finalised/i)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Give advances" })).not.toBeInTheDocument();
  const panel = await openPerson(user, "Ahmed Khan");
  expect(within(panel).queryByRole("button", { name: /Add deduction|^Edit |^Remove / })).not.toBeInTheDocument();
  expect(within(panel).queryByRole("button", { name: "Save deductions" })).not.toBeInTheDocument();
});

it("gives a Viewer the figures and vouchers with nothing to change", async () => {
  signIn("Viewer");
  vi.mocked(deductionsApi.getDeductions).mockResolvedValue(people());
  vi.mocked(advancesApi.getAdvances).mockResolvedValue(advanceMonth({ advances: [advance] }));
  const user = userEvent.setup();
  renderPage();

  const panel = await openPerson(user, "Ahmed Khan");
  expect(within(panel).queryByRole("button", { name: /Void|Add deduction|^Edit |^Remove |Give advance/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Deduction types" })).not.toBeInTheDocument();
  expect(financeApi.listFinAccounts).not.toHaveBeenCalled();
});

it("lets HR manage deduction types out of the way of the list", async () => {
  signIn("HR");
  vi.mocked(deductionsApi.createDeductionType).mockResolvedValue({ id: 3, name: "Medical", isActive: true });
  const user = userEvent.setup();
  renderPage();

  await user.click(await screen.findByRole("button", { name: "Deduction types" }));
  const dialog = await screen.findByRole("dialog", { name: "Deduction types" });
  await user.type(within(dialog).getByLabelText("New deduction type"), "Medical");
  await user.click(within(dialog).getByRole("button", { name: "Add type" }));
  expect(await within(dialog).findByRole("button", { name: /Medical/ })).toBeInTheDocument();
});

it("gives advances to several people in one save, warns above salary, and prints their vouchers", async () => {
  vi.mocked(advancesApi.getAdvances).mockResolvedValue(advanceMonth({
    advances: [],
    workers: [
      { workerId: 1, workerCode: "EMP-001", fullName: "Ahmed Khan", category: "Worker", monthlySalary: 1500, isSelf: false },
      { workerId: 2, workerCode: "OFF-002", fullName: "Sara Ali", category: "Employee", monthlySalary: 3000, isSelf: false },
      { workerId: 3, workerCode: "EMP-003", fullName: "Left Blank", category: "Worker", monthlySalary: 1000, isSelf: false },
    ],
  }));
  vi.mocked(advancesApi.giveAdvances).mockResolvedValue({ entries: [{ entryId: 7, entryNo: "EXP-000040", workerId: 1 }, { entryId: 8, entryNo: "EXP-000041", workerId: 2 }] });
  const user = userEvent.setup();
  renderPage();
  await user.click(await screen.findByRole("button", { name: "Give advances" }));
  const dialog = await screen.findByRole("dialog", { name: "Give salary advances" });
  await user.type(within(dialog).getByLabelText("Advance for Ahmed Khan"), "2000");
  expect(within(dialog).getByText(/more than the monthly salary/i)).toBeInTheDocument();
  await user.clear(within(dialog).getByLabelText("Advance for Ahmed Khan"));
  await user.type(within(dialog).getByLabelText("Advance for Ahmed Khan"), "400{Enter}");
  expect(advancesApi.giveAdvances).not.toHaveBeenCalled();
  expect(within(dialog).getByLabelText("Advance for Sara Ali")).toHaveFocus();
  await user.keyboard("250");
  expect(within(dialog).getByText("2 people · AED 650.00")).toBeInTheDocument();

  vi.mocked(advancesApi.getAdvances).mockResolvedValue(advanceMonth({ advances: [advance, { ...advance, entryId: 8, entryNo: "EXP-000041", voucherId: 13 }] }));
  await user.click(within(dialog).getByRole("button", { name: "Save and print vouchers" }));

  await waitFor(() => expect(advancesApi.giveAdvances).toHaveBeenCalledWith({
    date: "2026-10-15", note: "", rows: [{ workerId: 1, amount: 400, accountId: 3 }, { workerId: 2, amount: 250, accountId: 3 }],
  }));
  await waitFor(() => expect(downloadVouchers).toHaveBeenCalledWith([12, 13], "Advance-vouchers-2026-10.pdf"));
});

it("marks the row the server refused and keeps what was typed", async () => {
  vi.mocked(advancesApi.giveAdvances).mockRejectedValue(new ApiError(400, "Invalid", undefined, undefined, { "rows[0].amount": ["Enter a smaller amount."] }));
  const user = userEvent.setup();
  renderPage();
  await user.click(await screen.findByRole("button", { name: "Give advances" }));
  const dialog = await screen.findByRole("dialog", { name: "Give salary advances" });
  await user.type(within(dialog).getByLabelText("Advance for Ahmed Khan"), "400");
  await user.click(within(dialog).getByRole("button", { name: "Save and print vouchers" }));

  expect(await within(dialog).findByText("Enter a smaller amount.")).toBeInTheDocument();
  expect(within(dialog).getByText(/Nothing was saved/)).toBeInTheDocument();
  expect(within(dialog).getByLabelText("Advance for Ahmed Khan")).toHaveValue("400");
});


it("adds a deduction to several people at once, on top of what they already have", async () => {
  vi.mocked(deductionsApi.getDeductions).mockResolvedValue(people());
  vi.mocked(deductionsApi.addDeductions).mockResolvedValue({ applied: 2, pending: 0, month: people() });
  const user = userEvent.setup();
  renderPage();
  await user.click(await screen.findByRole("button", { name: "Add deductions" }));
  const dialog = await screen.findByRole("dialog", { name: "Add deductions" });

  await user.type(within(dialog).getByLabelText("Amount for Ahmed Khan"), "10{Enter}");
  expect(within(dialog).getByLabelText("Amount for Sara Ali")).toHaveFocus();
  await user.keyboard("15");
  expect(within(dialog).getByText(/will be 40.00/)).toBeInTheDocument();
  await user.click(within(dialog).getByRole("button", { name: "Save deductions" }));
  expect(deductionsApi.addDeductions).not.toHaveBeenCalled();
  expect(within(dialog).getAllByText("Enter the reason, above or on this row.")).toHaveLength(2);

  await user.type(within(dialog).getByLabelText("Reason for everyone"), "Damaged tool");
  await user.click(within(dialog).getByRole("button", { name: "Save deductions" }));
  // Only the amounts typed are sent; the server adds them to what is there and keeps both reasons.
  await waitFor(() => expect(deductionsApi.addDeductions).toHaveBeenCalledWith("2026-10", 2, [
    { workerId: 1, amount: 10, note: "Damaged tool" },
    { workerId: 2, amount: 15, note: "Damaged tool" },
  ]));
  expect(await screen.findByText("Deductions added for 2 people, AED 25.00.")).toBeInTheDocument();
});

const request = (over: Partial<DeductionRequest> = {}): DeductionRequest => ({
  id: 5, kind: "Deduction", workerId: 1, workerCode: "EMP-001", workerName: "Ahmed Khan", typeName: "Other Deductions", amount: 30, note: "Lost helmet",
  date: null, accountName: null, status: "Pending", requestedBy: "hr1", requestedUtc: "2026-10-10T08:00:00Z", decidedBy: null, decidedUtc: null,
  decisionNote: null, entryId: null, mine: false, canDecide: true, ...over,
});

it("lets HR send deductions for approval, and withdraw one", async () => {
  signIn("HR");
  vi.mocked(deductionsApi.getDeductions).mockResolvedValue(people());
  vi.mocked(deductionsApi.addDeductions).mockResolvedValue({ applied: 0, pending: 1, month: people() });
  vi.mocked(requestsApi.getDeductionRequests).mockResolvedValue([request({ mine: true, canDecide: false, requestedBy: "u" })]);
  vi.mocked(requestsApi.withdrawDeductionRequest).mockResolvedValue({});
  const user = userEvent.setup();
  renderPage();

  const waiting = await screen.findByRole("region", { name: "Waiting for approval" });
  expect(within(waiting).getByText("Added by you")).toBeInTheDocument();
  expect(within(waiting).queryByRole("button", { name: /Approve/ })).not.toBeInTheDocument();
  await user.click(within(waiting).getByRole("button", { name: "Withdraw Other Deductions for Ahmed Khan" }));
  await waitFor(() => expect(requestsApi.withdrawDeductionRequest).toHaveBeenCalledWith(5));

  await user.click(screen.getByRole("button", { name: "Add deductions" }));
  const dialog = await screen.findByRole("dialog", { name: "Add deductions" });
  expect(within(dialog).getByText(/A manager approves these/)).toBeInTheDocument();
  await user.type(within(dialog).getByLabelText("Reason for everyone"), "Damaged tool");
  await user.type(within(dialog).getByLabelText("Amount for Ahmed Khan"), "10");
  await user.click(within(dialog).getByRole("button", { name: "Send for approval" }));
  expect(await screen.findByText("Deductions for 1 person, AED 10.00 sent to a manager for approval.")).toBeInTheDocument();
});

it("lets a manager approve, or reject with a reason", async () => {
  vi.mocked(requestsApi.getDeductionRequests).mockResolvedValue([
    request(),
    request({ id: 6, kind: "Advance", typeName: "Advance / Loan", amount: 200, note: "", date: "2026-10-09", accountName: "Main cash" }),
  ]);
  vi.mocked(requestsApi.approveDeductionRequest).mockResolvedValue({});
  vi.mocked(requestsApi.rejectDeductionRequest).mockResolvedValue({});
  const user = userEvent.setup();
  renderPage();

  const waiting = await screen.findByRole("region", { name: "Waiting for your approval" });
  expect(within(waiting).getByText("2 items · AED 230.00")).toBeInTheDocument();
  await user.click(within(waiting).getByRole("button", { name: "Approve Other Deductions for Ahmed Khan" }));
  await waitFor(() => expect(requestsApi.approveDeductionRequest).toHaveBeenCalledWith(5));

  await user.click(within(waiting).getByRole("button", { name: "Reject Salary advance for Ahmed Khan" }));
  const reject = await screen.findByRole("dialog", { name: /Reject salary advance/ });
  await user.type(within(reject).getByRole("textbox"), "Already paid in cash");
  await user.click(within(reject).getByRole("button", { name: "Reject" }));
  await waitFor(() => expect(requestsApi.rejectDeductionRequest).toHaveBeenCalledWith(6, "Already paid in cash"));
});
