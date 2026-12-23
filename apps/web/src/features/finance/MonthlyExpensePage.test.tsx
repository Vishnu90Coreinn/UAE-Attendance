import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import * as api from "../../api/monthlyExpense";
import type { MonthlyExpense } from "../../api/monthlyExpense";
import { useAuth } from "../../contexts/AuthContext";
import { MonthlyExpensePage } from "./MonthlyExpensePage";
import { changeNote, monthlyExpenseCsv, shiftMonth, tidyAmount } from "./monthlyExpenseSheet";

vi.mock("../../api/monthlyExpense");
vi.mock("../../contexts/AuthContext", () => ({ useAuth: vi.fn() }));
// The guard needs a data router, which the app provides.
vi.mock("../../components/UnsavedChangesGuard", () => ({ UnsavedChangesGuard: () => null }));

const sheet: MonthlyExpense = {
  month: "2026-11", label: "November 2026", saved: false, copiedFrom: "2026-10", updatedBy: null, updatedUtc: null,
  lines: [
    { name: "Salary", note: "", amount: 100, items: [] },
    { name: "SIM", note: "", amount: 200, items: [{ name: "Site phone", reference: "0580000001", amount: 150 }, { name: "Tablet", reference: "", amount: 50 }] },
  ],
  total: 300, previousMonth: "2026-10", previousTotal: 250, salary: { amount: 500, finalised: true },
};

function signIn(role: "Manager" | "Viewer") {
  vi.mocked(useAuth).mockReturnValue({ status: "signedIn", user: { id: 1, username: "u", role }, token: "t", login: vi.fn(), logout: vi.fn() });
}

beforeEach(() => {
  vi.resetAllMocks();
  signIn("Manager");
  vi.mocked(api.getMonthlyExpense).mockResolvedValue(sheet);
});

it("totals what is typed, takes the payroll figure, and saves the breakdown as its own sum", async () => {
  const user = userEvent.setup();
  vi.mocked(api.saveMonthlyExpense).mockResolvedValue({ ...sheet, saved: true, updatedBy: "u" });
  render(<MonthlyExpensePage />);

  await user.click(await screen.findByRole("button", { name: /use payroll figure/i }));
  const card = screen.getByRole("textbox", { name: "Amount, entry 2 of SIM" });
  await user.clear(card);
  await user.type(card, "75");
  expect(screen.getByRole("status")).toHaveTextContent(/AED\s*725\.00/);
  await user.click(screen.getByRole("button", { name: /export/i }));
  expect(screen.getByRole("menuitem", { name: "PDF" })).toBeDisabled();
  await user.keyboard("{Escape}");

  await user.click(screen.getByRole("button", { name: "Save" }));
  const [, lines] = vi.mocked(api.saveMonthlyExpense).mock.calls[0];
  expect(lines.map((l) => l.amount)).toEqual([500, 225]);
  expect(await screen.findByText("Saved by u")).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Unsaved changes" })).not.toBeInTheDocument();
});

it("says what is wrong instead of saving an amount it cannot read", async () => {
  const user = userEvent.setup();
  render(<MonthlyExpensePage />);
  await user.type(await screen.findByRole("textbox", { name: "Amount for Salary" }), "abc");
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Salary: enter amounts of zero or more");
  expect(api.saveMonthlyExpense).not.toHaveBeenCalled();
});

it("shows the partner the saved sheet with nothing to change", async () => {
  signIn("Viewer");
  vi.mocked(api.getMonthlyExpense).mockResolvedValue({ ...sheet, saved: true, updatedBy: "accounts", salary: null });
  render(<MonthlyExpensePage />);
  expect(await screen.findByText("Site phone")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  expect(screen.queryByRole("textbox", { name: "Amount for Salary" })).not.toBeInTheDocument();
});

it("writes amounts the usual way and steps across a year end", () => {
  expect(tidyAmount("12000")).toBe("12,000.00");
  expect(tidyAmount("abc")).toBe("abc");
  expect(shiftMonth("2026-12", 1)).toBe("2027-01");
});

it("compares with the last month and keeps a formula from running in the CSV", () => {
  expect(changeNote(300, 250, "October 2026")).toBe("+ AED 50.00 on October 2026");
  expect(monthlyExpenseCsv({ ...sheet, lines: [{ name: "=1+1", note: "", amount: 1, items: [] }], total: 1 })).toContain("'=1+1");
});
