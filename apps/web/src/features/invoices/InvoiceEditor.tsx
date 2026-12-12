import { useEffect, useMemo, useState, type FormEvent } from "react";
import { installation } from "../../branding";
import { Loader2, Plus, Save, Trash2, X } from "lucide-react";
import { createInvoice, listInvoiceClients, updateInvoice, type Invoice, type InvoiceClient, type InvoiceInput, type InvoiceVatSummary, type InvoiceVatTreatment } from "../../api/invoices";
import { getDocumentSettings } from "../../api/documentSettings";
import { TextField } from "../../components/TextField";
import { UnsavedChangesGuard } from "../../components/UnsavedChangesGuard";
import { Button, Card, IconButton, Input, Select, Textarea, Table, TableScroll, THead, Th, TRow, Td } from "../../ui";
import { errorMessage, fieldErrors, todayInDubai } from "./invoiceUi";
import { formatMoney, invoiceTotals, LINE_VAT_OPTIONS, LINE_VAT_TYPES, lineAmounts, VAT_TYPES } from "./invoiceMath";

interface LineDraft {
  description: string;
  quantity: string;
  rate: string;
  /** Used only while the invoice is set to "Choose per line". */
  vatTreatment: InvoiceVatTreatment;
}

interface Props {
  /** The draft being edited; undefined starts a new invoice. */
  invoice?: Invoice;
  onSaved: (invoice: Invoice) => void;
  onCancel: () => void;
}

const MANUAL = "manual";

function validMoney(text: string): boolean {
  return /^\d+(\.\d{1,2})?$/.test(text.trim());
}

export function InvoiceEditor({ invoice, onSaved, onCancel }: Props) {
  const [clients, setClients] = useState<InvoiceClient[]>([]);
  const [clientChoice, setClientChoice] = useState<string>(invoice?.clientId ? String(invoice.clientId) : MANUAL);
  const [clientName, setClientName] = useState(invoice?.clientName ?? "");
  const [clientTrn, setClientTrn] = useState(invoice?.clientTrn ?? "");
  const [clientAddress, setClientAddress] = useState(invoice?.clientAddress ?? "");
  const [invoiceDate, setInvoiceDate] = useState(invoice?.invoiceDate ?? todayInDubai());
  const [dueDate, setDueDate] = useState(invoice?.dueDate ?? todayInDubai());
  const [enteredPaymentTerms, setPaymentTerms] = useState<string | null>(null);
  const [lpoRef, setLpoRef] = useState(invoice?.lpoRef ?? "");
  const [pcRef, setPcRef] = useState(invoice?.pcRef ?? "");
  const [project, setProject] = useState(invoice?.project ?? "");
  const [scope, setScope] = useState(invoice?.scope ?? "");
  const [enteredNotes, setNotes] = useState<string | null>(null);
  const [defaults, setDefaults] = useState({ paymentTerms: "", notes: "" });
  const originalPaymentTerms = invoice?.paymentTerms ?? defaults.paymentTerms;
  const originalNotes = invoice?.notes ?? defaults.notes;
  const paymentTerms = enteredPaymentTerms ?? originalPaymentTerms;
  const notes = enteredNotes ?? originalNotes;
  const [lines, setLines] = useState<LineDraft[]>(
    invoice
      ? invoice.lines.map((l) => ({ description: l.description, quantity: String(l.quantity), rate: String(l.rate), vatTreatment: l.vatTreatment ?? "Standard" }))
      : [{ description: "", quantity: "1", rate: "0", vatTreatment: "Standard" }],
  );
  const [vatTreatment, setVatTreatment] = useState<InvoiceVatSummary>(invoice?.vatTreatment ?? "Standard");
  const perLine = vatTreatment === "Mixed";
  const lineVat = (line: LineDraft): InvoiceVatTreatment => (vatTreatment === "Mixed" ? line.vatTreatment : vatTreatment);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const draft = JSON.stringify({ clientChoice, clientName, clientTrn, clientAddress, invoiceDate, dueDate, lpoRef, pcRef, project, scope, vatTreatment, lines });
  const [originalDraft] = useState(draft);
  /** Set once the invoice is stored, so the unsaved-changes guard lets the page go back to the list. */
  const [stored, setStored] = useState(false);
  const dirty = !stored && (draft !== originalDraft || paymentTerms !== originalPaymentTerms || notes !== originalNotes);
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);

  useEffect(() => {
    let cancelled = false;
    listInvoiceClients().then((list) => !cancelled && setClients(list)).catch(() => undefined);
    if (!invoice) {
      getDocumentSettings()
        .then((s) => {
          if (cancelled) return;
          setDefaults({ paymentTerms: s.defaultPaymentTerms, notes: s.defaultInvoiceNotes });
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [invoice]);

  const preview = useMemo(() => {
    const amounts = lines.map((l) => {
      const q = Number(l.quantity);
      const r = Number(l.rate);
      return Number.isFinite(q) && Number.isFinite(r) ? lineAmounts(q, r, vatTreatment === "Mixed" ? l.vatTreatment : vatTreatment) : { taxable: 0, vat: 0, amount: 0 };
    });
    return { amounts, ...invoiceTotals(amounts) };
  }, [lines, vatTreatment]);

  function updateLine(index: number, patch: Partial<LineDraft>) {
    setLines((current) => current.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  }

  function chooseVat(next: InvoiceVatSummary) {
    // Going per line starts every line from the type the whole invoice had.
    if (next === "Mixed" && vatTreatment !== "Mixed") setLines((current) => current.map((l) => ({ ...l, vatTreatment })));
    setVatTreatment(next);
  }

  function validate(): Record<string, string> {
    const found: Record<string, string> = {};
    if (clientChoice === MANUAL && clientName.trim() === "") found.clientName = "Choose or enter the client.";
    if (!invoiceDate) found.invoiceDate = "Enter the invoice date.";
    if (!dueDate) found.dueDate = "Enter the due date.";
    else if (invoiceDate && dueDate < invoiceDate) found.dueDate = "The due date cannot be before the invoice date.";
    if (lines.length === 0) found.lines = "Add at least one line.";
    lines.forEach((l, i) => {
      if (l.description.trim() === "") found[`lines[${i}].description`] = "Enter a description.";
      if (!validMoney(l.quantity)) found[`lines[${i}].quantity`] = "Enter 0 or more, up to 2 decimals.";
      if (!validMoney(l.rate)) found[`lines[${i}].rate`] = "Enter 0 or more, up to 2 decimals.";
    });
    return found;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const body: InvoiceInput = {
      clientId: clientChoice === MANUAL ? null : Number(clientChoice),
      clientName, clientTrn, clientAddress, invoiceDate, dueDate, paymentTerms, lpoRef, pcRef, project, scope, notes,
      vatTreatment: vatTreatment === "Mixed" ? undefined : vatTreatment,
      lines: lines.map((l) => ({ description: l.description, quantity: Number(l.quantity), rate: Number(l.rate), ...(perLine ? { vatTreatment: lineVat(l) } : {}) })),
    };
    setPending(true);
    try {
      const result = invoice ? await updateInvoice(invoice.id, body) : await createInvoice(body);
      setStored(true);
      setPending(false);
      onSaved(result);
    } catch (error) {
      const server = fieldErrors(error);
      setErrors(server);
      setFailure(Object.keys(server).length > 0 ? "Please fix the highlighted fields." : errorMessage(error));
      setPending(false);
    }
  }

  const saved = clients.find((c) => String(c.id) === clientChoice);

  return (
    <form onSubmit={submit} noValidate aria-label={invoice ? "Edit draft invoice" : "New invoice"} className="space-y-5">
      <UnsavedChangesGuard dirty={dirty} pending={pending} subject="invoice edits" cancelLabel="Keep editing" />
      <Card className="space-y-4 p-5">
        <h3 className="text-base font-semibold text-ink-900">Client</h3>
        <Select label="Client" value={clientChoice} onChange={(e) => setClientChoice(e.target.value)} error={errors.clientId}>
          <option value={MANUAL}>Enter manually</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        {clientChoice === MANUAL ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Client name" hint="A new name is added to your client list when you save." value={clientName} onChange={(e) => setClientName(e.target.value)} error={errors.clientName} maxLength={120} />
            <TextField label="Client TRN" value={clientTrn} onChange={(e) => setClientTrn(e.target.value)} error={errors.clientTrn} maxLength={30} />
            <div className="sm:col-span-2">
              <Textarea label="Client address" rows={2} value={clientAddress} onChange={(e) => setClientAddress(e.target.value)} error={errors.clientAddress} maxLength={250} />
            </div>
          </div>
        ) : (
          saved && (
            <p className="text-sm text-ink-600">
              {saved.trn ? `TRN ${saved.trn}. ` : ""}
              {saved.address}
            </p>
          )
        )}
      </Card>

      <Card className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
        <TextField label="Invoice date" type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} error={errors.invoiceDate} />
        <TextField label="Due date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} error={errors.dueDate} />
        <TextField label="Payment terms" value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} error={errors.paymentTerms} maxLength={40} />
        {installation.jobReferences && <TextField label="LPO reference" value={lpoRef} onChange={(e) => setLpoRef(e.target.value)} error={errors.lpoRef} maxLength={80} />}
        {installation.jobReferences && <TextField label="PC reference" value={pcRef} onChange={(e) => setPcRef(e.target.value)} error={errors.pcRef} maxLength={80} />}
        {installation.jobReferences && <TextField label="Project" value={project} onChange={(e) => setProject(e.target.value)} error={errors.project} maxLength={120} />}
        {installation.jobReferences && <TextField label="Scope" value={scope} onChange={(e) => setScope(e.target.value)} error={errors.scope} maxLength={120} />}
      </Card>

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-ink-900">Lines</h3>
          <Button variant="secondary" size="sm" icon={Plus} onClick={() => setLines((c) => [...c, { description: "", quantity: "1", rate: "0", vatTreatment: "Standard" }])}>
            Add line
          </Button>
        </div>
        {errors.lines && <p role="alert" className="mt-2 text-sm text-danger">{errors.lines}</p>}
        <div className="mt-3 max-w-xs">
          <Select label="VAT" hint={perLine ? "Choose the type on each line." : "Applies to every line on this invoice."} value={vatTreatment} onChange={(e) => chooseVat(e.target.value as InvoiceVatSummary)} error={errors.vatTreatment}>
            {Object.entries(VAT_TYPES).map(([value, type]) => (
              <option key={value} value={value}>
                {type.option}
              </option>
            ))}
          </Select>
        </div>
        <TableScroll className="mt-3">
          <Table className={perLine ? "min-w-[860px]" : "min-w-[720px]"}>
            <caption className="sr-only">Invoice lines</caption>
            <THead>
              <TRow className="hover:bg-transparent">
                <Th className="w-[38%]">Description</Th>
                <Th align="right" className="w-24">{installation.quantityLabel}</Th>
                <Th align="right" className="w-28">Rate (AED)</Th>
                {perLine && <Th className="w-40">VAT type</Th>}
                <Th align="right">{VAT_TYPES[vatTreatment].column}</Th>
                <Th align="right">Amount</Th>
                <Th className="w-12"><span className="sr-only">Remove</span></Th>
              </TRow>
            </THead>
            <tbody>
              {lines.map((line, i) => (
                <TRow key={i} className="align-top">
                  <Td>
                    <TextField hideLabel label={`Description, line ${i + 1}`} placeholder={installation.jobReferences ? "e.g. Supply and install 12 mm tempered glass" : "e.g. Consultation"} value={line.description} onChange={(e) => updateLine(i, { description: e.target.value })} error={errors[`lines[${i}].description`]} maxLength={500} />
                  </Td>
                  <Td>
                    <TextField hideLabel label={`${installation.quantityLabel}, line ${i + 1}`} inputMode="decimal" value={line.quantity} onChange={(e) => updateLine(i, { quantity: e.target.value })} error={errors[`lines[${i}].quantity`]} />
                  </Td>
                  <Td>
                    <TextField hideLabel label={`Rate, line ${i + 1}`} inputMode="decimal" value={line.rate} onChange={(e) => updateLine(i, { rate: e.target.value })} error={errors[`lines[${i}].rate`]} />
                  </Td>
                  {perLine && (
                    <Td>
                      <Select hideLabel label={`VAT type, line ${i + 1}`} value={line.vatTreatment} onChange={(e) => updateLine(i, { vatTreatment: e.target.value as InvoiceVatTreatment })} error={errors[`lines[${i}].vatTreatment`]}>
                        {LINE_VAT_TYPES.map((value) => (
                          <option key={value} value={value}>
                            {LINE_VAT_OPTIONS[value]}
                          </option>
                        ))}
                      </Select>
                    </Td>
                  )}
                  <Td numeric className="pt-5 text-ink-600">{formatMoney(preview.amounts[i].vat)}</Td>
                  <Td numeric className="pt-5 font-semibold text-ink-900">{formatMoney(preview.amounts[i].amount)}</Td>
                  <Td className="pt-3">
                    <IconButton icon={Trash2} label={`Remove line ${i + 1}`} tone="danger" disabled={lines.length === 1} onClick={() => setLines((c) => c.filter((_, j) => j !== i))} />
                  </Td>
                </TRow>
              ))}
            </tbody>
          </Table>
        </TableScroll>
        <dl className="mt-5 ml-auto w-full max-w-sm space-y-2 rounded-lg bg-ink-50 px-4 py-3 text-sm text-ink-700" aria-label="Totals preview">
          <div className="flex justify-between"><dt>Sub total</dt><dd className="tabular-nums">{formatMoney(preview.subTotal)}</dd></div>
          <div className="flex justify-between"><dt>{VAT_TYPES[vatTreatment].total}</dt><dd className="tabular-nums">{formatMoney(preview.vatTotal)}</dd></div>
          <div className="flex justify-between border-t border-line pt-2 text-base font-bold text-ink-900"><dt>Total (AED)</dt><dd className="tabular-nums">{formatMoney(preview.total)}</dd></div>
          <p className="pt-1 text-xs text-ink-500">Preview only. The final amounts are calculated when you save.</p>
        </dl>
      </Card>

      <Card className="p-5">
        <Textarea label="Notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} error={errors.notes} maxLength={300} />
      </Card>

      {failure && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {failure}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="secondary" icon={X} onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" icon={pending ? Loader2 : Save} disabled={pending} aria-busy={pending}>
          {pending ? "Saving..." : "Save draft"}
        </Button>
      </div>
    </form>
  );
}
