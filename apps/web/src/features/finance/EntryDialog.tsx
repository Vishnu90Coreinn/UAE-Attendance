import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Camera, FileText, Loader2, Paperclip, Plus, Save, Split, TriangleAlert, X } from "lucide-react";
import { Link } from "react-router-dom";
import { correctFinEntry, createFinEntry, listFinClients, listFinParties, listFinPayees, listFinTaxTypes, submitFinExpense, type FinAccount, type FinCategory, type FinClient, type FinEntry, type FinEntryKind, type FinPayee, type FinTaxType } from "../../api/finance";
import { ApiError } from "../../api/client";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { Button, Select, Textarea, cx } from "../../ui";
import { formatMoney, isVatSettlementCategory, todayInUae, parseMoneyInput, vatOf } from "./financeFormat";
import { NewCategory } from "./NewCategory";
import { formatBytes, receiptProblem, RECEIPT_MAX_FILES, shrinkPhoto } from "./receiptFile";

type FieldName = "noReceiptReason" | "recoverableTaxPercent" | "taxTypeId" | "amount" | "entryDate" | "categoryId" | "accountId" | "party" | "reference" | "notes" | "files" | "payeeId" | "clientId" | "lines";
const FIELDS: FieldName[] = ["noReceiptReason", "recoverableTaxPercent", "taxTypeId", "amount", "entryDate", "categoryId", "accountId", "party", "reference", "notes", "files", "payeeId", "clientId", "lines"];

interface LineDraft {
  categoryId: string;
  amount: string;
  note: string;
}
const LAST_ACCOUNT = "hrpayroll.finance.lastAccount";
const lastCategoryKey = (kind: FinEntryKind) => `hrpayroll.finance.last${kind}Category`;

function remembered(key: string, valid: number[]): string {
  try {
    const saved = localStorage.getItem(key);
    return saved && valid.includes(Number(saved)) ? saved : "";
  } catch {
    return "";
  }
}

interface EntryDialogProps {
  kind: FinEntryKind;
  /** When set, the dialog corrects this entry: it is voided and the saved form replaces it. */
  entry?: FinEntry;
  accounts: FinAccount[];
  categories: FinCategory[];
  onClose: () => void;
  onSaved: (entry: FinEntry) => void;
  variant: "center" | "sheet";
  /** When given, a new entry also offers "Save and add another"; it is called after each such save and the form stays open. */
  onSavedAndContinue?: (entry: FinEntry) => void;
  /** Staff entering an expense for approval: it is sent to the submit endpoint and the saved payees come from here. */
  submit?: { payees: FinPayee[]; taxTypes?: FinTaxType[] };
  /** When given, the form offers "New category"; the caller adds what was made to its list. */
  onCategoryCreated?: (category: FinCategory) => void;
  /** Opens a new entry already filled in and locked to one category (paying VAT to the tax authority, from the VAT page). */
  preset?: { categoryId: number; amount?: number; party?: string; title?: string };
}

/** Record an expense (receipt required) or an income (attachment optional). The amount comes first and the last account and category are remembered. */
export function EntryDialog({ kind, entry, accounts, categories: allCategories, onClose, onSaved, onSavedAndContinue, variant, submit: submitMode, onCategoryCreated, preset }: EntryDialogProps) {
  const categories = useMemo(() => allCategories.filter((c) => !c.isSystem), [allCategories]);   // the app's own categories are posted by the app, never picked here
  const income = kind === "Income";
  const LAST_CATEGORY = lastCategoryKey(kind);
  const [amount, setAmount] = useState(entry ? String(entry.amount) : preset?.amount ? String(preset.amount) : "");
  const [date, setDate] = useState(entry?.entryDate ?? todayInUae());
  const [categoryId, setCategoryId] = useState(() => (entry ? String(entry.categoryId) : preset ? String(preset.categoryId) : remembered(LAST_CATEGORY, categories.map((c) => c.id))));
  const [accountId, setAccountId] = useState(() => (entry ? String(entry.accountId) : "") || remembered(LAST_ACCOUNT, accounts.map((a) => a.id)) || (accounts.length === 1 ? String(accounts[0].id) : ""));
  const [party, setParty] = useState(entry?.party ?? preset?.party ?? "");
  const [payees, setPayees] = useState<FinPayee[]>(submitMode?.payees ?? []);
  const [taxTypes, setTaxTypes] = useState<FinTaxType[]>(submitMode?.taxTypes ?? []);
  const [taxStatus, setTaxStatus] = useState<"loading" | "ready" | "error">(submitMode ? "ready" : "loading");
  const [taxAttempt, setTaxAttempt] = useState(0);
  const taxUnavailable = taxStatus !== "ready";
  /**
   * "0" is "no VAT recorded", "" is "not chosen yet". A new entry starts on what its category says (never VAT, or a VAT type to offer first), then on what was chosen
   * for that category last time, and otherwise asks. Standard rated is never assumed: a salary saved with VAT on it would over-claim in the VAT return.
   */
  const startingTax = (category: string) => {
    const found = categories.find((c) => String(c.id) === category);
    if (!found) return "";
    if (found.noVat) return "0";
    if (found.defaultTaxTypeId) return String(found.defaultTaxTypeId);
    try {
      return localStorage.getItem(`hrpayroll.finance.catTax.${found.id}`) ?? "";
    } catch {
      return "";
    }
  };
  const [taxTypeId, setTaxTypeId] = useState(() => {
    if (!entry) return startingTax(categoryId);
    if (entry.taxTypeId != null) return String(entry.taxTypeId);
    // Correcting must not turn "nobody has said" into "No VAT" by itself: the form asks.
    return entry.noVatChosen || categories.find((c) => String(c.id) === categoryId)?.noVat ? "0" : "";
  });
  const [taxTouched, setTaxTouched] = useState(Boolean(entry));
  const [taxInclusive, setTaxInclusive] = useState(true);
  const [recovery, setRecovery] = useState(String(entry?.recoverableTaxPercent ?? 100));
  // An expense with no receipt: the reason is required, and the VAT starts as not recoverable because there is no tax invoice to claim it on.
  const [noReceipt, setNoReceipt] = useState(!!entry?.noReceiptReason);
  const [noReceiptReason, setNoReceiptReason] = useState(entry?.noReceiptReason ?? "");
  const [recoveryBeforeNoReceipt, setRecoveryBeforeNoReceipt] = useState<string | null>(null);
  function toggleNoReceipt(on: boolean) {
    setNoReceipt(on);
    setErrors((c) => ({ ...c, files: undefined, noReceiptReason: undefined }));
    if (submitMode) return;   // staff cannot set VAT recovery; the Manager decides at approval
    if (on) { setRecoveryBeforeNoReceipt(recovery); setRecovery("0"); }
    else if (recoveryBeforeNoReceipt !== null) { setRecovery(recoveryBeforeNoReceipt); setRecoveryBeforeNoReceipt(null); }
  }
  const [payeeId, setPayeeId] = useState(entry?.payeeId ? String(entry.payeeId) : "");
  // Income picks from the client list the invoices use; expenses pick from the saved payees.
  const [clients, setClients] = useState<FinClient[]>([]);
  const [clientId, setClientId] = useState(entry?.clientId ? String(entry.clientId) : "");
  const [split, setSplit] = useState((entry?.lines?.length ?? 0) > 1);
  const vatSettlement = !split && categoryId !== "" && isVatSettlementCategory(categoryId);
  const [lines, setLines] = useState<LineDraft[]>(() =>
    (entry?.lines?.length ?? 0) > 1 ? entry!.lines!.map((l) => ({ categoryId: String(l.categoryId), amount: String(l.amount), note: l.note ?? "" })) : [{ categoryId: "", amount: "", note: "" }, { categoryId: "", amount: "", note: "" }],
  );
  const [reference, setReference] = useState(entry?.reference ?? "");
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [keep, setKeep] = useState<number[]>(() => entry?.attachments.map((a) => a.id) ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const again = useRef(false);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (submitMode) return;   // staff may not read the manager lists; their payees arrive with the form
    listFinParties(kind).then((list) => !cancelled && setSuggestions(list)).catch(() => {});
    if (kind === "Income") listFinClients().then((list) => !cancelled && setClients(list)).catch(() => {});
    else listFinPayees(kind).then((list) => !cancelled && setPayees(list)).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (submitMode) return; // Staff receive the catalog with their expense options.
    let cancelled = false;
    listFinTaxTypes().then((list) => {
      if (cancelled) return;
      setTaxTypes(list);
      setTaxStatus("ready");
    }).catch(() => {
      if (!cancelled) setTaxStatus("error");
    });
    return () => { cancelled = true; };
  }, [submitMode, taxAttempt]);

  function pickPayee(value: string) {
    setPayeeId(value);
    const chosen = payees.find((p) => String(p.id) === value);
    if (!chosen) return;
    setParty(chosen.name);
    if (chosen.defaultCategoryId && !split && !categoryId && categories.some((c) => c.id === chosen.defaultCategoryId)) setCategoryId(String(chosen.defaultCategoryId));
  }

  const offered = clients.filter((c) => c.isActive);
  // Money that pays an invoice belongs on the invoice: entered here as well, the sale would be counted twice. The client is
  // the one picked or the name typed, switched off or not, so an old client's debt is still pointed out.
  const typed = party.trim().toLowerCase();
  const owing = income ? clients.find((c) => (clientId ? String(c.id) === clientId : c.name.toLowerCase() === typed) && c.unpaid > 0) : undefined;

  function pickClient(value: string) {
    setClientId(value);
    const chosen = clients.find((c) => String(c.id) === value);
    if (chosen) setParty(chosen.name);
  }

  function pickCategory(value: string) {
    setCategoryId(value);
    if (!taxTouched) setTaxTypeId(startingTax(value));
  }

  /** A category made here is chosen straight away: for the entry, or on the first split line that has none. */
  function takeNewCategory(category: FinCategory) {
    onCategoryCreated?.(category);
    setErrors((current) => ({ ...current, categoryId: undefined, lines: undefined }));
    if (!split) {
      setCategoryId(String(category.id));
      if (!taxTouched) setTaxTypeId("");   // a new category has no VAT default yet, so the form asks
      return;
    }
    setLines((current) => {
      const empty = current.findIndex((l) => !l.categoryId);
      return empty < 0 ? current : current.map((l, i) => (i === empty ? { ...l, categoryId: String(category.id) } : l));
    });
  }

  function startSplit() {
    setLines([{ categoryId, amount, note: "" }, { categoryId: "", amount: "", note: "" }]);
    setSplit(true);
  }

  function setLine(index: number, patch: Partial<LineDraft>) {
    setLines((current) => current.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  }

  /** What is still to be put on a line, in cents, so the lines can be seen to add up before saving. */
  const assignedCents = lines.reduce((sum, l) => sum + Math.round((parseMoneyInput(l.amount) ?? 0) * 100), 0);
  const totalCents = Math.round((parseMoneyInput(amount) ?? 0) * 100);
  const leftCents = totalCents - assignedCents;

  async function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = "";
    const accepted: File[] = [];
    for (const file of picked) {
      const prepared = await shrinkPhoto(file);
      const problem = receiptProblem(prepared);
      if (problem) {
        setErrors((current) => ({ ...current, files: problem }));
        return;
      }
      accepted.push(prepared);
    }
    setFiles((current) => {
      const next = [...current, ...accepted];
      if (next.length > RECEIPT_MAX_FILES) {
        setErrors((e) => ({ ...e, files: `Attach at most ${RECEIPT_MAX_FILES} files.` }));
        return current;
      }
      setErrors((e) => ({ ...e, files: undefined }));
      return next;
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (taxUnavailable || pending) return;
    const next: Partial<Record<FieldName, string>> = {};
    const value = parseMoneyInput(amount);
    if (!income && (parseMoneyInput(recovery) === null || (parseMoneyInput(recovery) ?? -1) < 0 || (parseMoneyInput(recovery) ?? 101) > 100)) next.recoverableTaxPercent = "Enter a VAT recovery percentage from 0 to 100.";
    if (value === null || value <= 0) next.amount = "Enter an amount above zero with at most 2 decimals.";
    if (!date) next.entryDate = "Enter the date.";
    if (!split && !categoryId) next.categoryId = "Choose a category.";
    let lineInput: { categoryId: number; amount: number; note?: string }[] | undefined;
    if (split) {
      const parsed = lines.map((l) => ({ categoryId: Number(l.categoryId), amount: parseMoneyInput(l.amount), note: l.note.trim() }));
      if (parsed.some((l) => !l.categoryId || l.amount === null || l.amount <= 0)) next.lines = "Every line needs a category and an amount above zero.";
      else if (leftCents !== 0) next.lines = leftCents > 0 ? `AED ${formatMoney(leftCents / 100)} is still to be put on a line.` : `The lines are AED ${formatMoney(-leftCents / 100)} over the amount.`;
      else lineInput = parsed.map((l) => ({ categoryId: l.categoryId, amount: l.amount as number, note: l.note || undefined }));
    }
    if (!accountId) next.accountId = income ? "Choose the account the money went into." : "Choose the account it was paid from.";
    if (!party.trim()) next.party = income ? "Enter who it was received from." : "Enter who was paid.";
    if (!vatSettlement && ((taxTypes.length > 0 && taxTypeId === "") || (taxTypeId !== "" && taxTypeId !== "0" && !chosenTax))) {
      next.taxTypeId = "Choose the VAT type, or \"No VAT recorded\" if this carries none.";
    }
    const hasPapers = files.length + keep.length > 0;
    if (!income && !hasPapers && !noReceipt) next.files = "Attach the receipt or supplier invoice, or tick \"I have no receipt\" and say why.";
    if (!income && !hasPapers && noReceipt && !noReceiptReason.trim()) next.noReceiptReason = "Say why there is no receipt, for example \"Taxi fare, none given\".";
    setErrors(next);
    setGeneral(null);
    if (Object.keys(next).length > 0 || value === null) return;

    setPending(true);
    try {
      const primary = split && lineInput ? [...lineInput].sort((a, b) => b.amount - a.amount)[0].categoryId : Number(categoryId);
      const input = { recoverableTaxPercent: income ? 100 : parseMoneyInput(recovery)!, taxTypeId: taxTypeId === "" ? null : Number(taxTypeId), taxInclusive, entryDate: date, categoryId: primary, accountId: Number(accountId), party: party.trim(), amount: value, reference: reference.trim(), notes: notes.trim(), files, noReceiptReason: !income && files.length + keep.length === 0 && noReceipt ? noReceiptReason.trim() : undefined, keepAttachmentIds: keep, payeeId: payeeId ? Number(payeeId) : null, clientId: offered.some((c) => String(c.id) === clientId) ? Number(clientId) : null, lines: lineInput };
      const saved = submitMode ? await submitFinExpense(input) : entry ? await correctFinEntry(kind, entry.id, input) : await createFinEntry(kind, input);
      try {
        localStorage.setItem(LAST_ACCOUNT, accountId);
        if (!split && !vatSettlement) localStorage.setItem(LAST_CATEGORY, categoryId);
        if (!split && !vatSettlement && taxTypeId !== "") localStorage.setItem(`hrpayroll.finance.catTax.${categoryId}`, taxTypeId);   // next time this category starts here
      } catch {
        // Not remembering is harmless.
      }
      if (again.current && onSavedAndContinue) {
        // Stay open for the next receipt: the date, account, category and VAT stay; what belongs to this one entry is cleared.
        again.current = false;
        setSavedNote(`${saved.entryNo}: AED ${formatMoney(saved.amount)} saved. Enter the next one.`);
        setAmount("");
        setParty("");
        setPayeeId("");
        setClientId("");
        setReference("");
        setNotes("");
        setFiles([]);
        setSplit(false);
        setLines([{ categoryId: "", amount: "", note: "" }, { categoryId: "", amount: "", note: "" }]);
        onSavedAndContinue(saved);
        amountRef.current?.focus();
        return;
      }
      onSaved(saved);
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors) {
        const mapped: Partial<Record<FieldName, string>> = {};
        const rest: string[] = [];
        for (const [key, messages] of Object.entries(error.fieldErrors)) {
          if ((FIELDS as string[]).includes(key)) mapped[key as FieldName] = messages.join(" ");
          else rest.push(...messages);
        }
        setErrors(mapped);
        setGeneral(rest.length ? rest.join(" ") : null);
      } else {
        setGeneral(error instanceof ApiError ? error.message : "Something went wrong. Please try again.");
      }
    } finally {
      setPending(false);
    }
  }

  const chosenTax = taxTypes.find((t) => String(t.id) === taxTypeId);
  const typedAmount = parseMoneyInput(amount);
  const vat = chosenTax && typedAmount !== null && typedAmount > 0 ? vatOf(typedAmount, chosenTax.treatment, chosenTax.rate, entry ? true : taxInclusive) : null;
  let vatPreview: string | null = null;
  if (vat && chosenTax) {
    if (chosenTax.treatment === "ReverseCharge") vatPreview = `No VAT is paid in cash. The company accounts for AED ${formatMoney(vat.tax)} of VAT itself, and reclaims it in the same return.`;
    else if (vat.tax > 0 && vat.cash !== typedAmount) vatPreview = `VAT AED ${formatMoney(vat.tax)} is added: the total ${income ? "received" : "paid"} is AED ${formatMoney(vat.cash)}.`;
    else if (vat.tax > 0) vatPreview = `Includes VAT of AED ${formatMoney(vat.tax)} on a net of AED ${formatMoney(vat.net)}.`;
  }

  return (
    <Dialog open title={preset?.title ?? (entry ? (income ? "Correct income" : "Correct expense") : income ? "Add income" : "Add expense")} onClose={pending ? () => {} : onClose} initialFocusRef={amountRef} variant={variant} size="wide">
      <form onSubmit={submit} noValidate className="mt-4 space-y-4">
        {entry && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{entry.entryNo} will be voided and kept, and what you save here replaces it with a new number.</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Date" type="date" value={date} max={todayInUae()} onChange={(e) => setDate(e.target.value)} error={errors.entryDate} />
          {payees.length > 0 && (
            <Select label="Saved payee (optional)" value={payeeId} error={errors.payeeId} onChange={(e) => pickPayee(e.target.value)}>
              <option value="">Type a name instead</option>
              {payees.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Select>
          )}
          {offered.length > 0 && (
            <Select label="Client (optional)" value={clientId} error={errors.clientId} onChange={(e) => pickClient(e.target.value)}>
              <option value="">Not a client, or type a name</option>
              {offered.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          )}
          <div className={payees.length > 0 || offered.length > 0 ? "sm:col-span-2" : undefined}>
            <TextField label={income ? "Received from" : "Paid to"} value={party} onChange={(e) => { setParty(e.target.value); setPayeeId(""); setClientId(""); }} error={errors.party} maxLength={120} autoComplete="off" list={`fin-${kind}-parties`} />
            <datalist id={`fin-${kind}-parties`}>
              {suggestions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>
          {owing && (
            <div role="status" aria-label="Unpaid invoices" className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 sm:col-span-2">
              <TriangleAlert aria-hidden="true" size={18} className="mt-0.5 shrink-0" />
              <div className="min-w-0 break-words">
                <p className="font-semibold">
                  {owing.name} still owes AED {formatMoney(owing.unpaid)} on {owing.unpaidInvoices.slice(0, 5).join(", ")}
                  {owing.unpaidInvoices.length > 5 ? ` and ${owing.unpaidInvoices.length - 5} more` : ""}.
                </p>
                <p>If this money pays {owing.unpaidInvoices.length === 1 ? "that invoice" : "one of them"}, record it on the invoice instead. Entered here, the sale is counted twice and the invoice stays unpaid.</p>
                <Link to="/invoices" className="inline-flex min-h-11 items-center font-semibold underline">Go to Tax Invoices</Link>
              </div>
            </div>
          )}
        </div>
        <div className="rounded-lg border border-line bg-ink-50 p-4">
          <TextField label="Amount (AED)" value={amount} onChange={(e) => setAmount(e.target.value)} error={errors.amount} inputRef={amountRef} inputMode="decimal" autoComplete="off" placeholder="0.00" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {split ? (
            <div className="flex items-end">
              <p className="rounded-lg bg-brand-50 px-3 py-2.5 text-sm text-brand-800">Split between {lines.length} categories, below.</p>
            </div>
          ) : (
            <div>
              <Select label="Category" value={categoryId} error={errors.categoryId} disabled={!!preset} onChange={(e) => pickCategory(e.target.value)}>
                <option value="">Choose a category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                {!preset && <button type="button" onClick={startSplit} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline md:min-h-9">
                  <Split aria-hidden="true" size={14} /> Split between categories
                </button>}
                {onCategoryCreated && !preset && <NewCategory kind={kind} onCreated={takeNewCategory} />}
              </div>
            </div>
          )}
          <Select label={income ? "Received into" : "Paid from"} value={accountId} error={errors.accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Choose an account</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </Select>
        </div>
        {split && (
          <fieldset className="rounded-lg border border-line p-4" aria-describedby="split-help">
            <legend className="px-1 text-sm font-medium text-ink-800">Split between categories</legend>
            <p id="split-help" className="text-sm text-ink-600">Give each part its own category. The lines must add up to the amount.</p>
            <ul className="mt-3 space-y-3">
              {lines.map((l, i) => (
                <li key={i} className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto] sm:items-end">
                  <Select label={`Line ${i + 1} category`} value={l.categoryId} onChange={(e) => setLine(i, { categoryId: e.target.value })}>
                    <option value="">Choose</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </Select>
                  <TextField label={`Line ${i + 1} amount`} value={l.amount} onChange={(e) => setLine(i, { amount: e.target.value })} inputMode="decimal" autoComplete="off" placeholder="0.00" />
                  <TextField label={`Line ${i + 1} note`} value={l.note} onChange={(e) => setLine(i, { note: e.target.value })} maxLength={200} autoComplete="off" />
                  {lines.length > 2 && (
                    <button type="button" onClick={() => setLines((cur) => cur.filter((_, n) => n !== i))} aria-label={`Remove line ${i + 1}`} className="inline-flex size-11 items-center justify-center rounded-lg text-ink-600 hover:bg-ink-200">
                      <X aria-hidden="true" size={16} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={() => setLines((cur) => [...cur, { categoryId: "", amount: "", note: "" }])} className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
                <Plus aria-hidden="true" size={14} /> Add a line
              </button>
              {onCategoryCreated && <NewCategory kind={kind} onCreated={takeNewCategory} />}
              <p aria-live="polite" className={leftCents === 0 && totalCents > 0 ? "text-sm font-medium text-brand-700" : "text-sm text-ink-700"}>
                {leftCents === 0 && totalCents > 0 ? "The lines add up." : leftCents > 0 ? `AED ${formatMoney(leftCents / 100)} still to assign` : `AED ${formatMoney(-leftCents / 100)} over`}
              </p>
            </div>
            {errors.lines && <p role="alert" className="mt-2 text-sm text-danger">{errors.lines}</p>}
            <button type="button" onClick={() => { setSplit(false); setErrors((e) => ({ ...e, lines: undefined })); }} className="mt-2 text-sm font-medium text-ink-600 hover:underline">Use one category instead</button>
          </fieldset>
        )}
        {vatSettlement && <p className="rounded-lg bg-ink-50 px-3 py-2.5 text-sm text-ink-700">This settles VAT with the tax authority. It carries no VAT of its own and is not a cost.</p>}
        {taxStatus === "loading" && <p role="status" className="text-sm text-ink-700">Loading VAT types…</p>}
        {taxStatus === "error" && (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-danger">Could not load VAT types. Retry before saving this entry.</p>
            <Button variant="secondary" type="button" onClick={() => {
              setTaxStatus("loading");
              setTaxAttempt((attempt) => attempt + 1);
            }}>Retry VAT types</Button>
          </div>
        )}
        {!taxUnavailable && (taxTypes.length > 0 || (taxTypeId !== "" && taxTypeId !== "0")) && !vatSettlement && (
          <fieldset className="rounded-lg border border-line p-4">
            <legend className="px-1 text-sm font-medium text-ink-800">VAT</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <Select label="VAT type" value={chosenTax || taxTypeId === "0" ? taxTypeId : ""} error={errors.taxTypeId} onChange={(e) => { setTaxTypeId(e.target.value); setTaxTouched(true); }}>
                <option value="" disabled>Choose VAT type</option>
                <option value="0">No VAT recorded</option>
                {taxTypes.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}{t.rate > 0 ? ` (${t.rate}%)` : ""}</option>
                ))}
              </Select>
              {chosenTax?.treatment === "Standard" && !entry && (
                <label className="flex min-h-11 items-center gap-3 self-end text-sm text-ink-900">
                  <input type="checkbox" className="size-5" checked={taxInclusive} onChange={(e) => setTaxInclusive(e.target.checked)} />
                  The amount already includes VAT
                </label>
              )}
            </div>
            {!income && !submitMode && chosenTax && ["Standard", "ReverseCharge"].includes(chosenTax.treatment) && <TextField label="Recoverable VAT (%)" value={recovery} onChange={(e) => setRecovery(e.target.value)} inputMode="decimal" error={errors.recoverableTaxPercent} hint="100 for fully recoverable, 0 for blocked VAT. The non-recoverable portion is included in the cost." />}
            {vatPreview && <p aria-live="polite" className="mt-3 text-sm text-ink-700">{vatPreview}</p>}
            {entry && <p className="mt-2 text-[13px] text-ink-600">The amount above is the total, VAT included.</p>}
          </fieldset>
        )}
        <fieldset className="rounded-lg border border-dashed border-ink-300 p-4" aria-describedby="receipt-help">
          <legend className="px-1 text-sm font-medium text-ink-800">{income ? "Attachment (optional)" : "Receipt or supplier invoice"}</legend>
          <p id="receipt-help" className="text-sm text-ink-600">{income ? "Optional, for example a remittance advice or the cheque." : "Required, unless there really is none."} A photo, a PDF or a PNG, up to 5 MB each, at most {RECEIPT_MAX_FILES} files.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {variant === "sheet" && (
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-ink-300 bg-white px-4 text-sm font-medium text-ink-800 hover:bg-ink-50 focus-within:outline-2 focus-within:outline-brand-500 md:min-h-10">
                <Camera aria-hidden="true" size={16} /> Take photo
                <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => void addFiles(e)} />
              </label>
            )}
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-ink-300 bg-white px-4 text-sm font-medium text-ink-800 hover:bg-ink-50 focus-within:outline-2 focus-within:outline-brand-500 md:min-h-10">
              <Paperclip aria-hidden="true" size={16} /> Choose file
              <input type="file" accept="application/pdf,image/jpeg,image/png" multiple className="sr-only" onChange={(e) => void addFiles(e)} />
            </label>
          </div>
          {entry && entry.attachments.length > 0 && (
            <ul className="mt-3 space-y-2" aria-label="Receipts already on this entry">
              {entry.attachments.map((a) => (
                <li key={a.id} className="flex items-center gap-2 rounded-lg bg-ink-50 px-3 py-2 text-sm">
                  <input id={`keep-${a.id}`} type="checkbox" className="size-5" checked={keep.includes(a.id)} onChange={(e) => setKeep((cur) => (e.target.checked ? [...cur, a.id] : cur.filter((n) => n !== a.id)))} />
                  <label htmlFor={`keep-${a.id}`} className="min-w-0 flex-1 truncate text-ink-900">Keep {a.fileName}</label>
                  <span className="shrink-0 text-ink-500">{formatBytes(a.sizeBytes)}</span>
                </li>
              ))}
            </ul>
          )}
          {files.length > 0 && (
            <ul className="mt-3 space-y-2">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-lg bg-ink-50 px-3 py-2 text-sm">
                  <FileText aria-hidden="true" size={16} className="shrink-0 text-ink-500" />
                  <span className="min-w-0 flex-1 truncate text-ink-900">{f.name}</span>
                  <span className="shrink-0 text-ink-500">{formatBytes(f.size)}</span>
                  <button type="button" onClick={() => setFiles((cur) => cur.filter((_, n) => n !== i))} aria-label={`Remove ${f.name}`} className="inline-flex size-9 items-center justify-center rounded-lg text-ink-600 hover:bg-ink-200">
                    <X aria-hidden="true" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!income && files.length + keep.length === 0 && (
            <div className="mt-3">
              <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-ink-800">
                <input type="checkbox" className="size-5" checked={noReceipt} onChange={(e) => toggleNoReceipt(e.target.checked)} />
                I have no receipt for this
              </label>
              {noReceipt && (
                <div className="mt-2">
                  <TextField label="Why is there no receipt?" value={noReceiptReason} maxLength={200} onChange={(e) => setNoReceiptReason(e.target.value)} error={errors.noReceiptReason}
                    hint={submitMode ? "A Manager sees this when approving." : "Kept on the entry and marked \"No receipt\". The VAT starts as not recoverable, as there is no tax invoice."} />
                </div>
              )}
            </div>
          )}
          {errors.files && <p role="alert" className="mt-2 text-sm text-danger">{errors.files}</p>}
        </fieldset>

        <TextField label={income ? "Reference (optional)" : "Invoice, cheque or receipt no. (optional)"} value={reference} onChange={(e) => setReference(e.target.value)} error={errors.reference} maxLength={60} autoComplete="off" />
        <Textarea label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} error={errors.notes} rows={2} maxLength={2000} />

        {general && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{general}</p>}
        {savedNote && <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">{savedNote}</p>}
        {/* Stays at the foot of the dialog while the form scrolls, so Save is never out of sight. */}
        <div className={cx("sticky z-10 flex flex-wrap justify-end gap-2 border-t border-line bg-white py-3", variant === "sheet" ? "-bottom-5 -mx-5 px-5" : "-bottom-6 -mx-6 px-6")}>
          <Button variant="secondary" onClick={onClose} disabled={pending}>{savedNote ? "Done" : "Cancel"}</Button>
          {onSavedAndContinue && !entry && !submitMode && (
            <Button variant="secondary" type="submit" disabled={pending || taxUnavailable} onClick={() => { again.current = true; }}>Save and add another</Button>
          )}
          <Button type="submit" disabled={pending || taxUnavailable} onClick={() => { again.current = false; }}>
            {pending ? <Loader2 aria-hidden="true" size={16} className="animate-spin" /> : <Save aria-hidden="true" size={16} />}
            {entry ? "Save correction" : income ? "Save income" : submitMode ? "Submit for approval" : "Save expense"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
