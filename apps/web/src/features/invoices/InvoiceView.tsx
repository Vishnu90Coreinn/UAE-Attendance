import { useEffect, useRef, useState, type FormEvent } from "react";
import { Ban, Copy, Download, Loader2, Pencil, Send, Trash2, Wallet } from "lucide-react";
import {
  addPayment, cancelInvoice, deleteInvoice, duplicateInvoice, getInvoicePdf, issueInvoice, removePayment, type Invoice,
} from "../../api/invoices";
import { getDocumentSettings } from "../../api/documentSettings";
import { listFinAccounts, type FinAccount } from "../../api/finance";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { Button, Card, CardHeader, IconButton, Mark, notify, Select, Textarea, Table, TableScroll, THead, Th, TRow, Td } from "../../ui";
import { downloadFile } from "./download";
import { InvoiceDocument } from "./InvoiceDocument";
import { formatMoney } from "./invoiceMath";
import { errorMessage, fieldErrors, formatDate, InvoiceStatusBadges, todayInDubai } from "./invoiceUi";
import { rightsFor, type InvoiceRights } from "./invoiceRights";

interface Props {
  invoice: Invoice;
  canWrite: boolean;
  /** Recording a payment is open to more people than writing invoices; defaults to those who write. */
  canPay?: boolean;
  /** Finer than canWrite, which it replaces when given. */
  rights?: InvoiceRights;
  onChanged: (invoice: Invoice) => void;
  onEdit: () => void;
  onDeleted: () => void;
  onOpen: (invoice: Invoice) => void;
}

type Dialogs = null | "issue" | "delete" | "cancel" | "payment";

/** The server refuses to cancel an invoice that has payments; said up front instead of after the reason is typed. */
export const CANCEL_BLOCKED = "This invoice has payments. Remove them before cancelling.";

export function InvoiceView({ invoice, canWrite, canPay = canWrite, rights, onChanged, onEdit, onDeleted, onOpen }: Props) {
  const may = rights ?? rightsFor(canWrite);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setFailure(null);
    try {
      await action();
    } catch (error) {
      setFailure(errorMessage(error));
    } finally {
      setBusy(false);
      setDialog(null);
    }
  }

  const draft = invoice.status === "Draft";
  const issued = invoice.status === "Issued";

  return (
    <div className="space-y-5">
      <div className="invoice-controls flex flex-wrap items-center gap-2">
        <InvoiceStatusBadges status={invoice.displayStatus} overdue={invoice.isOverdue} />
        <span className="flex-1" />
        {may.download !== false && <Button
          variant="secondary" size="sm" icon={Download} disabled={busy}
          onClick={() => run(async () => downloadFile(await getInvoicePdf(invoice.id), `${invoice.number ?? `Draft-${invoice.id}`}.pdf`))}
        >
          Download PDF
        </Button>}
        {may.edit && draft && <Button variant="secondary" size="sm" icon={Pencil} onClick={onEdit}>Edit</Button>}
        {may.issue && draft && <Button size="sm" icon={Send} onClick={() => setDialog("issue")}>Issue invoice</Button>}
        {may.remove && draft && <Button variant="danger" size="sm" icon={Trash2} onClick={() => setDialog("delete")}>Delete draft</Button>}
        {/* A paid invoice owes nothing, and the server refuses a payment above the balance. */}
        {canPay && issued && invoice.balanceDue > 0 && <Button size="sm" icon={Wallet} onClick={() => setDialog("payment")}>Record payment</Button>}
        {may.create && <Button variant="secondary" size="sm" icon={Copy} disabled={busy} onClick={() => run(async () => { onOpen(await duplicateInvoice(invoice.id)); notify.success("Copied to a new draft."); })}>Duplicate</Button>}
        {may.cancel && issued && (
          <Button variant="danger" size="sm" icon={Ban} disabled={invoice.payments.length > 0} aria-describedby={invoice.payments.length > 0 ? "cancel-blocked" : undefined} onClick={() => setDialog("cancel")}>Cancel invoice</Button>
        )}
      </div>

      {may.cancel && issued && invoice.payments.length > 0 && <p id="cancel-blocked" className="invoice-controls text-right text-[13px] text-ink-600">{CANCEL_BLOCKED}</p>}

      {failure && (
        <p role="alert" className="invoice-controls rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {failure}
        </p>
      )}
      {invoice.status === "Cancelled" && (
        <p className="invoice-controls rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          Cancelled{invoice.cancelledUtc ? ` on ${formatDate(invoice.cancelledUtc.slice(0, 10))}` : ""}: {invoice.cancelReason}. The number {invoice.number} is kept and will not be reused.
        </p>
      )}

      <InvoiceDocument invoice={invoice} />

      {(issued || invoice.payments.length > 0) && (
        <Card className="invoice-controls">
          <CardHeader title="Payments" description={`Paid ${formatMoney(invoice.amountPaid)} of ${formatMoney(invoice.total)} AED`} />
          {invoice.payments.length === 0 ? (
            <p className="px-5 py-4 text-sm text-ink-600">No payments recorded yet.</p>
          ) : (
            <TableScroll>
              <Table>
                <caption className="sr-only">Payments received</caption>
                <THead>
                  <TRow className="hover:bg-transparent">
                    <Th>Date</Th>
                    <Th align="right">Amount (AED)</Th>
                    <Th>Method</Th>
                    <Th>Reference</Th>
                    <Th>Recorded by</Th>
                    {may.removePayment && issued && <Th><span className="sr-only">Actions</span></Th>}
                  </TRow>
                </THead>
                <tbody>
                  {invoice.payments.map((p) => (
                    <TRow key={p.id}>
                      <Td>{formatDate(p.paidDate)}</Td>
                      <Td numeric>{formatMoney(p.amount)}</Td>
                      <Td>{p.method}{p.inBooks === false && <span className="block text-xs text-ink-500">Not in the books</span>}</Td>
                      <Td>{p.reference || "-"}</Td>
                      <Td>{p.recordedBy}</Td>
                      {may.removePayment && issued && (
                        <Td>
                          <IconButton
                            icon={Trash2} tone="danger" label={`Remove payment of ${formatMoney(p.amount)} on ${formatDate(p.paidDate)}`} disabled={busy}
                            onClick={() => run(async () => { onChanged(await removePayment(invoice.id, p.id)); notify.success("Payment removed."); })}
                          />
                        </Td>
                      )}
                    </TRow>
                  ))}
                </tbody>
              </Table>
            </TableScroll>
          )}
        </Card>
      )}

      <IssueDialog
        open={dialog === "issue"} invoiceId={invoice.id} onClose={() => setDialog(null)}
        onDone={(updated) => { onChanged(updated); setDialog(null); notify.success("Invoice issued."); }}
      />
      <ConfirmDialog
        open={dialog === "delete"} title="Delete this draft?" confirmLabel="Delete draft" pending={busy}
        message="The draft is removed permanently. Issued invoices cannot be deleted."
        onCancel={() => setDialog(null)}
        onConfirm={() => run(async () => { await deleteInvoice(invoice.id); notify.success("Draft deleted."); onDeleted(); })}
      />
      <CancelDialog open={dialog === "cancel"} onClose={() => setDialog(null)} onDone={(updated) => { onChanged(updated); setDialog(null); notify.success("Invoice cancelled."); }} invoiceId={invoice.id} />
      <PaymentDialog
        open={dialog === "payment"} balance={invoice.balanceDue} invoiceId={invoice.id} onClose={() => setDialog(null)}
        onDone={(updated) => { onChanged(updated); setDialog(null); notify.success("Payment recorded."); }}
      />
    </div>
  );
}

/** Issuing: the manager can keep the suggested next number or type their own. The number must be unused. */
export function IssueDialog({ open, invoiceId, onClose, onDone }: { open: boolean; invoiceId: number; onClose: () => void; onDone: (i: Invoice) => void }) {
  const [suggested, setSuggested] = useState<string | null>(null);
  const [number, setNumber] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError(undefined);
    setPending(false);
    getDocumentSettings()
      .then((s) => {
        if (cancelled) return;
        const next = `INV-${String(s.nextInvoiceNumber).padStart(6, "0")}`;
        setSuggested(next);
        setNumber(next);
      })
      .catch(() => {
        if (cancelled) return;
        setSuggested(null);
        setNumber("");
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const typed = number.trim();
    setPending(true);
    setError(undefined);
    try {
      // Leaving the suggestion as it is keeps the automatic numbering in step.
      onDone(await issueInvoice(invoiceId, typed === "" || typed === suggested ? undefined : typed));
    } catch (e) {
      setError(fieldErrors(e).number ?? errorMessage(e));
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onClose={pending ? () => {} : onClose} title="Issue this invoice?">
      <form onSubmit={submit} noValidate className="mt-3 space-y-4">
        <p className="text-sm text-ink-700">The invoice can no longer be edited once it is issued. You can still record payments or cancel it.</p>
        <TextField
          label="Invoice number" value={number} onChange={(e) => setNumber(e.target.value)} error={error} maxLength={30}
          hint={suggested ? "Keep the suggested number or type your own. It must not be used by another invoice." : "Type the invoice number, or leave it blank for the next automatic one."}
        />
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button type="submit" icon={pending ? Loader2 : Send} disabled={pending} aria-busy={pending}>Issue invoice</Button>
        </div>
      </form>
    </Dialog>
  );
}

export function CancelDialog({ open, onClose, onDone, invoiceId }: { open: boolean; onClose: () => void; onDone: (i: Invoice) => void; invoiceId: number }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (reason.trim() === "") return setError("Enter the reason for cancelling.");
    setPending(true);
    try {
      onDone(await cancelInvoice(invoiceId, reason));
    } catch (e) {
      setError(fieldErrors(e).reason ?? errorMessage(e));
      setPending(false);
    }
  }
  return (
    <Dialog open={open} onClose={pending ? () => {} : onClose} title="Cancel this invoice?">
      <form onSubmit={submit} noValidate className="mt-3 space-y-4">
        <p className="text-sm text-ink-700">The invoice number is kept and will never be reused.</p>
        <Textarea label="Reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} error={error ?? undefined} maxLength={300} />
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" onClick={onClose} disabled={pending}>Keep invoice</Button>
          <Button type="submit" variant="danger" icon={pending ? Loader2 : Ban} disabled={pending}>Cancel invoice</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** How an invoice can be paid. The server keeps the words as text, so payments recorded before this list still show as typed. */
const PAYMENT_METHODS = ["Bank transfer", "Cash", "Cheque", "Card", "Other"];

export function PaymentDialog({ open, balance, invoiceId, onClose, onDone }: { open: boolean; balance: number; invoiceId: number; onClose: () => void; onDone: (i: Invoice) => void }) {
  const [paidDate, setPaidDate] = useState(todayInDubai());
  const [amount, setAmount] = useState(String(balance));
  const [method, setMethod] = useState(PAYMENT_METHODS[0]);
  const [reference, setReference] = useState("");
  const [accounts, setAccounts] = useState<FinAccount[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [accountId, setAccountId] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setAccountsLoading(true);
    setAccountsError(null);
    listFinAccounts().then((all) => {
      if (cancelled) return;
      const active = all.filter((a) => a.isActive);
      setAccounts(active);
    }).catch(() => { if (!cancelled) setAccountsError("Accounts could not be loaded. Close this form and try again."); })
      .finally(() => { if (!cancelled) setAccountsLoading(false); });
    return () => {
      cancelled = true;
    };
  }, [open]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (!/^\d+(\.\d{1,2})?$/.test(amount.trim()) || Number(amount) <= 0) found.amount = "Enter an amount above 0 with at most 2 decimals.";
    else if (Number(amount) > balance) found.amount = `The payment is more than the balance due (${formatMoney(balance)}).`;
    if (!paidDate) found.paidDate = "Enter the payment date.";
    if (accountsLoading || accountsError || accountId === "") found.accountId = "Choose the account the money went into.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setPending(true);
    try {
      onDone(await addPayment(invoiceId, { paidDate, amount: Number(amount), method, reference, accountId: accountId ? Number(accountId) : undefined }));
    } catch (e) {
      const server = fieldErrors(e);
      setErrors(Object.keys(server).length > 0 ? server : { amount: errorMessage(e) });
      setPending(false);
    }
  }
  return (
    <Dialog open={open} onClose={pending ? () => {} : onClose} title="Record payment" initialFocusRef={first}>
      <form onSubmit={submit} noValidate className="mt-3 space-y-4">
        <TextField label="Amount (AED)" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} error={errors.amount} hint={`Balance due ${formatMoney(balance)}`} inputRef={first} />
        <TextField label="Payment date" type="date" value={paidDate} onChange={(e) => setPaidDate(e.target.value)} error={errors.paidDate} max={todayInDubai()} />
        {accounts.length > 0 && (
          <Select label="Paid into" value={accountId} onChange={(e) => setAccountId(e.target.value)} error={errors.accountId} hint="The money is added to this account, so the books stay in step.">
            <option value="">Choose the receiving account</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        )}
        {accountsLoading && <p role="status">Loading receiving accounts...</p>}
        {accountsError && <p role="alert" className="text-sm text-red-700">{accountsError}</p>}
        {!accountsLoading && !accountsError && accounts.length === 0 && <p role="alert">Add an active bank or cash account before recording a payment.</p>}
        <Select label="Method" value={method} onChange={(e) => setMethod(e.target.value)} error={errors.method}>
          {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
        </Select>
        <TextField label="Reference (optional)" value={reference} onChange={(e) => setReference(e.target.value)} error={errors.reference} maxLength={60} />
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button type="submit" icon={pending ? Loader2 : Wallet} disabled={pending || accountsLoading || !!accountsError || accounts.length === 0}>Save payment</Button>
        </div>
      </form>
    </Dialog>
  );
}
