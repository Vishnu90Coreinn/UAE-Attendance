import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import * as financeApi from "../../api/finance";
import type { FinVatReport } from "../../api/finance";
import { VatPage } from "./VatPage";

vi.mock("../../api/finance");
vi.mock("../../contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 1, username: "admin", role: "Administrator" } }) }));

const report = (over: Partial<FinVatReport> = {}): FinVatReport => ({
  from: "2026-11-01", to: "2026-11-25", outputVat: 150, inputVat: 55, netPayable: 95,
  sales: [{ taxTypeId: 1, taxType: "Standard Rated (VAT)", treatment: "Standard", rate: 5, count: 1, net: 2000, vat: 100 }],
  purchases: [{ taxTypeId: 4, taxType: "Reverse Charges (VAT)", treatment: "ReverseCharge", rate: 5, count: 1, net: 1000, vat: 50 }],
  unrecordedSales: { count: 0, amount: 0 }, unrecordedPurchases: { count: 1, amount: 70 }, ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(financeApi.getFinVatReport).mockResolvedValue(report());
});

it("preserves dates selected while assigned-period settings are loading", async () => {
  let finish!: (v: financeApi.FinanceTaxPeriodSettings) => void;
  vi.mocked(financeApi.getFinanceTaxPeriod).mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  render(<MemoryRouter><VatPage /></MemoryRouter>);
  await screen.findByText("VAT to pay");
  fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-02-01" } });
  await waitFor(() => expect(financeApi.getFinVatReport).toHaveBeenLastCalledWith("2026-02-01", expect.any(String)));
  await act(async () => finish({ months: 3, startMonth: 2, confirmed: true }));
  expect(screen.getByLabelText("From")).toHaveValue("2026-02-01");
});

it("shows what is owed, the sales and purchases behind it, and warns about entries with no VAT type", async () => {
  render(<MemoryRouter><VatPage /></MemoryRouter>);

  expect(await screen.findByText("VAT to pay")).toBeInTheDocument();
  expect(screen.getAllByText(/95\.00/).length).toBeGreaterThan(0);
  expect(screen.getByText("Standard Rated (VAT)")).toBeInTheDocument();
  expect(screen.getByText("Reverse Charges (VAT)")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("1 purchases (AED 70.00) have no VAT type");
});

it("calls a negative result a refund to reclaim", async () => {
  vi.mocked(financeApi.getFinVatReport).mockResolvedValue(report({ netPayable: -40, outputVat: 10, inputVat: 50, unrecordedPurchases: { count: 0, amount: 0 } }));
  render(<MemoryRouter><VatPage /></MemoryRouter>);

  expect(await screen.findByText("VAT to reclaim")).toBeInTheDocument();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

it("asks the server again when another period is chosen", async () => {
  const { default: userEvent } = await import("@testing-library/user-event");
  const user = userEvent.setup();
  render(<MemoryRouter><VatPage /></MemoryRouter>);
  await screen.findByText("VAT to pay");

  await user.click(screen.getByRole("button", { name: "Last quarter" }));

  expect(financeApi.getFinVatReport).toHaveBeenCalledTimes(2);
});

it("says when the return for the quarter is due, and offers the downloads under the figures", async () => {
  render(<MemoryRouter><VatPage /></MemoryRouter>);

  await screen.findByText("VAT to pay");
  expect(screen.getByText(/VAT period has not been confirmed/)).toBeInTheDocument();
  expect(screen.queryByText(/Estimated filing deadline/)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^Export/ })).toBeInTheDocument();
  const [from, to] = vi.mocked(financeApi.getFinVatReport).mock.calls[0];
  expect(from).toMatch(/-(01|04|07|10)-01$/);          // the first day of a quarter
  expect(to >= from).toBe(true);
});

it("lists the bills behind a VAT total when its type is selected", async () => {
  vi.mocked(financeApi.getFinVatReport).mockResolvedValue(report({
    sales: [{ taxTypeId: 1, taxType: "Standard Rated (VAT)", treatment: "Standard", rate: 5, count: 1, net: 2000, vat: 100,
      lines: [{ source: "Invoice", id: 7, number: "INV-000185", date: "2026-11-03", party: "Acme Glass LLC", net: 2000, vat: 100, recoverableVat: 100 }] }],
  }));
  render(<MemoryRouter><VatPage /></MemoryRouter>);
  const type = await screen.findByRole("button", { name: "Standard Rated (VAT)" });
  expect(screen.queryByText("INV-000185")).not.toBeInTheDocument();
  fireEvent.click(type);
  expect(screen.getByText("INV-000185")).toBeInTheDocument();
  expect(type).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(type);
  expect(screen.queryByText("INV-000185")).not.toBeInTheDocument();
});

it("shows what has been paid to the tax authority and opens the payment form for the rest", async () => {
  const { default: userEvent } = await import("@testing-library/user-event");
  vi.mocked(financeApi.getFinVatReport).mockResolvedValue(report({ netPayable: 95, vatPaid: 35, unrecordedPurchases: { count: 0, amount: 0 } }));
  vi.mocked(financeApi.listFinAccounts).mockResolvedValue([{ id: 1, name: "Main bank", isActive: true }] as financeApi.FinAccount[]);
  vi.mocked(financeApi.listFinCategories).mockResolvedValue([{ id: 13, kind: "Expense", name: "VAT paid to tax authority", isActive: true, noVat: true }] as financeApi.FinCategory[]);
  vi.mocked(financeApi.listFinParties).mockResolvedValue([]);
  vi.mocked(financeApi.listFinPayees).mockResolvedValue([]);
  vi.mocked(financeApi.listFinTaxTypes).mockResolvedValue([]);
  render(<MemoryRouter><VatPage /></MemoryRouter>);

  expect(await screen.findByText(/Paid so far/)).toHaveTextContent("Paid so far: AED 35.00. Still to pay: AED 60.00.");
  await userEvent.setup().click(screen.getByRole("button", { name: "Record payment" }));

  expect(await screen.findByRole("dialog", { name: "Record VAT payment" })).toBeInTheDocument();
  expect(screen.getByLabelText("Amount (AED)")).toHaveValue("60");
  expect(screen.getByLabelText("Category")).toBeDisabled();
});

it("offers a refund instead of a payment when VAT is to be reclaimed", async () => {
  vi.mocked(financeApi.getFinVatReport).mockResolvedValue(report({ netPayable: -40, outputVat: 10, inputVat: 50, unrecordedPurchases: { count: 0, amount: 0 } }));
  render(<MemoryRouter><VatPage /></MemoryRouter>);

  expect(await screen.findByRole("button", { name: "Record refund received" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Record payment" })).not.toBeInTheDocument();
});
