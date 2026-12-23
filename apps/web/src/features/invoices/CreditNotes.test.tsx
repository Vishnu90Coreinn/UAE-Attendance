import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import * as invoicesApi from "../../api/invoices";
import type { Invoice } from "../../api/invoices";
import { InvoiceView } from "./InvoiceView";

vi.mock("../../api/invoices");
vi.mock("../../api/finance");
vi.mock("../../api/documentSettings");
vi.mock("../../api/client", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../api/client")>()), apiGetFile: vi.fn().mockRejectedValue(new Error("no logo")) }));

const invoice: Invoice = {
  id: 7, number: "INV-000185", status: "Issued", displayStatus: "Issued", isOverdue: false, clientId: null, clientName: "Acme Glass LLC",
  clientTrn: "100", clientAddress: "Dubai", invoiceDate: "2026-11-01", dueDate: "2026-11-30", paymentTerms: "Net 30", lpoRef: "",
  project: "Twilight", scope: "", notes: "",
  lines: [{ lineNo: 1, description: "Aluminium works", quantity: 2, rate: 100, taxable: 200, vat: 10, amount: 210 }],
  payments: [], subTotal: 200, vatTotal: 10, total: 210, amountPaid: 0, balanceDue: 210, totalInWords: "x",
  company: { companyName: "DE AKS BE", companySubtitle: "", companyNameAr: "", mobile: "", address1: "", address2: "", email: "", trn: "", bankName: "", accountName: "", accountNumber: "", iban: "", hasLogo: false, hasSeal: false },
  createdBy: "mgr", issuedUtc: null, issuedBy: null, cancelledUtc: null, cancelReason: null,
};
const view = (i: Invoice, onChanged = vi.fn()) => render(<InvoiceView invoice={i} canWrite onChanged={onChanged} onEdit={() => {}} onDeleted={() => {}} onOpen={() => {}} />);

beforeEach(() => vi.resetAllMocks());

it("starts from the invoice's lines and raises a credit for the part taken back", async () => {
  vi.mocked(invoicesApi.addCreditNote).mockResolvedValue(invoice);
  const onChanged = vi.fn();
  view(invoice, onChanged);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Credit note" }));
  const dialog = screen.getByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Raise credit note" }));
  expect(within(dialog).getByText("Enter why the credit is given.")).toBeInTheDocument();

  await user.type(within(dialog).getByLabelText("Reason"), "One panel returned");
  await user.clear(within(dialog).getByLabelText("Area, line 1"));
  await user.type(within(dialog).getByLabelText("Area, line 1"), "1");
  expect(within(dialog).getByLabelText("Credit totals")).toHaveTextContent("AED 105.00");
  await user.click(within(dialog).getByRole("button", { name: "Raise credit note" }));

  await waitFor(() => expect(invoicesApi.addCreditNote).toHaveBeenCalledWith(7, expect.objectContaining({ reason: "One panel returned", lines: [{ description: "Aluminium works", quantity: 1, rate: 100 }] })));
  expect(onChanged).toHaveBeenCalled();
});

it("refuses more than is still owed, and keeps an invoice with a credit note from being cancelled", async () => {
  const note = { id: 3, number: "CN-000001", status: "Issued" as const, noteDate: "2026-11-05", reason: "Damaged", lines: [], subTotal: 100, vatTotal: 5, total: 105, createdBy: "mgr", cancelledUtc: null, cancelReason: null };
  view({ ...invoice, credited: 105, balanceDue: 105, creditNotes: [note] });
  expect(screen.getByRole("button", { name: "Cancel invoice" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Cancel CN-000001" })).toBeInTheDocument();

  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Credit note" }));
  const dialog = screen.getByRole("dialog");
  await user.type(within(dialog).getByLabelText("Reason"), "x");
  await user.click(within(dialog).getByRole("button", { name: "Raise credit note" }));
  expect(within(dialog).getByRole("alert")).toHaveTextContent("more than the balance due");
  expect(invoicesApi.addCreditNote).not.toHaveBeenCalled();
});
