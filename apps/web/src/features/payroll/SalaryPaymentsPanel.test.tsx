import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import * as salariesApi from "../../api/salaries";
import type { SalaryLine, SalaryPaid } from "../../api/salaries";
import * as financeApi from "../../api/finance";
import { useAuth } from "../../contexts/AuthContext";
import { downloadVouchers } from "../finance/voucherPdf";
import { SalaryPaymentsPanel } from "./SalaryPaymentsPanel";

vi.mock("../../api/salaries");
vi.mock("../../api/finance");
vi.mock("../finance/voucherPdf", () => ({ downloadVouchers: vi.fn() }));
vi.mock("../../contexts/AuthContext", () => ({ useAuth: vi.fn() }));

const line = (over: Partial<SalaryLine>): SalaryLine => ({ workerId: 1, workerCode: "EMP-001", name: "Ahmed Khan", netPay: 1000, advanceRecovered: 0, defaultMethod: "Bank", paid: null, ...over });
const paid = (over: Partial<SalaryPaid> = {}): SalaryPaid => ({ paymentId: 5, method: "Bank", paidDate: "2026-11-01", amount: 1000, entryId: 70, entryNo: "EXP-000070", voucherCode: "PV-0009", voucherId: 9, attachments: [], ...over });
const month = (lines: SalaryLine[], isFinalised = true) => ({ month: "2026-10", category: "Worker" as const, isFinalised, lines });

function signIn(role: "HR" | "Viewer") {
  vi.mocked(useAuth).mockReturnValue({ status: "signedIn", user: { id: 1, username: "u", role }, token: "t", login: vi.fn(), logout: vi.fn() });
}
const open = () => render(<MemoryRouter><SalaryPaymentsPanel month="2026-10" category="Worker" /></MemoryRouter>);

beforeEach(() => {
  vi.resetAllMocks();
  signIn("HR");
  vi.mocked(financeApi.listFinAccounts).mockResolvedValue([
    { id: 1, name: "RAKBANK", kind: "Bank", isActive: true } as financeApi.FinAccount,
    { id: 2, name: "Main cash", kind: "Cash", isActive: true } as financeApi.FinAccount,
  ]);
});

it("pays by each person's method and prints the cash vouchers", async () => {
  const lines = [line({}), line({ workerId: 2, workerCode: "EMP-002", name: "Sara Ali", netPay: 500, defaultMethod: "Cash", advanceRecovered: 100 })];
  vi.mocked(salariesApi.getSalaries).mockResolvedValueOnce(month(lines)).mockResolvedValue(month([
    line({ paid: paid() }),
    line({ workerId: 2, name: "Sara Ali", paid: paid({ paymentId: 6, method: "Cash", amount: 500, entryId: 71, voucherId: 10 }) }),
  ]));
  vi.mocked(salariesApi.paySalaries).mockResolvedValue({ people: 2, total: 1500, entryIds: [70, 71] });
  const user = userEvent.setup();
  open();

  await user.click(await screen.findByRole("button", { name: "Pay salaries" }));
  const dialog = await screen.findByRole("dialog", { name: "Pay salaries" });
  expect(within(dialog).getByText("Bank AED 1,000.00 (1) · Cash AED 500.00 (1)")).toBeInTheDocument();
  expect(within(dialog).getByText(/advance 100.00 already taken off/)).toBeInTheDocument();
  await user.click(within(dialog).getByRole("button", { name: "Record payment" }));

  await waitFor(() => expect(salariesApi.paySalaries).toHaveBeenCalledWith(expect.objectContaining({
    month: "2026-10", category: "Worker", bankAccountId: 1, cashAccountId: 2, rows: [{ workerId: 1, method: "Bank" }, { workerId: 2, method: "Cash" }],
  })));
  await waitFor(() => expect(downloadVouchers).toHaveBeenCalledWith([10], "Salary-vouchers-2026-10.pdf"));
});

it("says that voiding a bank payment unpays everyone in the same transfer", async () => {
  vi.mocked(salariesApi.getSalaries).mockResolvedValue(month([line({ paid: paid() }), line({ workerId: 2, name: "Sara Ali", paid: paid({ paymentId: 6 }) })]));
  const user = userEvent.setup();
  open();

  await user.click(await screen.findByRole("button", { name: "Void salary payment of Ahmed Khan" }));
  expect(await screen.findByText(/All 2 will be marked not paid/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Pay salaries" })).not.toBeInTheDocument();
});

it("gives the Partner the list with nothing to pay or void", async () => {
  signIn("Viewer");
  vi.mocked(salariesApi.getSalaries).mockResolvedValue(month([line({}), line({ workerId: 2, name: "Sara Ali", paid: paid() })]));
  open();

  await screen.findByRole("listitem", { name: "Salary of Sara Ali" });
  expect(screen.queryByRole("button", { name: /Pay salaries|Void/ })).not.toBeInTheDocument();
  expect(financeApi.listFinAccounts).not.toHaveBeenCalled();
});
