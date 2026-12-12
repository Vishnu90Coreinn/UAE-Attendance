import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import * as financeApi from "../../api/finance";
import type { FinVoucher } from "../../api/finance";
import { useAuth } from "../../contexts/AuthContext";
import * as pdf from "./voucherPdf";
import { VouchersPage } from "./VouchersPage";

vi.mock("../../api/finance");
vi.mock("../../contexts/AuthContext");
// jsdom cannot draw on a canvas; the drawing is checked in a browser.
vi.mock("./voucherPdf", () => ({ downloadVoucher: vi.fn(), voucherImage: vi.fn(), voucherSummary: () => "Payment voucher PV-0151 to Gulf Glass" }));

const voucher: FinVoucher = {
  id: 7, type: "Payment", number: 151, code: "PV-0151", date: "2026-11-29", party: "Gulf Glass", amount: 1250.5,
  amountInWords: "One Thousand Two Hundred Fifty Dirhams and Fifty Fils", purpose: "Glass sheets", method: "Cheque", bankName: "Emirates NBD",
  chequeNo: "000321", chequeDate: "2026-12-15", entryId: 3, entryNo: "EXP-000003", chequeId: 2, voidKind: null, voidReason: null, createdBy: "manager1", createdUtc: "2026-11-29T08:00:00Z",
};
const company = { companyName: "Test Glass LLC", companyNameAr: "", companySubtitle: "", mobile: "", address1: "", address2: "", email: "", trn: "", hasLogo: false, hasSeal: false };
const totals = { receiptTotal: 500, receiptCount: 1, paymentTotal: 1250.5, paymentCount: 1 };

const show = (url = "/finance/vouchers") => render(<MemoryRouter initialEntries={[url]}><VouchersPage /></MemoryRouter>);

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue({ user: { role: "Manager" } } as ReturnType<typeof useAuth>);
  vi.mocked(financeApi.listFinVouchers).mockResolvedValue({ items: [voucher], count: 1, truncated: false, ...totals });
  vi.mocked(financeApi.getFinVoucher).mockResolvedValue({ voucher, company });
  vi.mocked(pdf.voucherImage).mockResolvedValue("data:image/png;base64,AA==");
  vi.mocked(pdf.downloadVoucher).mockReset().mockResolvedValue();
});

it("lists vouchers with totals, and previews and downloads from the row", async () => {
  const user = userEvent.setup();
  show();
  expect(await screen.findByText("PV-0151")).toBeInTheDocument();
  expect(screen.getByText("Receipt vouchers").parentElement).toHaveTextContent("500.00");

  await user.click(screen.getByRole("button", { name: "Download PV-0151 as PDF" }));
  expect(pdf.downloadVoucher).toHaveBeenCalledWith(7);

  await user.click(screen.getByRole("button", { name: "Preview PV-0151" }));
  const dialog = await screen.findByRole("dialog", { name: "Payment voucher PV-0151" });
  expect(await within(dialog).findByRole("img", { name: /PV-0151/ })).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Download PDF" })).toBeInTheDocument();
});

it("previews the voucher of one entry straight away, once", async () => {
  const user = userEvent.setup();
  show("/finance/vouchers?entryId=3");
  const dialog = await screen.findByRole("dialog", { name: "Payment voucher PV-0151" });
  await user.click(within(dialog).getByRole("button", { name: "Edit details" }));
  expect(screen.getByRole("dialog", { name: "Details on PV-0151" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Back to preview" }));
  await user.click(await screen.findByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

it("labels salary vouchers and asks the server for one category", async () => {
  vi.mocked(financeApi.listFinVouchers).mockResolvedValue({ items: [{ ...voucher, salaryKind: "Advance" }], count: 1, truncated: false, ...totals });
  const user = userEvent.setup();
  show();
  const row = (await screen.findByText("PV-0151")).closest("tr, li") as HTMLElement;
  expect(within(row).getByText("Salary advance")).toBeInTheDocument();

  await user.click(within(screen.getByRole("group", { name: "Category" })).getByRole("button", { name: "Salary" }));
  await waitFor(() => expect(financeApi.listFinVouchers).toHaveBeenLastCalledWith(expect.objectContaining({ category: "Salary" })));
});

it("says why a record has no voucher", async () => {
  vi.mocked(financeApi.listFinVouchers).mockResolvedValue({ items: [], count: 0, truncated: false, ...totals });
  show("/finance/vouchers?entryId=99");
  expect(await screen.findByText("No voucher for this record")).toBeInTheDocument();
});
