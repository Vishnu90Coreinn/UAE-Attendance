import { useEffect, useMemo, useRef, useState, type FocusEvent, type FormEvent } from "react";
import { Check, Copy, Loader2, Plus, Save, Trash2, X } from "lucide-react";
import { createInvoice, listInvoiceClients, listInvoices, updateInvoice, type Invoice, type InvoiceClient, type InvoiceInput, type InvoiceVatTreatment } from "../../api/invoices";
import { getDocumentSettings } from "../../api/documentSettings";
import { TextField } from "../../components/TextField";
import { UnsavedChangesGuard } from "../../components/UnsavedChangesGuard";
import { Button, Card, IconButton, Select, Textarea, cx } from "../../ui";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { MAX_LINES, parseNumber, todoText, validateInvoice } from "./invoiceValidation";
import { addDays, daysFrom, termDays, TERMS } from "./invoiceTerms";
import { errorMessage, fieldErrors, todayInDubai } from "./invoiceUi";
import { formatMoney, invoiceTotals, lineAmounts, VAT_TYPES } from "./invoiceMath";

interface LineDraft {
  /** Keeps a row's boxes with it when another row is added or removed. */
  key: number;
  description: string;
  quantity: string;
  rate: string;
}

interface Props {
  /** The draft being edited; undefined starts a new invoice. */
  invoice?: Invoice;
  onSaved: (invoice: Invoice) => void;
  onCancel: () => void;
}

const MANUAL = "manual";

let lastKey = 0;
const newLine = (description = "", quantity = "1", rate = ""): LineDraft => ({ key: ++lastKey, description, quantity, rate });

export function InvoiceEditor({ invoice, onSaved, onCancel }: Props) {
  const [clients, setClients] = useState<InvoiceClient[]>([]);
  const desktop = useIsDesktop();
  const form = useRef<HTMLFormElement>(null);
  /** What was picked in the client list; null until something is. */
  const [picked, setClientChoice] = useState<string | null>(invoice ? (invoice.clientId ? String(invoice.clientId) : MANUAL) : null);
  const [clientName, setClientName] = useState(invoice?.clientName ?? "");
  const [clientTrn, setClientTrn] = useState(invoice?.clientTrn ?? "");
  const [clientAddress, setClientAddress] = useState(invoice?.clientAddress ?? "");
  const [invoiceDate, setInvoiceDate] = useState(invoice?.invoiceDate ?? todayInDubai());
  /** A due date chosen by hand; null lets it follow the payment terms. */
  const [enteredDueDate, setDueDate] = useState<string | null>(() =>
    invoice && invoice.dueDate !== addDays(invoice.invoiceDate, termDays(invoice.paymentTerms) ?? 0) ? invoice.dueDate : null,
  );
  const [customTerms, setCustomTerms] = useState(false);
  /** The number of the invoice the client's usual terms and project were taken from. */
  const [filledFrom, setFilledFrom] = useState<string | null>(null);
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
      ? invoice.lines.map((l) => newLine(l.description, String(l.quantity), String(l.rate)))
      : [newLine()],
  );
  const [vatTreatment, setVatTreatment] = useState<InvoiceVatTreatment>(invoice?.vatTreatment ?? "Standard");
  /** Set by a save attempt; from then on every problem shows. */
  const [attempted, setAttempted] = useState(false);
  /** Boxes left with something in them: a mistake there shows at once. An empty box waits for Save. */
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  /** What the server said, kept until the form changes. */
  const [refused, setRefused] = useState<{ form: string; errors: Record<string, string>; message: string } | null>(null);
  const [pending, setPending] = useState(false);
  const days = termDays(paymentTerms);
  const dueDate = enteredDueDate ?? addDays(invoiceDate, days ?? 0);
  // With no client list to choose from, or once a name is typed, the name boxes are what counts.
  const clientChoice = picked ?? (clients.length === 0 || clientName ? MANUAL : "");
  const draft = JSON.stringify({ picked, clientName, clientTrn, clientAddress, invoiceDate, enteredDueDate, lpoRef, pcRef, project, scope, vatTreatment, lines });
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
      const q = parseNumber(l.quantity, 3);
      const r = parseNumber(l.rate, 2);
      return Number.isFinite(q) && Number.isFinite(r) ? lineAmounts(q, r, vatTreatment) : { taxable: 0, vat: 0, amount: 0 };
    });
    return { amounts, ...invoiceTotals(amounts) };
  }, [lines, vatTreatment]);

  /** The line whose description takes the cursor once it is drawn. */
  const [focusLine, setFocusLine] = useState<number | null>(null);
  useEffect(() => {
    if (focusLine === null) return;
    form.current?.querySelector<HTMLTextAreaElement>(`[data-field="lines[${focusLine}].description"] textarea`)?.focus();
    setFocusLine(null);
  }, [focusLine]);

  const full = lines.length >= MAX_LINES;
  function addLine(after: number, line = newLine()) {
    if (full) return;
    setLines((current) => [...current.slice(0, after + 1), line, ...current.slice(after + 1)]);
    setFocusLine(after + 1);
  }

  /** A saved client's last invoice shows the terms and project usually agreed with them. */
  async function chooseClient(value: string) {
    setClientChoice(value);
    setFilledFrom(null);
    if (invoice || value === "" || value === MANUAL) return;
    try {
      const last = (await listInvoices({ clientId: Number(value) }))
        ?.filter((i) => i.status !== "Cancelled")
        .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate) || b.id - a.id)[0];
      if (!last) return;
      const usual = TERMS.find((t) => t.days === daysFrom(last.invoiceDate, last.dueDate));
      // Anything already chosen or typed stays.
      if (usual && !customTerms && enteredDueDate === null) setPaymentTerms((current) => current ?? usual.text);
      if (last.project) setProject((current) => current || last.project);
      if (usual || last.project) setFilledFrom(last.number ?? "their last draft");
    } catch {
      // A convenience only; the form works without it.
    }
  }

  const goTo = (field: string) => form.current?.querySelector<HTMLElement>(`[data-field="${field}"] :is(input, textarea, select)`)?.focus();

  const problems = validateInvoice({ clientChoice, clientName, invoiceDate, dueDate, lines, total: preview.total });
  const version = JSON.stringify([draft, paymentTerms, notes]);
  const server = refused?.form === version ? refused : null;
  const errors: Record<string, string> = {
    ...server?.errors,
    ...Object.fromEntries(Object.entries(problems).filter(([field]) => attempted || touched.has(field))),
  };
  const failure = server?.message ?? (attempted && Object.keys(problems).length > 0 ? "Check the highlighted boxes." : null);

  function leave(event: FocusEvent<HTMLFormElement>) {
    const box = event.target as HTMLElement as HTMLInputElement;
    const field = box.closest<HTMLElement>("[data-field]")?.dataset.field;
    if (field && box.value?.trim()) setTouched((current) => new Set(current).add(field));
  }

  function updateLine(index: number, patch: Partial<LineDraft>) {
    setLines((current) => current.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setRefused(null);
    setAttempted(true);
    const first = Object.keys(problems)[0];
    if (first) {
      goTo(first);
      return;
    }
    const body: InvoiceInput = {
      clientId: clientChoice === MANUAL ? null : Number(clientChoice),
      clientName, clientTrn, clientAddress, invoiceDate, dueDate, paymentTerms, lpoRef, pcRef, project, scope, notes, vatTreatment,
      lines: lines.map((l) => ({ description: l.description, quantity: parseNumber(l.quantity, 3), rate: parseNumber(l.rate, 2) })),
    };
    setPending(true);
    try {
      const result = invoice ? await updateInvoice(invoice.id, body) : await createInvoice(body);
      setStored(true);
      setPending(false);
      onSaved(result);
    } catch (error) {
      const fields = fieldErrors(error);
      setRefused({ form: version, errors: fields, message: Object.keys(fields).length > 0 ? "Please fix the highlighted fields." : errorMessage(error) });
      setPending(false);
    }
  }

  const saved = clients.find((c) => String(c.id) === clientChoice);
  const activeTerm = customTerms ? undefined : TERMS.find((t) => t.days === days && dueDate === addDays(invoiceDate, t.days));
  const custom = !activeTerm;

  /** What still stops a save, each with the box that needs filling. */
  const missing = Object.entries(problems).map(([field, message]) => ({ field, text: todoText(field, message) }));

  const heading = "text-xs font-semibold uppercase tracking-wider text-ink-600";
  const mobileLabel = "mb-0.5 block text-xs text-ink-600 @2xl:hidden";
  const columns = "@2xl:grid-cols-[1.25rem_minmax(0,1fr)_4.5rem_6.5rem_7rem_4.75rem]";
  const termButton = (on: boolean) =>
    cx("min-h-11 rounded-lg border px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 md:min-h-9", on ? "border-brand-600 bg-brand-600 text-white" : "border-ink-300 bg-white text-ink-700 hover:bg-ink-50");

  return (
    <form ref={form} onSubmit={submit} onBlur={leave} noValidate aria-label={invoice ? "Edit draft invoice" : "New invoice"} className="@container">
      <UnsavedChangesGuard dirty={dirty} pending={pending} subject="invoice edits" cancelLabel="Keep editing" />
      <div className="grid items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_17rem]">
        <Card className="min-w-0 divide-y divide-line">
          <section className="@container p-5">
            <div className="grid gap-6 @2xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
              <div className="space-y-3">
                <h3 className={heading}>Bill to</h3>
                <div data-field="clientId">
                  <Select label="Client" value={clientChoice} onChange={(e) => void chooseClient(e.target.value)} error={errors.clientId}>
                    {clients.length > 0 && <option value="">Choose a client…</option>}
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                    <option value={MANUAL}>+ New client</option>
                  </Select>
                </div>
                {clientChoice === MANUAL ? (
                  <div className="grid gap-3 @md:grid-cols-2">
                    <div data-field="clientName" className="@md:col-span-2">
                      <TextField label="Client name" hint="A new name is added to your client list when you save." value={clientName} onChange={(e) => setClientName(e.target.value)} error={errors.clientName} maxLength={120} />
                    </div>
                    <TextField label="Client TRN" value={clientTrn} onChange={(e) => setClientTrn(e.target.value)} error={errors.clientTrn} maxLength={30} />
                    <Textarea label="Client address" rows={1} value={clientAddress} onChange={(e) => setClientAddress(e.target.value)} error={errors.clientAddress} maxLength={250} />
                  </div>
                ) : (
                  saved && (
                    <div className="rounded-lg border border-line bg-ink-50 px-3 py-2 text-sm text-ink-600">
                      <p className="font-semibold text-ink-900">{saved.name}</p>
                      {saved.trn && <p>TRN {saved.trn}</p>}
                      {saved.address && <p>{saved.address}</p>}
                    </div>
                  )
                )}
              </div>
              <div className="@container space-y-3">
                <h3 className={heading}>Dates</h3>
                <div className="grid gap-3 @[20rem]:grid-cols-2">
                  <div data-field="invoiceDate">
                    <TextField label="Invoice date" type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} error={errors.invoiceDate} />
                  </div>
                  <div data-field="dueDate">
                    <TextField label="Due date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} error={errors.dueDate} />
                  </div>
                </div>
                <div role="group" aria-label="Payment terms" className="flex flex-wrap gap-2">
                  {TERMS.map((t) => (
                    <button key={t.days} type="button" aria-pressed={activeTerm === t} className={termButton(activeTerm === t)}
                      onClick={() => { setCustomTerms(false); setPaymentTerms(t.text); setDueDate(null); }}>
                      {t.label}
                    </button>
                  ))}
                  <button type="button" aria-pressed={custom} className={termButton(custom)} onClick={() => { setCustomTerms(true); setDueDate(dueDate); }}>
                    Custom
                  </button>
                </div>
                {(custom || errors.paymentTerms) && (
                  <TextField label="Payment terms" hint="Printed on the invoice." value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} error={errors.paymentTerms} maxLength={40} />
                )}
              </div>
            </div>
            {filledFrom && <p role="status" className="mt-3 text-sm text-ink-600">Terms and project follow {filledFrom}. Change them if this job differs.</p>}
          </section>

          <section className="@container p-5">
            <h3 className={heading}>Job references <span className="font-normal normal-case tracking-normal">optional</span></h3>
            <div className="mt-3 grid gap-3 @md:grid-cols-2 @2xl:grid-cols-4">
              <TextField label="Project" value={project} onChange={(e) => setProject(e.target.value)} error={errors.project} maxLength={120} />
              <TextField label="LPO reference" value={lpoRef} onChange={(e) => setLpoRef(e.target.value)} error={errors.lpoRef} maxLength={80} />
              <TextField label="PC reference" value={pcRef} onChange={(e) => setPcRef(e.target.value)} error={errors.pcRef} maxLength={80} />
              <TextField label="Scope" value={scope} onChange={(e) => setScope(e.target.value)} error={errors.scope} maxLength={120} />
            </div>
          </section>

          <section className="@container p-5">
            <h3 className={heading}>Work billed</h3>
            {errors.lines && <p role="alert" className="mt-2 text-sm text-danger">{errors.lines}</p>}
            <div aria-hidden="true" className={cx("mt-3 hidden gap-2 border-b border-line pb-1 text-xs font-semibold text-ink-600 @2xl:grid", columns)}>
              <span>#</span><span>Description</span><span className="text-right">Area</span><span className="text-right">Rate (AED)</span><span className="text-right">Amount</span><span />
            </div>
            <ul aria-label="Invoice lines">
              {lines.map((line, i) => (
                <li key={line.key} className={cx("grid grid-cols-2 items-start gap-2 border-b border-line py-3 @md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto]", columns)}>
                  <span className="hidden pt-3 text-sm text-ink-600 @2xl:block">{i + 1}</span>
                  <div data-field={`lines[${i}].description`} className="col-span-full @2xl:col-span-1 [&_textarea]:field-sizing-content">
                    <span aria-hidden="true" className={mobileLabel}>Description</span>
                    <Textarea hideLabel label={`Description, line ${i + 1}`} rows={1} placeholder="e.g. Supply and install 12 mm tempered glass"
                      value={line.description} onChange={(e) => updateLine(i, { description: e.target.value })}
                      onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
                      error={errors[`lines[${i}].description`]} maxLength={500} />
                  </div>
                  <div data-field={`lines[${i}].quantity`}>
                    <span aria-hidden="true" className={mobileLabel}>Area</span>
                    <TextField hideLabel label={`Area, line ${i + 1}`} inputMode="decimal" onFocus={(e) => e.target.select()} value={line.quantity} onChange={(e) => updateLine(i, { quantity: e.target.value })} error={errors[`lines[${i}].quantity`]} />
                  </div>
                  <div data-field={`lines[${i}].rate`}>
                    <span aria-hidden="true" className={mobileLabel}>Rate (AED)</span>
                    <TextField hideLabel label={`Rate, line ${i + 1}`} inputMode="decimal" placeholder="0.00" onFocus={(e) => e.target.select()} value={line.rate} onChange={(e) => updateLine(i, { rate: e.target.value })}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLine(i); } }}
                      error={errors[`lines[${i}].rate`]} />
                  </div>
                  <p className="self-center text-right text-sm font-semibold tabular-nums text-ink-900 @2xl:self-start @2xl:pt-3">
                    <span className="block text-xs font-normal text-ink-600 @2xl:hidden">Amount</span>
                    {formatMoney(preview.amounts[i].amount)}
                    {preview.amounts[i].vat > 0 && <span className="block text-xs font-normal text-ink-600">incl. VAT {formatMoney(preview.amounts[i].vat)}</span>}
                  </p>
                  <div className="flex justify-end gap-1 self-center @2xl:self-start @2xl:pt-1">
                    <IconButton icon={Copy} label={`Duplicate line ${i + 1}`} disabled={full} onClick={() => addLine(i, newLine(line.description, line.quantity, line.rate))} />
                    <IconButton icon={Trash2} label={`Remove line ${i + 1}`} tone="danger" disabled={lines.length === 1} onClick={() => setLines((c) => c.filter((_, j) => j !== i))} />
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <Button variant="secondary" size="sm" icon={Plus} disabled={full} onClick={() => addLine(lines.length - 1)}>
                Add line
              </Button>
              <span className={cx("text-xs text-ink-600", !full && "hidden @2xl:inline")}>
                {full ? `An invoice can have at most ${MAX_LINES} lines.` : "Enter in the rate box adds the next line"}
              </span>
            </div>
          </section>

          <details className="p-5" open={errors.notes ? true : undefined}>
            <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-brand-700">Notes printed on the invoice</summary>
            <div className="mt-3">
              <Textarea label="Notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} error={errors.notes} maxLength={300} />
            </div>
          </details>
        </Card>

        {/* On a narrow screen the two halves join the form's own grid, so the save bar can stay at the bottom of the window. */}
        <div className="contents @4xl:sticky @4xl:top-4 @4xl:block @4xl:space-y-3">
          <Card className="space-y-4 p-4">
            <dl className="space-y-1 text-sm text-ink-700" aria-label="Totals preview">
              <div>
                <dt className="text-xs font-semibold text-ink-600">Total (AED)</dt>
                <dd className="text-3xl font-bold tabular-nums text-ink-900">{formatMoney(preview.total)}</dd>
              </div>
              <div className="flex justify-between pt-2"><dt>Sub total</dt><dd className="tabular-nums">{formatMoney(preview.subTotal)}</dd></div>
              <div className="flex justify-between"><dt>{VAT_TYPES[vatTreatment].total}</dt><dd className="tabular-nums">{formatMoney(preview.vatTotal)}</dd></div>
            </dl>
            <fieldset>
              <legend className="text-xs font-semibold text-ink-600">VAT on every line</legend>
              <div className="mt-1 space-y-1">
                {Object.entries(VAT_TYPES).map(([value, type]) => (
                  <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-sm has-checked:border-brand-600 has-checked:bg-brand-50 md:min-h-9">
                    <input type="radio" name="vatTreatment" value={value} checked={vatTreatment === value} onChange={() => setVatTreatment(value as InvoiceVatTreatment)} />
                    {type.option}
                  </label>
                ))}
              </div>
              {errors.vatTreatment && <p className="mt-1 text-sm text-danger">{errors.vatTreatment}</p>}
            </fieldset>
            {missing.length === 0 ? (
              <p className="flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-800">
                <Check aria-hidden="true" size={16} /> Ready to save
              </p>
            ) : (
              <ul aria-label="Still needed" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                {missing.map((m) => (
                  <li key={m.field}>
                    <button type="button" className="min-h-11 text-left underline md:min-h-8" onClick={() => goTo(m.field)}>{m.text}</button>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-ink-600">Preview only. The final amounts are calculated when you save.</p>
          </Card>

          <div className={cx("sticky z-10 rounded-card border border-line bg-white p-3 shadow-card @4xl:static", desktop ? "bottom-0" : "bottom-[calc(4.5rem+env(safe-area-inset-bottom))]")}>
            {failure && (
              <p role="alert" className="mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {failure}
              </p>
            )}
            <div className="flex items-center gap-3 @4xl:flex-col @4xl:items-stretch">
              <p aria-hidden="true" className="mr-auto whitespace-nowrap text-sm font-bold tabular-nums text-ink-900 @4xl:hidden">AED {formatMoney(preview.total)}</p>
              <Button variant="secondary" icon={X} onClick={onCancel} disabled={pending} className="@4xl:order-2">
                Cancel
              </Button>
              <Button type="submit" icon={pending ? Loader2 : Save} disabled={pending} aria-busy={pending}>
                {pending ? "Saving..." : "Save draft"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}
