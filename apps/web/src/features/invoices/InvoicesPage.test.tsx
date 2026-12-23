import { createMemoryRouter, Link, RouterProvider } from "react-router-dom";
import { fireEvent, act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as financeApi from "../../api/finance";
import * as invoicesApi from "../../api/invoices";
import * as settingsApi from "../../api/documentSettings";
import type { Invoice, InvoiceSummary } from "../../api/invoices";
import { ApiError } from "../../api/client";
import { useAuth } from "../../contexts/AuthContext";
import { InvoicesPage } from "./InvoicesPage";
import { AppToaster } from "../../ui";

vi.mock("../../api/invoices");
vi.mock("../../api/finance");
vi.mock("../../api/documentSettings");
vi.mock("../../api/client", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../api/client")>()), apiGetFile: vi.fn().mockRejectedValue(new Error("no logo")) }));
vi.mock("../../contexts/AuthContext", () => ({ useAuth: vi.fn() }));

const summary: InvoiceSummary = {
  id: 7, number: "INV-000185", status: "Issued", displayStatus: "PartPaid", isOverdue: true, clientName: "Acme Glass LLC",
  project: "Twilight", lpoRef: "LPO-1", invoiceDate: "2026-11-01", dueDate: "2026-11-30", total: 105, amountPaid: 50, balanceDue: 55,
};

function invoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 7, number: "INV-000185", status: "Issued", displayStatus: "Issued", isOverdue: false, clientId: null, clientName: "Acme Glass LLC",
    clientTrn: "100", clientAddress: "Dubai", invoiceDate: "2026-11-01", dueDate: "2026-11-30", paymentTerms: "Net 30", lpoRef: "LPO-1",
    project: "Twilight", scope: "INSTALLATION", notes: "Thanks",
    lines: [{ lineNo: 1, description: "Aluminium works", quantity: 1, rate: 100, taxable: 100, vat: 5, amount: 105 }],
    payments: [], subTotal: 100, vatTotal: 5, total: 105, amountPaid: 0, balanceDue: 105,
    totalInWords: "One Hundred Five Dirhams",
    company: { companyName: "DE AKS BE", companySubtitle: "", companyNameAr: "", mobile: "", address1: "", address2: "", email: "", trn: "", bankName: "ADCB", accountName: "", accountNumber: "", iban: "", hasLogo: false, hasSeal: false },
    createdBy: "mgr", issuedUtc: null, issuedBy: null, cancelledUtc: null, cancelReason: null,
    ...overrides,
  };
}

function signIn(role: "Manager" | "HR" | "Viewer") {
  vi.mocked(useAuth).mockReturnValue({ status: "signedIn", user: { id: 1, username: "u", role }, token: "t", login: vi.fn(), logout: vi.fn() });
}

// Results of actions are said in toasts, which need the toaster App mounts.
beforeEach(() => {
  render(<AppToaster />);
});

beforeEach(() => {
  vi.resetAllMocks();
  signIn("Manager");
  vi.mocked(financeApi.listFinAccounts).mockResolvedValue([{ id: 1, name: "Bank", kind: "Bank", isActive: true } as financeApi.FinAccount]);
  vi.mocked(invoicesApi.listInvoices).mockResolvedValue([summary]);
  vi.mocked(invoicesApi.listInvoiceClients).mockResolvedValue([]);
  vi.mocked(invoicesApi.getInvoice).mockResolvedValue(invoice());
  vi.mocked(settingsApi.getDocumentSettings).mockResolvedValue({
    companyName: "DE AKS BE", companySubtitle: "", companyNameAr: "", mobile: "", address1: "", address2: "", email: "", financeMobile: "", financeEmail: "", trn: "", tradeLicense: "", bankName: "",
    accountName: "", accountNumber: "", iban: "", defaultPaymentTerms: "Due on Receipt", defaultInvoiceNotes: "Thank you!", nextInvoiceNumber: 185,
    signerName: "", signerTitle: "", hasLogo: false, hasSeal: false, hasSignature: false,
  });
});

describe("InvoicesPage list", () => {
  it("shows invoices with a status word and an overdue flag, not colour alone", async () => {
    renderPage();
    const row = (await screen.findByRole("button", { name: /^INV-000185,/ })).closest("tr")!;
    // One pill carries both facts: the status and that it is past due.
    expect(within(row).getByText(/Part-paid · Overdue/)).toBeInTheDocument();
    expect(within(row).queryByText("Part-paid")).not.toBeInTheDocument();
    expect(within(row).getByText("55.00")).toBeInTheDocument();
  });

  it("offers New invoice to a Manager but not to HR", async () => {
    const { unmount } = renderPage();
    expect(await screen.findByRole("button", { name: "New invoice" })).toBeInTheDocument();
    unmount();
    signIn("HR");
    renderPage();
    await screen.findByRole("button", { name: /^INV-000185,/ });
    expect(screen.queryByRole("button", { name: "New invoice" })).not.toBeInTheDocument();
  });

  it("sends the chosen status to the server", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("button", { name: /^INV-000185,/ });
    await user.selectOptions(screen.getByLabelText("Status"), "Overdue");
    await waitFor(() => expect(invoicesApi.listInvoices).toHaveBeenLastCalledWith({ status: "Overdue" }));
  });

  it("shows an empty state, and an error with Retry", async () => {
    vi.mocked(invoicesApi.listInvoices).mockResolvedValueOnce([]);
    const { unmount } = renderPage();
    expect(await screen.findByText("No invoices found")).toBeInTheDocument();
    unmount();
    vi.mocked(invoicesApi.listInvoices).mockRejectedValueOnce(new ApiError(500, "Server down"));
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("Server down");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});

describe("invoice view", () => {
  it("shows the document and only the actions that fit an issued invoice", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /^INV-000185,/ }));
    expect(await screen.findByRole("article", { name: "Tax invoice INV-000185" })).toBeInTheDocument();
    expect(screen.getByText("One Hundred Five Dirhams")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Record payment" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel invoice" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Issue invoice" })).not.toBeInTheDocument();
  });

  it.each([
    ["Standard", "Tax Invoice", "Tax invoice INV-000185"],
    ["ZeroRated", "Tax Invoice", "Tax invoice INV-000185"],
    ["Exempt", "Invoice", "Invoice INV-000185"],
  ] as const)("heads a %s document \"%s\"", async (vatTreatment, heading, name) => {
    vi.mocked(invoicesApi.getInvoice).mockResolvedValue(invoice({ vatTreatment }));
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /^INV-000185,/ }));
    const document = await screen.findByRole("article", { name });
    expect(within(document).getByRole("heading", { level: 3, name: heading })).toBeInTheDocument();
  });

  it("gives HR the document, PDF and Record payment but no other write actions", async () => {
    signIn("HR");
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /^INV-000185,/ }));
    expect(await screen.findByRole("button", { name: "Download PDF" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Print" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Record payment" })).toBeInTheDocument();
    for (const name of ["Cancel invoice", "Duplicate", "Edit", "Issue invoice"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });

  it("shows a Viewer the invoices with no create, edit, issue, payment or client buttons", async () => {
    signIn("Viewer");
    vi.mocked(invoicesApi.getInvoice).mockResolvedValue(invoice({ number: null, status: "Draft", displayStatus: "Draft" }));
    const user = userEvent.setup();
    renderPage();

    expect(screen.queryByRole("button", { name: "New invoice" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: /^INV-000185,/ }));
    expect(await screen.findByRole("button", { name: "Download PDF" })).toBeInTheDocument();
    for (const name of ["Record payment", "Cancel invoice", "Duplicate", "Edit", "Issue invoice", "Delete draft"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });

  it("asks before issuing a draft and then shows the new number", async () => {
    vi.mocked(invoicesApi.getInvoice).mockResolvedValue(invoice({ number: null, status: "Draft", displayStatus: "Draft" }));
    vi.mocked(invoicesApi.issueInvoice).mockResolvedValue(invoice({ number: "INV-000185" }));
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /^INV-000185,/ }));
    await user.click(await screen.findByRole("button", { name: "Issue invoice" }));
    const dialog = await screen.findByRole("dialog", { name: "Issue this invoice?" });
    expect(invoicesApi.issueInvoice).not.toHaveBeenCalled();
    expect(await within(dialog).findByLabelText("Invoice number")).toHaveValue("INV-000185");
    await user.click(within(dialog).getByRole("button", { name: "Issue invoice" }));
    await waitFor(() => expect(invoicesApi.issueInvoice).toHaveBeenCalledWith(7, undefined));
    expect(await screen.findByText("Invoice issued.")).toBeInTheDocument();
  });

  it("lets the manager type their own invoice number when issuing", async () => {
    vi.mocked(invoicesApi.getInvoice).mockResolvedValue(invoice({ number: null, status: "Draft", displayStatus: "Draft" }));
    vi.mocked(invoicesApi.issueInvoice).mockResolvedValue(invoice({ number: "MAN/045" }));
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /^INV-000185,/ }));
    await user.click(await screen.findByRole("button", { name: "Issue invoice" }));
    const dialog = await screen.findByRole("dialog", { name: "Issue this invoice?" });
    const field = await within(dialog).findByLabelText("Invoice number");
    await waitFor(() => expect(field).toHaveValue("INV-000185"));

    await user.clear(field);
    await user.type(field, "MAN/045");
    await user.click(within(dialog).getByRole("button", { name: "Issue invoice" }));

    await waitFor(() => expect(invoicesApi.issueInvoice).toHaveBeenCalledWith(7, "MAN/045"));
  });

  it("shows the server's message when the typed number is already used and keeps the dialog open", async () => {
    vi.mocked(invoicesApi.getInvoice).mockResolvedValue(invoice({ number: null, status: "Draft", displayStatus: "Draft" }));
    vi.mocked(invoicesApi.issueInvoice).mockRejectedValue(
      new ApiError(400, "x", undefined, undefined, { number: ["This invoice number is already used by another invoice."] }),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /^INV-000185,/ }));
    await user.click(await screen.findByRole("button", { name: "Issue invoice" }));
    const dialog = await screen.findByRole("dialog", { name: "Issue this invoice?" });

    await user.click(within(dialog).getByRole("button", { name: "Issue invoice" }));

    expect(await within(dialog).findByText("This invoice number is already used by another invoice.")).toBeInTheDocument();
    expect(screen.queryByText("Invoice issued.")).not.toBeInTheDocument();
  });

  it("refuses a payment above the balance without calling the server", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /^INV-000185,/ }));
    await user.click(await screen.findByRole("button", { name: "Record payment" }));
    const dialog = await screen.findByRole("dialog", { name: "Record payment" });
    const amount = within(dialog).getByLabelText("Amount (AED)");
    await user.clear(amount);
    await user.type(amount, "200");
    await user.click(within(dialog).getByRole("button", { name: "Save payment" }));
    expect(await within(dialog).findByText(/more than the balance due/)).toBeInTheDocument();
    expect(invoicesApi.addPayment).not.toHaveBeenCalled();
  });

  it("needs a reason to cancel", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /^INV-000185,/ }));
    await user.click(await screen.findByRole("button", { name: "Cancel invoice" }));
    const dialog = await screen.findByRole("dialog", { name: "Cancel this invoice?" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel invoice" }));
    expect(await within(dialog).findByText("Enter the reason for cancelling.")).toBeInTheDocument();
    expect(invoicesApi.cancelInvoice).not.toHaveBeenCalled();
  });
});

describe("actions in the list", () => {
  it("previews over the list, and downloads, from the row's icons", async () => {
    vi.mocked(invoicesApi.getInvoicePdf).mockResolvedValue(new Blob(["x"]));
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Download INV-000185 as PDF" }));
    expect(invoicesApi.getInvoicePdf).toHaveBeenCalledWith(7);

    await user.click(screen.getByRole("button", { name: "Preview INV-000185" }));
    const dialog = await screen.findByRole("dialog", { name: "INV-000185" });
    expect(within(dialog).getByRole("article", { name: "Tax invoice INV-000185" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Invoices" })).toBeInTheDocument();   // the list is still there behind it
    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("records a payment from the row without opening the invoice", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Record payment on INV-000185" }));
    const dialog = await screen.findByRole("dialog", { name: "Record payment" });
    expect(within(dialog).getByLabelText("Amount (AED)")).toHaveValue("55");
    expect(invoicesApi.getInvoice).not.toHaveBeenCalled();
  });

  it("cancels from the row's menu, asking for the reason, then reloads the list", async () => {
    vi.mocked(invoicesApi.listInvoices).mockResolvedValue([{ ...summary, displayStatus: "Issued", amountPaid: 0, balanceDue: 105 }]);
    vi.mocked(invoicesApi.cancelInvoice).mockResolvedValue(invoice({ status: "Cancelled", displayStatus: "Cancelled" }));
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /^More actions for the invoice to Acme/ }));
    expect(screen.queryByRole("menuitem", { name: "Delete draft" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: "Cancel invoice" }));
    const dialog = await screen.findByRole("dialog", { name: "Cancel this invoice?" });
    await user.type(within(dialog).getByLabelText("Reason"), "Wrong client");
    await user.click(within(dialog).getByRole("button", { name: "Cancel invoice" }));
    await waitFor(() => expect(invoicesApi.cancelInvoice).toHaveBeenCalledWith(7, "Wrong client"));
    expect(await screen.findByText("Invoice cancelled.")).toBeInTheDocument();
    await waitFor(() => expect(invoicesApi.listInvoices).toHaveBeenCalledTimes(2));
  });

  it("offers no payment on an invoice that is paid, in the row or the preview", async () => {
    vi.mocked(invoicesApi.listInvoices).mockResolvedValue([{ ...summary, displayStatus: "Paid", isOverdue: false, amountPaid: 105, balanceDue: 0 }]);
    vi.mocked(invoicesApi.getInvoice).mockResolvedValue(invoice({ displayStatus: "Paid", amountPaid: 105, balanceDue: 0 }));
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Preview INV-000185" }));
    const dialog = await screen.findByRole("dialog", { name: "INV-000185" });
    expect(screen.queryByRole("button", { name: /Record payment/ })).not.toBeInTheDocument();
  });

  it("blocks cancelling an invoice that has payments, and says why", async () => {
    vi.mocked(invoicesApi.getInvoice).mockResolvedValue(invoice({ payments: [{ id: 1, paidDate: "2026-11-10", amount: 50, method: "Cash", reference: "", recordedBy: "mgr" }], amountPaid: 50, balanceDue: 55 }));
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /^More actions for the invoice to Acme/ }));
    expect(screen.getByRole("menuitem", { name: "Cancel invoice" })).toBeDisabled();
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: "Preview INV-000185" }));
    const dialog = await screen.findByRole("dialog", { name: "INV-000185" });
    expect(within(dialog).getByRole("button", { name: "Cancel invoice" })).toBeDisabled();
    expect(within(dialog).getByText("This invoice has payments. Remove them before cancelling.")).toBeInTheDocument();
  });

  it("lets HR record a payment from the row, with no other row actions", async () => {
    signIn("HR");
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Record payment on INV-000185" }));
    expect(await screen.findByRole("dialog", { name: "Record payment" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /More actions/ })).not.toBeInTheDocument();
  });

  it("gives a reader preview and download only", async () => {
    signIn("Viewer");
    renderPage();
    expect(await screen.findByRole("button", { name: "Preview INV-000185" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Record payment|More actions/ })).not.toBeInTheDocument();
  });
});

describe("new invoice form", () => {
  it("validates before sending and shows the totals preview", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "New invoice" }));
    await user.click(await screen.findByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Choose or enter the client.")).toBeInTheDocument();
    expect(screen.getByText("Enter a description.")).toBeInTheDocument();
    expect(invoicesApi.createInvoice).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Description, line 1"), "Works");
    const qty = screen.getByLabelText("Area, line 1");
    const rate = screen.getByLabelText("Rate, line 1");
    await user.clear(qty);
    await user.type(qty, "572.51");
    await user.clear(rate);
    await user.type(rate, "105");
    const totals = screen.getByLabelText("Totals preview");
    expect(totals).toHaveTextContent("63,119.23");
  });

  it("applies one VAT type to the whole invoice and sends it", async () => {
    vi.mocked(invoicesApi.createInvoice).mockResolvedValue(invoice({ number: null, status: "Draft", displayStatus: "Draft", vatTreatment: "ZeroRated", vatTotal: 0, total: 100 }));
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "New invoice" }));
    await user.type(await screen.findByLabelText("Client name"), "Acme");
    await user.type(screen.getByLabelText("Description, line 1"), "Works");
    const rate = screen.getByLabelText("Rate, line 1");
    await user.clear(rate);
    await user.type(rate, "100");
    expect(screen.getByRole("radio", { name: "Standard rated (5%)" })).toBeChecked();
    expect(screen.getByLabelText("Totals preview")).toHaveTextContent("5.00");

    await user.click(screen.getByRole("radio", { name: "Exempt (no VAT)" }));
    expect(screen.queryByText(/incl\. VAT/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Zero rated (0%)" }));
    expect(screen.getByLabelText("Totals preview")).toHaveTextContent("VAT total (0%)");
    expect(screen.getByLabelText("Totals preview")).not.toHaveTextContent("105.00");

    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(invoicesApi.createInvoice).toHaveBeenCalled());
    expect(vi.mocked(invoicesApi.createInvoice).mock.calls[0][0].vatTreatment).toBe("ZeroRated");
    // The saved invoice names the same VAT type in the column, the total and the tax summary.
    expect(await screen.findByText("VAT total (0%)")).toBeInTheDocument();
    expect(screen.getByText("Zero rated (0%)")).toBeInTheDocument();
  });

  it("says a typed client name joins the client list", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "New invoice" }));
    expect(await screen.findByText("A new name is added to your client list when you save.")).toBeInTheDocument();
  });

  it("sends the typed invoice and opens it", async () => {
    vi.mocked(invoicesApi.createInvoice).mockResolvedValue(invoice({ number: null, status: "Draft", displayStatus: "Draft" }));
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "New invoice" }));
    await user.type(await screen.findByLabelText("Client name"), "Acme Glass LLC");
    await user.type(screen.getByLabelText("Description, line 1"), "Works");
    const rate = screen.getByLabelText("Rate, line 1");
    await user.clear(rate);
    await user.type(rate, "100");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(invoicesApi.createInvoice).toHaveBeenCalled());
    const body = vi.mocked(invoicesApi.createInvoice).mock.calls[0][0];
    expect(body.clientName).toBe("Acme Glass LLC");
    expect(body.lines).toEqual([{ description: "Works", quantity: 1, rate: 100 }]);
    expect(await screen.findByRole("button", { name: "Issue invoice" })).toBeInTheDocument();
  });

  it("shows a server field error next to the field", async () => {
    vi.mocked(invoicesApi.createInvoice).mockRejectedValue(new ApiError(400, "bad", undefined, undefined, { dueDate: ["The due date cannot be before the invoice date."] }));
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "New invoice" }));
    await user.type(await screen.findByLabelText("Client name"), "Acme");
    await user.type(screen.getByLabelText("Description, line 1"), "Works");
    await user.type(screen.getByLabelText("Rate, line 1"), "10");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("The due date cannot be before the invoice date.")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Please fix the highlighted fields.");
  });
});

describe("new invoice form, quicker filling", () => {
  const client = { id: 7, name: "Sample Contracting", trn: "100000000000003", address: "Deira" };
  async function open() {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "New invoice" }));
    return user;
  }

  it("asks for a client when there is a list to choose from, and takes their usual terms and project", async () => {
    vi.mocked(invoicesApi.listInvoiceClients).mockResolvedValue([client as invoicesApi.InvoiceClient]);
    vi.mocked(invoicesApi.listInvoices).mockResolvedValue([{ ...summary, invoiceDate: "2026-01-01", dueDate: "2026-01-31", project: "Marina Tower" }]);
    const user = await open();
    const picker = await screen.findByRole("combobox", { name: "Client" });
    await waitFor(() => expect(picker).toHaveValue(""));
    expect(screen.queryByLabelText("Client name")).not.toBeInTheDocument();

    await user.selectOptions(picker, "7");
    expect(await screen.findByText(/TRN 100000000000003/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Project")).toHaveValue("Marina Tower"));
    expect(screen.getByRole("button", { name: "30 days" })).toHaveAttribute("aria-pressed", "true");
    expect(invoicesApi.listInvoices).toHaveBeenCalledWith({ clientId: 7 });
  });

  it("sets the due date from the terms button, and keeps a date typed by hand", async () => {
    vi.mocked(invoicesApi.createInvoice).mockResolvedValue(invoice({ number: null, status: "Draft", displayStatus: "Draft" }));
    const user = await open();
    await user.type(await screen.findByLabelText("Client name"), "Acme");
    await user.type(screen.getByLabelText("Description, line 1"), "Works");
    await user.type(screen.getByLabelText("Rate, line 1"), "100");
    fireEvent.change(screen.getByLabelText("Invoice date"), { target: { value: "2026-03-01" } });
    await user.click(screen.getByRole("button", { name: "60 days" }));
    expect(screen.getByLabelText("Due date")).toHaveValue("30 Apr 2026");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(invoicesApi.createInvoice).toHaveBeenCalled());
    expect(vi.mocked(invoicesApi.createInvoice).mock.calls[0][0]).toMatchObject({ paymentTerms: "60 days", dueDate: "2026-04-30" });
  });

  it("adds a line on Enter in the rate box, duplicates one, and lists what is still missing", async () => {
    const user = await open();
    await user.type(await screen.findByLabelText("Description, line 1"), "Glass");
    await user.type(screen.getByLabelText("Rate, line 1"), "50{Enter}");
    expect(screen.getByLabelText("Description, line 2")).toHaveFocus();
    expect(screen.getByRole("list", { name: "Still needed" })).toHaveTextContent("Describe line 2");
    await user.click(screen.getByRole("button", { name: "Duplicate line 1" }));
    expect(screen.getByLabelText("Description, line 2")).toHaveValue("Glass");
    expect(invoicesApi.createInvoice).not.toHaveBeenCalled();
  });
});

describe("new invoice form, checks", () => {
  async function open() {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "New invoice" }));
    await screen.findByLabelText("Client name");
    return user;
  }

  it("shows a typed mistake on leaving the box, never says ready, and clears once fixed", async () => {
    const user = await open();
    await user.type(screen.getByLabelText("Client name"), "Acme");
    await user.type(screen.getByLabelText("Description, line 1"), "Works");
    await user.type(screen.getByLabelText("Rate, line 1"), "abc");
    await user.tab();
    expect(screen.getByText("Enter a number of 0 or more, up to 2 decimals.")).toBeInTheDocument();
    expect(screen.queryByText("Ready to save")).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText("Rate, line 1"));
    await user.type(screen.getByLabelText("Rate, line 1"), "1,200");
    expect(screen.queryByText("Enter a number of 0 or more, up to 2 decimals.")).not.toBeInTheDocument();
    expect(screen.getByText("Ready to save")).toBeInTheDocument();
    expect(screen.getByLabelText("Totals preview")).toHaveTextContent("1,260.00");
  });

  it("goes to the first box that needs filling when Save is pressed", async () => {
    const user = await open();
    await user.type(screen.getByLabelText("Client name"), "Acme");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(screen.getByLabelText("Description, line 1")).toHaveFocus();
    expect(screen.getByText("Enter the rate.")).toBeInTheDocument();
    expect(invoicesApi.createInvoice).not.toHaveBeenCalled();
  });

  it("refuses a due date before the invoice date", async () => {
    const user = await open();
    fireEvent.change(screen.getByLabelText("Invoice date"), { target: { value: "2026-03-10" } });
    fireEvent.change(screen.getByLabelText("Due date"), { target: { value: "2026-03-01" } });
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(screen.getByText("The due date cannot be before the invoice date.")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Still needed" })).toHaveTextContent("Check the due date");
  });
});

function renderPage() {
  const router = createMemoryRouter([
    { path: "/home", element: <h1>Home</h1> },
    { path: "/invoices", element: <><Link to="/home">Home</Link><InvoicesPage /></> },
  ], { initialEntries: ["/home", "/invoices"], initialIndex: 1 });
  return { ...render(<RouterProvider router={router} />), router };
}

it("keeps invoice edits on Back until the user confirms discard", async () => {
  const user = userEvent.setup();
  const { router } = renderPage();
  await user.click(await screen.findByRole("button", { name: "New invoice" }));
  await user.type(screen.getByLabelText("Client name"), "Synthetic Client");
  await act(() => router.navigate(-1));
  await user.click(await screen.findByRole("button", { name: "Keep editing" }));
  expect(screen.getByLabelText("Client name")).toHaveValue("Synthetic Client");
  await user.click(screen.getByRole("link", { name: "Home" }));
  await user.click(await screen.findByRole("button", { name: "Discard changes" }));
  expect(await screen.findByRole("heading", { name: "Home" })).toBeInTheDocument();
});
