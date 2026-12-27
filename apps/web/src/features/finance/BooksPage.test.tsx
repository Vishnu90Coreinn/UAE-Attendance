import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import * as financeApi from "../../api/finance";
import type { LedgerAccount, LedgerCheckResult } from "../../api/finance";
import { useAuth } from "../../contexts/AuthContext";
import { BooksPage } from "./BooksPage";
import { todayInUae } from "./financeFormat";
import { AppToaster } from "../../ui";

vi.mock("../../api/finance");
vi.mock("../../contexts/AuthContext", () => ({ useAuth: vi.fn() }));

const account = (over: Partial<LedgerAccount>): LedgerAccount => ({ id: 1, code: "1100", name: "RAKBANK Current", type: "Asset", isActive: true, isSystem: false, debit: 0, credit: 0, balance: 0, ...over });
const trial = {
  asOf: "2026-11-25", totalDebit: 12_500, totalCredit: 12_500, balanced: true,
  accounts: [
    account({ debit: 10_162, credit: 0, balance: 10_162 }),
    account({ id: 2, code: "3900", name: "Opening balance equity", type: "Equity", isSystem: true, credit: 10_162, balance: 10_162 }),
    account({ id: 3, code: "5010", name: "Office Rent", type: "Expense", debit: 2_338, balance: 2_338 }),
  ],
};
const agree: LedgerCheckResult = { allAgree: true, journals: 4, totalDebit: 12_500, totalCredit: 12_500, checks: [{ name: "Account balance", subject: "RAKBANK Current", ledger: 10_162, screens: 10_162, agrees: true }] };

// Results of actions are said in toasts, which need the toaster App mounts.
beforeEach(() => {
  render(<AppToaster />);
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(useAuth).mockReturnValue({ status: "signedIn", user: { id: 1, username: "u", role: "Manager" }, token: "t", login: vi.fn(), logout: vi.fn() });
  vi.mocked(financeApi.getLedgerChart).mockResolvedValue(trial.accounts);
  vi.mocked(financeApi.getLedgerTrialBalance).mockResolvedValue(trial);
  vi.mocked(financeApi.getLedgerCheck).mockResolvedValue(agree);
  // Records opens on the ledger, which reads the first account at once.
  vi.mocked(financeApi.getLedgerStatement).mockResolvedValue({ account: trial.accounts[0], from: "2026-01-01", to: "2026-11-25", opening: 0, closing: 0, lines: [] });
});


const GROUP_OF: Record<string, string> = { Journals: "Records", "Chart of accounts": "Setup" };

/** Opens a view's group tab and returns the view's own tab. */
async function view(name: string) {
  const nav = await screen.findByRole("navigation", { name: "Books views" });
  fireEvent.click(within(nav).getByRole("button", { name: GROUP_OF[name] }));
  return within(nav).getByRole("button", { name });
}

it("withholds trial balance downloads while a newly selected date is loading", async () => {
  let finish!: (value: typeof trial) => void;
  vi.mocked(financeApi.getLedgerTrialBalance).mockReset().mockResolvedValueOnce({ ...trial, asOf: todayInUae() }).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  render(<BooksPage />, { wrapper: MemoryRouter });
  await screen.findByRole("button", { name: /^Export/ });
  fireEvent.change(screen.getByLabelText("Trial balance as at"), { target: { value: "2026-10-31" } });
  await waitFor(() => expect(financeApi.getLedgerTrialBalance).toHaveBeenLastCalledWith("2026-10-31"));
  expect(screen.queryByRole("button", { name: /^Export/ })).not.toBeInTheDocument();
  await act(async () => finish({ ...trial, asOf: "2026-10-31" }));
  expect(await screen.findByRole("button", { name: /^Export/ })).toBeInTheDocument();
});

it("shows the trial balance grouped by type, with equal totals", async () => {
  render(<BooksPage />, { wrapper: MemoryRouter });

  expect(await screen.findByText("The books agree with the finance screens")).toBeInTheDocument();
  expect(screen.getByText("RAKBANK Current")).toBeInTheDocument();
  expect(screen.getByText("Opening balance equity")).toBeInTheDocument();
  expect(screen.getAllByText("12,500.00")).toHaveLength(2);
  expect(screen.queryByText(/does not balance/)).not.toBeInTheDocument();
});

it("refreshes the books without posting and only syncs on the explicit action", async () => {
  const user = userEvent.setup();
  vi.mocked(financeApi.syncLedger).mockResolvedValue({ posted: 1, reversed: 0 });
  render(<BooksPage />, { wrapper: MemoryRouter });

  await user.click(await screen.findByRole("button", { name: "Check again" }));
  expect(financeApi.syncLedger).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Sync books" }));
  expect(await screen.findByText("Books synchronized. Posted 1 and reversed 0 journals.")).toBeInTheDocument();
  expect(financeApi.syncLedger).toHaveBeenCalledTimes(1);
});

it("says exactly where the books and the screens disagree", async () => {
  vi.mocked(financeApi.getLedgerCheck).mockResolvedValue({ ...agree, allAgree: false, checks: [{ name: "Account balance", subject: "Main cash", ledger: 100, screens: 90, agrees: false }] });
  render(<BooksPage />, { wrapper: MemoryRouter });

  const chip = await screen.findByRole("button", { name: /The books and the finance screens disagree/ });
  expect(within(chip).getByLabelText("1 differences")).toBeInTheDocument();
  expect(screen.queryByText(/Account balance \(Main cash\)/)).not.toBeInTheDocument();   // folded away until asked for
  fireEvent.click(chip);
  expect(chip).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText(/Account balance \(Main cash\): books 100.00, screens 90.00/)).toBeInTheDocument();
});

it("folds the classification warnings into a chip with their count, opening the same wording", async () => {
  vi.mocked(financeApi.getLedgerCheck).mockResolvedValue({ ...agree, warnings: ["An expense line is described as a deposit.", "A receipt is described as an advance."] });
  render(<BooksPage />, { wrapper: MemoryRouter });
  const chip = await screen.findByRole("button", { name: /Accounting classifications to review/ });
  expect(within(chip).getByText("2")).toBeInTheDocument();
  expect(screen.queryByText("A receipt is described as an advance.")).not.toBeInTheDocument();
  fireEvent.click(chip);
  expect(screen.getByText("A receipt is described as an advance.")).toBeInTheDocument();
  fireEvent.click(chip);
  expect(screen.queryByText("A receipt is described as an advance.")).not.toBeInTheDocument();
});

it("opens an account's ledger from the trial balance, with a running balance and its reversals marked", async () => {
  const user = userEvent.setup();
  vi.mocked(financeApi.getLedgerStatement).mockResolvedValue({
    account: account({}), from: "2000-01-01", to: "2026-11-25", opening: 0, closing: 10_162,
    lines: [
      { date: "2026-09-01", journalNumber: "JNL-000001", description: "Opening balance of RAKBANK", memo: null, debit: 10_162, credit: 0, balance: 10_162, part: "Post" },
      { date: "2026-09-02", journalNumber: "JNL-000009", description: "Reversal of JNL-000008: EXP-000003 Taxi", memo: null, debit: 50, credit: 0, balance: 10_212, part: "Reversal" },
    ],
  });
  render(<BooksPage />, { wrapper: MemoryRouter });

  await user.click(await screen.findByRole("button", { name: "RAKBANK Current" }));

  expect(await screen.findByText("Opening balance of RAKBANK")).toBeInTheDocument();
  expect(screen.getByText("Reversal")).toBeInTheDocument();
  expect(financeApi.getLedgerStatement).toHaveBeenCalledWith(1, expect.stringMatching(/^\d{4}-01-01$/), expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
});

it("lets a Manager post a journal only when debits equal credits, and sends it", async () => {
  const user = userEvent.setup();
  vi.mocked(financeApi.listJournals).mockResolvedValue({ items: [], count: 0, truncated: false });
  vi.mocked(financeApi.postManualJournal).mockResolvedValue({ id: 9, number: "JNL-000009", date: "2026-11-24", sourceType: "Manual", sourceId: 1, part: "Post", description: "Bank charge", lines: [], isManual: true });
  render(<BooksPage />, { wrapper: MemoryRouter });

  await user.click(await view("Journals"));
  await user.click(await screen.findByRole("button", { name: "Post a journal" }));
  await user.type(screen.getByLabelText("What it is for"), "Bank charge not yet entered");
  await user.selectOptions(screen.getByLabelText("Line 1 account"), "3");
  await user.type(screen.getByLabelText("Line 1 debit"), "12.50");
  await user.selectOptions(screen.getByLabelText("Line 2 account"), "1");
  await user.type(screen.getByLabelText("Line 2 credit"), "10");

  await user.click(screen.getByRole("button", { name: "Post journal" }));
  expect(await screen.findByText(/Debits are 12.50 and credits are 10.00/)).toBeInTheDocument();
  expect(financeApi.postManualJournal).not.toHaveBeenCalled();

  await user.clear(screen.getByLabelText("Line 2 credit"));
  await user.type(screen.getByLabelText("Line 2 credit"), "12.50");
  expect(screen.getByText(/Balanced/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Post journal" }));

  await waitFor(() => expect(financeApi.postManualJournal).toHaveBeenCalledWith(expect.objectContaining({
    description: "Bank charge not yet entered",
    lines: [expect.objectContaining({ accountId: 3, debit: 12.5 }), expect.objectContaining({ accountId: 1, credit: 12.5 })],
  })));
});

it("offers the Partner no way to post, reverse, edit or remap", async () => {
  vi.mocked(useAuth).mockReturnValue({ status: "signedIn", user: { id: 1, username: "p", role: "Viewer" }, token: "t", login: vi.fn(), logout: vi.fn() });
  vi.mocked(financeApi.listJournals).mockResolvedValue({ items: [], count: 0, truncated: false });
  const user = userEvent.setup();
  render(<BooksPage />, { wrapper: MemoryRouter });
  expect(screen.queryByRole("button", { name: "Sync books" })).not.toBeInTheDocument();

  await user.click(await view("Journals"));
  expect(screen.queryByRole("button", { name: "Post a journal" })).not.toBeInTheDocument();
  await user.click(await view("Chart of accounts"));
  expect(screen.queryByRole("button", { name: "Add account" })).not.toBeInTheDocument();
});

it("reaches all eleven views through four group tabs, with the open group's views under them", async () => {
  const user = userEvent.setup();
  vi.mocked(financeApi.getReceivables).mockResolvedValue({ asOf: "2026-11-25", rows: [], buckets: [], totalOwed: 0, unrecordedPayments: 0 });
  render(<BooksPage />, { wrapper: MemoryRouter });

  const nav = await screen.findByRole("navigation", { name: "Books views" });
  const views = () => within(within(nav).getByRole("list", { name: / views$/ })).getAllByRole("button").map((b) => b.textContent);
  expect(within(nav).getByRole("button", { name: "Statements" })).toHaveAttribute("aria-current", "true");
  expect(views()).toEqual(["Trial balance", "Profit & loss", "Balance sheet"]);
  expect(within(nav).getByRole("button", { name: "Trial balance" })).toHaveAttribute("aria-current", "page");

  await user.click(within(nav).getByRole("button", { name: "Money owed" }));
  expect(views()).toEqual(["Receivables", "Payables"]);
  expect(within(nav).getByRole("button", { name: "Receivables" })).toHaveAttribute("aria-current", "page");

  await user.click(within(nav).getByRole("button", { name: "Records" }));
  expect(views()).toEqual(["Ledger", "Journals", "Monthly journals"]);
  await user.click(within(nav).getByRole("button", { name: "Setup" }));
  expect(views()).toEqual(["Chart of accounts", "Account mapping", "Year end"]);
});

it("finds a journal by its words, and narrows the chart to accounts with a balance", async () => {
  const journal = (id: number, description: string) => ({ id, number: `JNL-00000${id}`, date: "2026-11-24", sourceType: "Manual", sourceId: id, part: "Post" as const, description, lines: [], isManual: true });
  vi.mocked(financeApi.listJournals).mockResolvedValue({ items: [journal(1, "Office rent"), journal(2, "Bank charge")], count: 2, truncated: false });
  vi.mocked(financeApi.getLedgerChart).mockResolvedValue([...trial.accounts, account({ id: 9, code: "1700", name: "Prepaid expenses" })]);
  const user = userEvent.setup();
  render(<BooksPage />, { wrapper: MemoryRouter });

  await user.click(await view("Journals"));
  await user.type(await screen.findByLabelText("Search journals"), "rent");
  expect(screen.getByText("Office rent")).toBeInTheDocument();
  expect(screen.queryByText("Bank charge")).not.toBeInTheDocument();

  await user.click(await view("Chart of accounts"));
  expect(screen.getByText("Prepaid expenses")).toBeInTheDocument();
  await user.click(screen.getByLabelText("Hide zero balances"));
  expect(screen.queryByText("Prepaid expenses")).not.toBeInTheDocument();
});
