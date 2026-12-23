import { useState, type FormEvent } from "react";
import { Ban, Download, FileMinus, Loader2, Trash2 } from "lucide-react";
import { addCreditNote, cancelCreditNote, getCreditNotePdf, type CreditNote, type Invoice } from "../../api/invoices";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { Button, Card, CardHeader, IconButton, notify, Table, TableScroll, Textarea, THead, Th, TRow, Td } from "../../ui";
import { downloadFile } from "./download";
import { formatMoney, invoiceTotals, lineAmounts } from "./invoiceMath";
import { errorMessage, fieldErrors, formatDate, todayInDubai } from "./invoiceUi";
import { parseNumber } from "./invoiceValidation";

/** The credit notes raised against an invoice, each with its PDF and, for those allowed, a way to cancel it. */
export function CreditNotesCard({ invoice, canCancel, canDownload, onChanged }: { invoice: Invoice; canCancel: boolean; canDownload: boolean; onChanged: (i: Invoice) => void }) {
  const [cancelling, setCancelling] = useState<CreditNote | null>(null);
  const notes = invoice.creditNotes ?? [];
  if (notes.length === 0) return null;

  async function download(note: CreditNote) {
    try {
      downloadFile(await getCreditNotePdf(invoice.id, note.id), `${note.number}.pdf`);
    } catch (e) {
      notify.error(errorMessage(e));
    }
  }

  return (
    <Card className="invoice-controls">
      <CardHeader title="Credit notes" description={`Credited ${formatMoney(invoice.credited ?? 0)} of ${formatMoney(invoice.total)} AED`} />
      <TableScroll>
        <Table>
          <caption className="sr-only">Credit notes raised against this invoice</caption>
          <THead>
            <TRow className="hover:bg-transparent">
              <Th>Number</Th>
              <Th>Date</Th>
              <Th>Reason</Th>
              <Th align="right">Total (AED)</Th>
              <Th><span className="sr-only">Actions</span></Th>
            </TRow>
          </THead>
          <tbody>
            {notes.map((n) => (
              <TRow key={n.id}>
                <Td>{n.number}{n.status === "Cancelled" && <span className="ml-2 text-xs font-semibold text-danger">Cancelled</span>}</Td>
                <Td>{formatDate(n.noteDate)}</Td>
                <Td>{n.reason}{n.cancelReason && <span className="block text-xs text-ink-600">Cancelled: {n.cancelReason}</span>}</Td>
                <Td numeric>{formatMoney(n.total)}</Td>
                <Td>
                  <span className="flex justify-end gap-1">
                    {canDownload && <IconButton icon={Download} label={`Download ${n.number}`} onClick={() => void download(n)} />}
                    {canCancel && n.status === "Issued" && <IconButton icon={Ban} tone="danger" label={`Cancel ${n.number}`} onClick={() => setCancelling(n)} />}
                  </span>
                </Td>
              </TRow>
            ))}
          </tbody>
        </Table>
      </TableScroll>
      <Dialog open={!!cancelling} onClose={() => setCancelling(null)} title={`Cancel ${cancelling?.number ?? ""}?`}>
        {cancelling && (
          <CancelForm invoiceId={invoice.id} note={cancelling} onClose={() => setCancelling(null)}
            onDone={(updated) => { setCancelling(null); onChanged(updated); notify.success("Credit note cancelled."); }} />
        )}
      </Dialog>
    </Card>
  );
}

function CancelForm({ invoiceId, note, onClose, onDone }: { invoiceId: number; note: CreditNote; onClose: () => void; onDone: (i: Invoice) => void }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (reason.trim() === "") return setError("Enter the reason for cancelling.");
    setPending(true);
    try {
      onDone(await cancelCreditNote(invoiceId, note.id, reason));
    } catch (e) {
      setError(fieldErrors(e).reason ?? errorMessage(e));
      setPending(false);
    }
  }
  return (
    <form onSubmit={submit} noValidate className="mt-3 space-y-4">
      <p className="text-sm text-ink-700">The client owes this amount again. The number is kept and will not be reused.</p>
      <Textarea label="Reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} error={error} maxLength={300} />
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="secondary" onClick={onClose} disabled={pending}>Keep credit note</Button>
        <Button type="submit" variant="danger" icon={pending ? Loader2 : Ban} disabled={pending}>Cancel credit note</Button>
      </div>
    </form>
  );
}

export function CreditNoteDialog({ open, invoice, onClose, onDone }: { open: boolean; invoice: Invoice; onClose: () => void; onDone: (i: Invoice) => void }) {
  return (
    <Dialog open={open} onClose={onClose} title={`Credit note for ${invoice.number ?? ""}`} size="wide">
      <CreditNoteForm invoice={invoice} onClose={onClose} onDone={onDone} />
    </Dialog>
  );
}

/** Starts with the invoice's own lines: lower or remove them until the total is what is being taken back. */
function CreditNoteForm({ invoice, onClose, onDone }: { invoice: Invoice; onClose: () => void; onDone: (i: Invoice) => void }) {
  const [noteDate, setNoteDate] = useState(todayInDubai());
  const [reason, setReason] = useState("");
  const [lines, setLines] = useState(() => invoice.lines.map((l) => ({ key: l.lineNo, description: l.description, quantity: String(l.quantity), rate: String(l.rate) })));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  const totals = invoiceTotals(lines.map((l) => {
    const quantity = parseNumber(l.quantity, 3);
    const rate = parseNumber(l.rate, 2);
    return lineAmounts(Number.isNaN(quantity) ? 0 : quantity, Number.isNaN(rate) ? 0 : rate, invoice.vatTreatment);
  }));
  const over = totals.total > invoice.balanceDue;
  const change = (key: number, field: "description" | "quantity" | "rate", value: string) =>
    setLines((all) => all.map((l) => (l.key === key ? { ...l, [field]: value } : l)));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (!noteDate) found.noteDate = "Enter the date as day/month/year.";
    else if (noteDate < invoice.invoiceDate) found.noteDate = "The credit note cannot be dated before the invoice.";
    if (!reason.trim()) found.reason = "Enter why the credit is given.";
    lines.forEach((l, i) => {
      if (!l.description.trim()) found[`lines[${i}].description`] = "Enter a description.";
      if (Number.isNaN(parseNumber(l.quantity, 3))) found[`lines[${i}].quantity`] = "Enter a number, up to 3 decimals.";
      if (Number.isNaN(parseNumber(l.rate, 2))) found[`lines[${i}].rate`] = "Enter a number, up to 2 decimals.";
    });
    if (lines.length === 0) found.lines = "Add at least one line.";
    else if (totals.total <= 0) found.lines = "The credit must be above 0.";
    else if (over) found.lines = `The credit is more than the balance due (${formatMoney(invoice.balanceDue)}).`;
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setPending(true);
    try {
      onDone(await addCreditNote(invoice.id, {
        noteDate, reason,
        lines: lines.map((l) => ({ description: l.description, quantity: parseNumber(l.quantity, 3), rate: parseNumber(l.rate, 2) })),
      }));
    } catch (e) {
      const server = fieldErrors(e);
      setErrors(Object.keys(server).length > 0 ? server : { form: errorMessage(e) });
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-3 space-y-4">
      <p className="text-sm text-ink-700">Lower or remove lines until the total is what you are taking back. Once raised it cannot be edited, only cancelled.</p>
      <TextField label="Credit note date" type="date" value={noteDate} onChange={(e) => setNoteDate(e.target.value)} error={errors.noteDate} min={invoice.invoiceDate} max={todayInDubai()} />
      <Textarea label="Reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} error={errors.reason} maxLength={300} />
      <ul aria-label="Credit lines" className="space-y-3">
        {lines.map((l, i) => (
          <li key={l.key} className="space-y-2 rounded-lg border border-line p-3">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <TextField label={`Description, line ${i + 1}`} value={l.description} maxLength={500} onChange={(e) => change(l.key, "description", e.target.value)} error={errors[`lines[${i}].description`]} />
              </div>
              <IconButton icon={Trash2} tone="danger" label={`Remove line ${i + 1}`} disabled={lines.length === 1} onClick={() => setLines((all) => all.filter((x) => x.key !== l.key))} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <TextField label={`Area, line ${i + 1}`} inputMode="decimal" value={l.quantity} onChange={(e) => change(l.key, "quantity", e.target.value)} error={errors[`lines[${i}].quantity`]} />
              <TextField label={`Rate, line ${i + 1}`} inputMode="decimal" value={l.rate} onChange={(e) => change(l.key, "rate", e.target.value)} error={errors[`lines[${i}].rate`]} />
            </div>
          </li>
        ))}
      </ul>
      <dl aria-label="Credit totals" className="space-y-1 rounded-lg bg-ink-50 p-3 text-sm">
        <div className="flex justify-between"><dt>Sub total</dt><dd className="tabular-nums">{formatMoney(totals.subTotal)}</dd></div>
        <div className="flex justify-between"><dt>VAT</dt><dd className="tabular-nums">{formatMoney(totals.vatTotal)}</dd></div>
        <div className="flex justify-between font-bold"><dt>Total credit</dt><dd className="tabular-nums">AED {formatMoney(totals.total)}</dd></div>
        <div className={over ? "flex justify-between text-danger" : "flex justify-between text-ink-600"}>
          <dt>Balance due now</dt><dd className="tabular-nums">AED {formatMoney(invoice.balanceDue)}</dd>
        </div>
      </dl>
      {(errors.lines || errors.form) && <p role="alert" className="text-sm text-danger">{errors.lines ?? errors.form}</p>}
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="secondary" onClick={onClose} disabled={pending}>Close</Button>
        <Button type="submit" icon={pending ? Loader2 : FileMinus} disabled={pending} aria-busy={pending}>Raise credit note</Button>
      </div>
    </form>
  );
}
