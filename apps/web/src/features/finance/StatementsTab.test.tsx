import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import * as financeApi from "../../api/finance";
import type { PnlBlock, PnlBlockKey, ProfitAndLoss } from "../../api/finance";
import { StatementsTab } from "./StatementsTab";

vi.mock("../../api/finance");

const line = (accountId: number, code: string, name: string, amount: number, compare: number | null = null, months: number[] | null = null) => ({ accountId, code, name, amount, compare, months });
const section = (key: PnlBlockKey, title: string, lines: ReturnType<typeof line>[], compare: boolean = false): PnlBlock =>
  ({ key, kind: "section", title, lines, amount: lines.reduce((t, l) => t + l.amount, 0), compare: compare ? lines.reduce((t, l) => t + (l.compare ?? 0), 0) : null, months: null });
const total = (key: PnlBlockKey, title: string, amount: number, compare: number | null = null): PnlBlock => ({ key, kind: "total", title, lines: [], amount, compare, months: null });

function report(over: Partial<ProfitAndLoss> = {}): ProfitAndLoss {
  return {
    from: "2026-11-01", to: "2026-11-25", columns: "single", compareFrom: null, compareTo: null, months: null,
    blocks: [
      section("revenue", "Revenue", [line(1, "4100", "Other income", 30000)]),
      section("costOfRevenue", "Cost of revenue", [line(2, "5200", "Worker accommodation rent", 12000)]),
      total("grossProfit", "Gross profit", 18000),
      section("operating", "Operating expenses", [line(3, "5310", "Insurance", 600)]),
      total("operatingProfit", "Operating profit", 17400),
      total("netProfit", "Net profit", 17400),
    ],
    revenue: 30000, totalRevenue: 30000, totalExpenses: 12600, grossProfit: 18000, netProfit: 17400, manualJournals: 1,
    taxEstimate: { profitBeforeTax: 17400, threshold: 25684.93, rate: 0.09, estimate: 0, days: 25, yearDays: 365 },
    ...over,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(financeApi.getProfitAndLoss).mockResolvedValue(report());
  vi.mocked(financeApi.getBalanceSheet).mockResolvedValue({
    asOf: "2026-11-25", totalAssets: 45150, totalLiabilities: 0, totalEquity: 45150, totalLiabilitiesAndEquity: 45150, retainedProfit: 17150, balanced: true,
    assets: [{ code: "1100", name: "RAKBANK Current", amount: 45150 }], liabilities: [], equity: [{ code: "3100", name: "Capital: Partner A", amount: 28000 }],
  });
});

it("lays the statement out in steps, with gross, operating and net profit and their share of revenue", async () => {
  render(<StatementsTab which="pl" />);

  expect(await screen.findByText("Worker accommodation rent")).toBeInTheDocument();
  const table = screen.getByRole("table");
  expect(within(table).getByRole("columnheader", { name: "% of revenue" })).toBeInTheDocument();
  const gross = within(table).getByRole("row", { name: /^Gross profit/ });
  expect(gross).toHaveTextContent("18,000.00");
  expect(gross).toHaveTextContent("60.0%");                       // the gross margin
  expect(within(table).getByRole("row", { name: /^Net profit/ })).toHaveTextContent("58.0%");
  expect(within(table).getByRole("row", { name: /^Total cost of revenue/ })).toHaveTextContent("12,000.00");
  expect(screen.getByText("Gross profit", { selector: "p" })).toBeInTheDocument();   // the summary tiles
  expect(screen.getByText(/Includes 1 journal posted by hand/)).toBeInTheDocument();
  expect(screen.getByText(/Corporate Tax estimate: AED 0.00/)).toBeInTheDocument();
  expect(financeApi.getProfitAndLoss).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-01$/), expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), "single");
});

it("reports a whole year when This year or Last year is chosen", async () => {
  render(<StatementsTab which="pl" />);
  await screen.findByText("Worker accommodation rent");
  const year = Number((screen.getByLabelText("To") as HTMLInputElement).value.slice(0, 4));

  fireEvent.click(screen.getByRole("radio", { name: "Last year" }));
  expect(screen.getByRole("radio", { name: "Last year" })).toHaveAttribute("aria-checked", "true");
  expect(financeApi.getProfitAndLoss).toHaveBeenLastCalledWith(`${year - 1}-01-01`, `${year - 1}-12-31`, "single");

  fireEvent.click(screen.getByRole("radio", { name: "This year" }));
  expect(financeApi.getProfitAndLoss).toHaveBeenLastCalledWith(`${year}-01-01`, expect.stringMatching(new RegExp(`^${year}-`)), "single");

  fireEvent.change(screen.getByLabelText("From"), { target: { value: `${year}-03-01` } });
  expect(screen.getByRole("radio", { name: "Custom" })).toHaveAttribute("aria-checked", "true");
});

it("compares with the period before, showing the change with its sign", async () => {
  vi.mocked(financeApi.getProfitAndLoss).mockResolvedValue(report({
    columns: "previous", compareFrom: "2026-10-01", compareTo: "2026-10-25",
    blocks: [
      section("revenue", "Revenue", [line(1, "4100", "Other income", 30000, 25000)], true),
      section("costOfRevenue", "Cost of revenue", [line(2, "5200", "Worker accommodation rent", 12000, 12500)], true),
      total("grossProfit", "Gross profit", 18000, 12500),
      section("operating", "Operating expenses", [], true),
      total("operatingProfit", "Operating profit", 18000, 12500),
      total("netProfit", "Net profit", 18000, 12500),
    ],
  }));
  render(<StatementsTab which="pl" />);
  await screen.findByText("Worker accommodation rent");
  fireEvent.click(screen.getByRole("radio", { name: "vs period before" }));
  expect(financeApi.getProfitAndLoss).toHaveBeenLastCalledWith(expect.any(String), expect.any(String), "previous");

  const table = await screen.findByRole("table");
  expect(within(table).getByRole("columnheader", { name: "1 Oct 2026 – 25 Oct 2026" })).toBeInTheDocument();
  const rent = within(table).getByRole("row", { name: /Worker accommodation rent/ });
  expect(rent).toHaveTextContent("−500.00");
  expect(rent).toHaveTextContent("−4.0%");
  expect(within(table).getByRole("row", { name: /^Gross profit/ })).toHaveTextContent("+5,500.00");
});

it("shows one column a month, and refuses more than twelve months before asking", async () => {
  vi.mocked(financeApi.getProfitAndLoss).mockResolvedValue(report({
    columns: "monthly", from: "2026-01-01", to: "2026-02-28",
    months: [{ label: "Jan 2026", from: "2026-01-01", to: "2026-01-31" }, { label: "Feb 2026", from: "2026-02-01", to: "2026-02-28" }],
    blocks: [{ ...section("revenue", "Revenue", [line(1, "4100", "Other income", 30000, null, [10000, 20000])]), months: [10000, 20000] }, { ...total("netProfit", "Net profit", 30000), months: [10000, 20000] }],
  }));
  render(<StatementsTab which="pl" />);
  await screen.findByText("Other income");
  fireEvent.click(screen.getByRole("radio", { name: "By month" }));
  const table = await screen.findByRole("table");
  expect(within(table).getByRole("columnheader", { name: "Feb 2026" })).toBeInTheDocument();
  expect(within(table).getByRole("row", { name: /^Net profit/ })).toHaveTextContent("20,000.00");

  fireEvent.change(screen.getByLabelText("From"), { target: { value: "2024-01-01" } });
  expect(screen.getByRole("alert")).toHaveTextContent("up to 12 months");
  expect(financeApi.getProfitAndLoss).not.toHaveBeenLastCalledWith("2024-01-01", expect.any(String), "monthly");
});

it("opens an account's ledger for the same dates", async () => {
  const open = vi.fn();
  render(<StatementsTab which="pl" onOpenAccount={open} />);
  fireEvent.click(await screen.findByRole("button", { name: "Open the ledger of Insurance" }));
  expect(open).toHaveBeenCalledWith(3, "2026-11-01", "2026-11-25");
});

it("calls a negative result a net loss", async () => {
  vi.mocked(financeApi.getProfitAndLoss).mockResolvedValue(report({
    revenue: 0, totalRevenue: 0, totalExpenses: 500, grossProfit: 0, netProfit: -500, manualJournals: 0, taxEstimate: null,
    blocks: [section("revenue", "Revenue", []), section("costOfRevenue", "Cost of revenue", []), total("grossProfit", "Gross profit", 0),
      section("operating", "Operating expenses", [line(4, "5400", "Company expenses", 500)]), total("operatingProfit", "Operating profit", -500), total("netProfit", "Net loss", -500)],
  }));
  render(<StatementsTab which="pl" />);

  const table = await screen.findByRole("table");
  expect(within(table).getByRole("row", { name: /^Net loss/ })).toHaveTextContent("-500.00");
  expect(screen.getAllByText("Nothing in this period.").length).toBe(2);
});

it("shows a balance sheet that balances, with the profit retained inside equity", async () => {
  render(<StatementsTab which="sheet" />);

  expect(await screen.findByText("Total assets")).toBeInTheDocument();
  expect(screen.getByText("Profit retained to date")).toBeInTheDocument();
  expect(screen.getByText(/Assets equal liabilities plus equity/)).toBeInTheDocument();
  expect(screen.getAllByText("AED 45,150.00").length).toBeGreaterThanOrEqual(3);
});

it("says plainly when the sheet does not balance", async () => {
  vi.mocked(financeApi.getBalanceSheet).mockResolvedValue({ asOf: "2026-11-25", totalAssets: 100, totalLiabilities: 0, totalEquity: 90, totalLiabilitiesAndEquity: 90, retainedProfit: 0, balanced: false, assets: [], liabilities: [], equity: [] });
  render(<StatementsTab which="sheet" />);

  expect(await screen.findByText(/The books need attention/)).toBeInTheDocument();
});
