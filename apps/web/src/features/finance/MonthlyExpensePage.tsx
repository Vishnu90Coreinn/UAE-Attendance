import { useCallback, useEffect, useRef, useState } from "react";
import { CircleCheck, CircleDashed, Download, FileSpreadsheet, ListPlus, Plus, Save, Trash2, TrendingUp, Wallet } from "lucide-react";
import { getMonthlyExpense, monthlyExpensePdf, saveMonthlyExpense, type MonthlyExpense } from "../../api/monthlyExpense";
import { ApiError } from "../../api/client";
import { UnsavedChangesGuard } from "../../components/UnsavedChangesGuard";
import { useAuth } from "../../contexts/AuthContext";
import { can } from "../../permissions";
import { Button, Card, CardHeader, Draw, IconButton, Input, LoadingState, PageHeader, StatCard, cx, inputClass, notify } from "../../ui";
import { saveBlob } from "../payroll/downloadPdf";
import { ActionFailure, LoadError } from "../workers/WorkersFeedback";
import { formatMoney, sharePercent, sumMoney, todayInUae } from "./financeFormat";
import {
  amountOf, changeNote, lineTotal, monthLabel, monthlyExpenseCsv, newItem, newLine, toDraft, toLines,
  type DraftItem, type DraftLine,
} from "./monthlyExpenseSheet";

type Load = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; sheet: MonthlyExpense };

function failure(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}

const amountClass = cx(inputClass, "text-right tabular-nums");

/** How much of the month one line takes, with the figure beside the bar so the length is never the only cue. */
function Share({ amount, total }: { amount: number; total: number }) {
  const percent = sharePercent(amount, total);
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-100" aria-hidden="true">
        <Draw className="h-full rounded-full bg-brand-500" style={{ width: `${percent}%` }} />
      </div>
      <span className="w-10 text-right text-xs tabular-nums text-ink-500">{percent}%</span>
    </div>
  );
}

function ItemRows({ line, onChange }: { line: DraftLine; onChange: (items: DraftItem[]) => void }) {
  const change = (key: number, patch: Partial<DraftItem>) => onChange(line.items.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  const of = line.name.trim() || "this line";
  return (
    <ul className="grid gap-2 border-l-2 border-brand-200 pl-3 md:pl-4" aria-label={`Breakdown of ${of}`}>
      {line.items.map((item, i) => (
        <li key={item.key} className="grid grid-cols-[minmax(0,1fr)_7.5rem_auto] items-center gap-2 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_10rem_auto]">
          <input className={cx(inputClass, "col-span-3 md:col-span-1")} aria-label={`Name, entry ${i + 1} of ${of}`} placeholder="Name" maxLength={100} value={item.name} onChange={(e) => change(item.key, { name: e.target.value })} />
          <input className={inputClass} aria-label={`Number, entry ${i + 1} of ${of}`} placeholder="Number or detail" maxLength={50} value={item.reference} onChange={(e) => change(item.key, { reference: e.target.value })} />
          <input className={amountClass} aria-label={`Amount, entry ${i + 1} of ${of}`} aria-invalid={amountOf(item.amount) === null || undefined} inputMode="decimal" placeholder="0.00" value={item.amount} onChange={(e) => change(item.key, { amount: e.target.value })} />
          <IconButton icon={Trash2} tone="danger" label={`Remove entry ${i + 1} of ${of}`} onClick={() => onChange(line.items.filter((x) => x.key !== item.key))} />
        </li>
      ))}
    </ul>
  );
}

function EditLine({ line, number, total, salary, onChange, onRemove }: {
  line: DraftLine;
  number: number;
  total: number;
  salary: MonthlyExpense["salary"];
  onChange: (line: DraftLine) => void;
  onRemove: () => void;
}) {
  const amount = lineTotal(line);
  const split = line.items.length > 0;
  const of = line.name.trim() || `line ${number}`;
  const offerSalary = !split && line.name.trim().toLowerCase() === "salary" && salary !== null && salary.amount > 0 && salary.amount !== amount;
  return (
    <li className="grid gap-3 px-4 py-4 md:px-5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_10rem_auto]">
        <input className={cx(inputClass, "font-semibold")} aria-label={`Name of line ${number}`} placeholder="What is it for" maxLength={100} value={line.name} onChange={(e) => onChange({ ...line, name: e.target.value })} />
        <IconButton icon={Trash2} tone="danger" className="md:order-last" label={`Remove ${of}`} onClick={onRemove} />
        <input className={cx(inputClass, "col-span-2 md:col-span-1")} aria-label={`Note for ${of}`} placeholder="Note (optional)" maxLength={200} value={line.note} onChange={(e) => onChange({ ...line, note: e.target.value })} />
        <div className="col-span-2 md:col-span-1">
          {split ? (
            <p className="flex min-h-11 items-center justify-end rounded-lg bg-ink-50 px-3 text-sm font-semibold tabular-nums text-ink-900 md:min-h-10" aria-label={`Amount for ${of}`}>
              {formatMoney(amount)}
            </p>
          ) : (
            <input className={amountClass} aria-label={`Amount for ${of}`} aria-invalid={amountOf(line.amount) === null || undefined} inputMode="decimal" placeholder="0.00" value={line.amount} onChange={(e) => onChange({ ...line, amount: e.target.value })} />
          )}
        </div>
      </div>
      <Share amount={amount} total={total} />
      {split && <ItemRows line={line} onChange={(items) => onChange({ ...line, items })} />}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" icon={ListPlus} aria-label={`${split ? "Add entry to" : "Break down"} ${of}`}
          onClick={() => onChange({ ...line, items: [...line.items, split ? newItem() : { ...newItem(), amount: line.amount }] })}>
          {split ? "Add entry" : "Break down"}
        </Button>
        {offerSalary && (
          <Button size="sm" variant="secondary" icon={Wallet} onClick={() => onChange({ ...line, amount: salary.amount.toFixed(2) })}>
            Use payroll: AED {formatMoney(salary.amount)}{salary.finalised ? "" : " (draft)"}
          </Button>
        )}
      </div>
    </li>
  );
}

function ReadLines({ sheet }: { sheet: MonthlyExpense }) {
  return (
    <ul className="divide-y divide-line">
      {sheet.lines.map((line, i) => (
        <li key={i} className="grid gap-2 px-4 py-4 md:px-5">
          <div className="flex items-baseline justify-between gap-4">
            <div className="min-w-0">
              <p className="break-words font-semibold text-ink-900">{line.name}</p>
              {line.note && <p className="break-words text-sm text-ink-600">{line.note}</p>}
            </div>
            <p className="whitespace-nowrap font-semibold tabular-nums text-ink-900">{formatMoney(line.amount)}</p>
          </div>
          <Share amount={line.amount} total={sheet.total} />
          {line.items.length > 0 && (
            <ul className="grid gap-1 border-l-2 border-brand-200 pl-3 text-sm" aria-label={`Breakdown of ${line.name}`}>
              {line.items.map((item, n) => (
                <li key={n} className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 break-words text-ink-800">{item.name}{item.reference && <span className="ml-2 tabular-nums text-ink-500">{item.reference}</span>}</span>
                  <span className="whitespace-nowrap tabular-nums text-ink-800">{formatMoney(item.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The month's expected expenses, prepared by the accountant and sent to the partners. It records no payment. */
export function MonthlyExpensePage() {
  const { user } = useAuth();
  const canEdit = can(user, "finance.monthlyExpense.edit");
  const [month, setMonth] = useState(() => todayInUae().slice(0, 7));
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [draft, setDraft] = useState<DraftLine[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<"save" | "pdf" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(month);
  latest.current = month;

  const show = useCallback((sheet: MonthlyExpense) => {
    setLoad({ status: "ready", sheet });
    setDraft(toDraft(sheet));
    setDirty(false);
  }, []);

  useEffect(() => {
    let current = true;
    setLoad({ status: "loading" });
    setError(null);
    setDirty(false);
    getMonthlyExpense(month).then(
      (sheet) => current && show(sheet),
      (e) => current && setLoad({ status: "error", message: failure(e) }),
    );
    return () => { current = false; };
  }, [month, attempt, show]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const edit = (next: DraftLine[]) => { setDraft(next); setDirty(true); setError(null); };

  async function save() {
    const checked = toLines(draft);
    if ("error" in checked) { setError(checked.error); return; }
    setBusy("save");
    setError(null);
    try {
      const sheet = await saveMonthlyExpense(month, checked.lines);
      if (latest.current === month) show(sheet);
      notify.success(`${sheet.label} saved.`);
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(null);
    }
  }

  async function downloadPdf() {
    setBusy("pdf");
    setError(null);
    try {
      saveBlob(await monthlyExpensePdf(month), `Monthly_Expense_${month}.pdf`);
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(null);
    }
  }

  const changeMonth = (value: string) => {
    if (!value || value === month) return;
    if (dirty && !window.confirm("Your changes to this month are not saved. Leave them?")) return;
    setMonth(value);
  };

  const sheet = load.status === "ready" ? load.sheet : null;
  const total = sheet ? (canEdit ? sumMoney(draft.map(lineTotal)) : sheet.total) : 0;
  const amounts = canEdit ? draft.map((l) => ({ name: l.name, amount: lineTotal(l) })) : (sheet?.lines ?? []);
  const largest = amounts.reduce<{ name: string; amount: number } | null>((best, l) => (l.amount > (best?.amount ?? 0) ? l : best), null);
  // The files are made from what is saved, so they wait until the screen and the saved sheet agree.
  const downloadable = !!sheet?.saved && !dirty;
  const shown = sheet && (sheet.saved || canEdit);

  return (
    <>
      <UnsavedChangesGuard dirty={dirty} pending={busy === "save"} subject="monthly expense changes" cancelLabel="Keep editing" />
      <PageHeader
        title="Monthly Expense"
        description="What the company expects to pay for the month, to share with the partners. It records no payment."
        actions={
          <>
            <Input label="Month" hideLabel type="month" value={month} onChange={(e) => changeMonth(e.target.value)} />
            <Button variant="secondary" icon={Download} disabled={!downloadable || busy !== null} onClick={downloadPdf}>PDF</Button>
            <Button variant="secondary" icon={FileSpreadsheet} disabled={!downloadable}
              onClick={() => sheet && saveBlob(new Blob([monthlyExpenseCsv(sheet)], { type: "text/csv;charset=utf-8" }), `Monthly_Expense_${month}.csv`)}>
              CSV
            </Button>
            {canEdit && <Button icon={Save} disabled={!sheet || busy !== null || (sheet.saved && !dirty)} onClick={save}>{busy === "save" ? "Saving..." : "Save"}</Button>}
          </>
        }
      />

      {load.status === "loading" && <LoadingState label="Loading the month..." />}
      {load.status === "error" && <LoadError message={load.message} onRetry={() => setAttempt((n) => n + 1)} />}
      {error && <ActionFailure message={error} />}

      {sheet && !shown && (
        <Card className="px-4 py-10 text-center text-sm text-ink-600">The sheet for {sheet.label} has not been prepared yet.</Card>
      )}

      {sheet && shown && (
        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard icon={Wallet} label="Total expense" value={`AED ${formatMoney(total)}`} note={changeNote(total, sheet.previousTotal, sheet.previousMonth ? monthLabel(sheet.previousMonth) : "")} />
            <StatCard icon={TrendingUp} label="Largest item" value={largest ? largest.name || "Unnamed" : "None"}
              note={largest ? `AED ${formatMoney(largest.amount)}, ${sharePercent(largest.amount, total)}% of the month` : "No amounts yet"} />
            <StatCard icon={sheet.saved && !dirty ? CircleCheck : CircleDashed} tone={sheet.saved && !dirty ? "success" : "warning"} label="Status"
              value={dirty ? "Unsaved changes" : sheet.saved ? "Saved" : "Not saved yet"}
              note={sheet.saved ? `By ${sheet.updatedBy}` : sheet.copiedFrom ? `Started from ${monthLabel(sheet.copiedFrom)}` : "Standard headings"} />
          </div>

          <Card className="overflow-hidden">
            <CardHeader title={sheet.label} description="Amounts in AED" />
            {canEdit ? (
              <ul className="divide-y divide-line">
                {draft.map((line, i) => (
                  <EditLine key={line.key} line={line} number={i + 1} total={total} salary={sheet.salary}
                    onChange={(next) => edit(draft.map((l) => (l.key === line.key ? next : l)))}
                    onRemove={() => edit(draft.filter((l) => l.key !== line.key))} />
                ))}
              </ul>
            ) : (
              <ReadLines sheet={sheet} />
            )}
            {canEdit && (
              <div className="border-t border-line px-4 py-3 md:px-5">
                <Button variant="secondary" size="sm" icon={Plus} onClick={() => edit([...draft, newLine()])}>Add line</Button>
              </div>
            )}
            <div className="flex items-baseline justify-between gap-4 border-t-2 border-brand-600 bg-brand-50 px-4 py-4 md:px-5">
              <p className="font-display text-base font-bold text-ink-900">Total expense</p>
              <p className="font-display text-2xl font-bold tabular-nums text-ink-900" role="status">AED {formatMoney(total)}</p>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
