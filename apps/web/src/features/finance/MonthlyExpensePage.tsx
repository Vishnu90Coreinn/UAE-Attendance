import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, CircleCheck, CircleDashed, ListPlus, Minus, Plus, Save, Trash2, Wallet } from "lucide-react";
import { getMonthlyExpense, monthlyExpensePdf, saveMonthlyExpense, type MonthlyExpense } from "../../api/monthlyExpense";
import { ApiError } from "../../api/client";
import { UnsavedChangesGuard } from "../../components/UnsavedChangesGuard";
import { useAuth } from "../../contexts/AuthContext";
import { can } from "../../permissions";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { Button, Card, Draw, ExportMenu, IconButton, LoadingState, Mark, PageHeader, controlClass, cx, inputClass, notify, type ExportFormat } from "../../ui";
import { saveBlob } from "../payroll/downloadPdf";
import { ActionFailure, LoadError } from "../workers/WorkersFeedback";
import { formatMoney, formatPercent, sumMoney, todayInUae } from "./financeFormat";
import {
  amountOf, changeNote, lineTotal, monthLabel, monthlyExpenseCsv, newItem, newLine, shiftMonth, tidyAmount, toDraft, toLines,
  type DraftItem, type DraftLine,
} from "./monthlyExpenseSheet";

type Load = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; sheet: MonthlyExpense };

function failure(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}

/** One colour per line, shared by the composition bar, its legend and the line's row. Names and figures always sit beside them. */
const ON_DARK = ["bg-brand-300", "bg-amber-300", "bg-sky-300", "bg-rose-300", "bg-pistachio", "bg-violet-300", "bg-ink-300"];
const ON_LIGHT = ["bg-brand-500", "bg-amber-500", "bg-sky-500", "bg-rose-500", "bg-lime-600", "bg-violet-500", "bg-ink-400"];

interface Figure { name: string; amount: number }

const shareOf = (amount: number, total: number) => (total > 0 ? (amount / total) * 100 : 0);

/** What the partners are asked for, how it moved, and what it is made of. */
function Summary({ label, figures, total, previous, previousLabel, saved, dirty, updatedBy, copiedFrom }: {
  label: string;
  figures: Figure[];
  total: number;
  previous: number | null;
  previousLabel: string;
  saved: boolean;
  dirty: boolean;
  updatedBy: string | null;
  copiedFrom: string | null;
}) {
  const parts = figures.map((f, i) => ({ ...f, colour: ON_DARK[i % ON_DARK.length], key: i })).filter((f) => f.amount > 0);
  const change = previous === null ? 0 : sumMoney([total, -previous]);
  const Trend = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : Minus;
  const settled = saved && !dirty;
  const State = settled ? CircleCheck : CircleDashed;
  return (
    <section aria-labelledby="month-total" className="overflow-hidden rounded-card bg-sidebar text-white shadow-card">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:p-7">
        <div className="flex min-w-0 flex-col">
          <p id="month-total" className="text-sm font-medium text-white/75">Total expense for {label}</p>
          <p className="mt-2 break-words font-display text-4xl font-bold tracking-tight tabular-nums md:text-5xl" role="status">
            <Mark value={total} tone="dark">
              <span className="mr-2 text-lg font-medium text-white/70">AED</span>
              {formatMoney(total)}
            </Mark>
          </p>
          <p className="mt-3 flex items-center gap-2 text-sm text-white/85">
            {previous !== null && <Trend aria-hidden="true" size={16} className="shrink-0" />}
            {changeNote(total, previous, previousLabel)}
          </p>
          <p className="mt-6 flex items-center gap-2 border-t border-white/15 pt-4 text-sm text-white/75 lg:mt-auto">
            <State aria-hidden="true" size={16} className={cx("shrink-0", settled ? "text-brand-300" : "text-amber-300")} />
            {dirty ? "Changes not saved yet" : saved ? `Saved by ${updatedBy}` : copiedFrom ? `Not saved yet. Started from ${monthLabel(copiedFrom)}` : "Not saved yet. Standard headings"}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-white/75">Where it goes</p>
          {parts.length > 0 ? (
            <>
              <Draw role="img" aria-label={`Share of the month: ${parts.map((p) => `${p.name || "Unnamed"} ${formatPercent(shareOf(p.amount, total))}`).join(", ")}`}
                className="mt-3 flex h-3.5 gap-0.5 overflow-hidden rounded-full">
                {parts.map((p) => <span key={p.key} style={{ width: `${Math.max(shareOf(p.amount, total), 1)}%` }} className={cx("block h-full", p.colour)} />)}
              </Draw>
              <ul className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-2 text-sm">
                {parts.map((p) => (
                  <li key={p.key} className="flex items-center gap-2.5">
                    <span aria-hidden="true" className={cx("size-2.5 shrink-0 rounded-sm", p.colour)} />
                    <span className="min-w-0 flex-1 break-words">{p.name || "Unnamed"}</span>
                    <span className="tabular-nums text-white/70">{formatMoney(p.amount)}</span>
                    <span className="w-16 text-right font-semibold tabular-nums">{formatPercent(shareOf(p.amount, total))}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mt-3 text-sm text-white/70">Enter amounts below and the split appears here.</p>
          )}
        </div>
      </div>
    </section>
  );
}

const moneyClass = (value: string) => cx(amountOf(value) === null ? controlClass(true).replace("mt-1 block ", "block ") : inputClass, "text-right tabular-nums");

/** The desktop columns, shared by the headings and every row so they stay lined up. */
const COLUMNS = "md:grid-cols-[0.625rem_minmax(0,1.5fr)_minmax(0,1.1fr)_9rem_8rem]";

function ItemRows({ line, onChange }: { line: DraftLine; onChange: (items: DraftItem[]) => void }) {
  const change = (key: number, patch: Partial<DraftItem>) => onChange(line.items.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  const of = line.name.trim() || "this line";
  return (
    <ul className="mt-1 grid gap-2 rounded-lg bg-ink-50 p-3 md:ml-[1.375rem]" aria-label={`Breakdown of ${of}`}>
      {line.items.map((item, i) => (
        <li key={item.key} className="grid grid-cols-[minmax(0,1fr)_7.5rem_auto] items-center gap-2 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_11rem_auto]">
          <input className={cx(inputClass, "col-span-3 md:col-span-1")} aria-label={`Name, entry ${i + 1} of ${of}`} placeholder="Name" maxLength={100} value={item.name} onChange={(e) => change(item.key, { name: e.target.value })} />
          <input className={inputClass} aria-label={`Number, entry ${i + 1} of ${of}`} placeholder="Number or detail" maxLength={50} value={item.reference} onChange={(e) => change(item.key, { reference: e.target.value })} />
          <input className={moneyClass(item.amount)} aria-label={`Amount, entry ${i + 1} of ${of}`} aria-invalid={amountOf(item.amount) === null || undefined} inputMode="decimal" placeholder="0.00" value={item.amount}
            onChange={(e) => change(item.key, { amount: e.target.value })} onBlur={() => change(item.key, { amount: tidyAmount(item.amount) })} />
          <IconButton icon={Trash2} tone="danger" label={`Remove entry ${i + 1} of ${of}`} onClick={() => onChange(line.items.filter((x) => x.key !== item.key))} />
        </li>
      ))}
    </ul>
  );
}

function EditLine({ line, number, salary, onChange, onRemove }: {
  line: DraftLine;
  number: number;
  salary: MonthlyExpense["salary"];
  onChange: (line: DraftLine) => void;
  onRemove: () => void;
}) {
  const amount = lineTotal(line);
  const split = line.items.length > 0;
  const of = line.name.trim() || `line ${number}`;
  const offerSalary = !split && line.name.trim().toLowerCase() === "salary" && salary !== null && salary.amount > 0 && salary.amount !== amount;
  return (
    <li className="grid gap-2 px-4 py-3 transition-colors focus-within:bg-brand-50/40 md:px-5">
      <div className={cx("grid grid-cols-[0.625rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2", COLUMNS)}>
        <span aria-hidden="true" className={cx("size-2.5 rounded-sm", amount > 0 ? ON_LIGHT[(number - 1) % ON_LIGHT.length] : "bg-ink-200")} />
        <input className={cx(inputClass, "col-span-2 font-semibold md:col-span-1")} aria-label={`Name of line ${number}`} placeholder="What is it for" maxLength={100} value={line.name} onChange={(e) => onChange({ ...line, name: e.target.value })} />
        <input className={cx(inputClass, "col-start-2 col-end-4 md:col-auto")} aria-label={`Note for ${of}`} placeholder="Note (optional)" maxLength={200} value={line.note} onChange={(e) => onChange({ ...line, note: e.target.value })} />
        <div className="col-start-2 min-w-0 md:col-auto">
          {split ? (
            <p className="flex min-h-11 items-center justify-between gap-2 rounded-lg bg-ink-100 px-3 text-sm md:min-h-10" aria-label={`Amount for ${of}`}>
              <span className="text-xs text-ink-600">Sum</span>
              <span className="font-semibold tabular-nums text-ink-900">{formatMoney(amount)}</span>
            </p>
          ) : (
            <input className={moneyClass(line.amount)} aria-label={`Amount for ${of}`} aria-invalid={amountOf(line.amount) === null || undefined} inputMode="decimal" placeholder="0.00" value={line.amount}
              onChange={(e) => onChange({ ...line, amount: e.target.value })} onBlur={() => onChange({ ...line, amount: tidyAmount(line.amount) })} />
          )}
        </div>
        <div className="flex items-center justify-end gap-1">
          <Button variant="ghost" size="sm" icon={ListPlus} aria-label={`${split ? "Add entry to" : "Break down"} ${of}`}
            title={split ? "Add another entry" : "Split into entries, such as one per SIM card"}
            onClick={() => onChange({ ...line, items: [...line.items, split ? newItem() : { ...newItem(), amount: line.amount }] })}>
            {split ? "Add" : "Split"}
          </Button>
          <IconButton icon={Trash2} tone="danger" label={`Remove ${of}`} onClick={onRemove} />
        </div>
      </div>
      {offerSalary && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink-600 md:justify-end md:pr-[8.75rem]">
          <span>Payroll {salary.finalised ? "for the month" : "so far (not finalised)"}: <strong className="tabular-nums text-ink-900">AED {formatMoney(salary.amount)}</strong></span>
          <Button size="sm" variant="secondary" icon={Wallet} onClick={() => onChange({ ...line, amount: tidyAmount(String(salary.amount)) })}>Use payroll figure</Button>
        </div>
      )}
      {split && <ItemRows line={line} onChange={(items) => onChange({ ...line, items })} />}
    </li>
  );
}

function ReadLines({ sheet }: { sheet: MonthlyExpense }) {
  return (
    <ul className="divide-y divide-line">
      {sheet.lines.map((line, i) => (
        <li key={i} className="grid gap-2 px-4 py-4 md:px-5">
          <div className="flex items-start gap-3">
            <span aria-hidden="true" className={cx("mt-1.5 size-2.5 shrink-0 rounded-sm", line.amount > 0 ? ON_LIGHT[i % ON_LIGHT.length] : "bg-ink-200")} />
            <div className="min-w-0 flex-1">
              <p className="break-words font-semibold text-ink-900">{line.name}</p>
              {line.note && <p className="break-words text-sm text-ink-600">{line.note}</p>}
            </div>
            <p className={cx("whitespace-nowrap font-semibold tabular-nums", line.amount > 0 ? "text-ink-900" : "text-ink-400")}>{formatMoney(line.amount)}</p>
          </div>
          {line.items.length > 0 && (
            <ul className="ml-[1.375rem] grid gap-1.5 rounded-lg bg-ink-50 p-3 text-sm" aria-label={`Breakdown of ${line.name}`}>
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
  const desktop = useIsDesktop();
  const canEdit = can(user, "finance.monthlyExpense.edit");
  const [month, setMonth] = useState(() => todayInUae().slice(0, 7));
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [draft, setDraft] = useState<DraftLine[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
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
    setSaving(true);
    setError(null);
    try {
      const sheet = await saveMonthlyExpense(month, checked.lines);
      if (latest.current === month) show(sheet);
      notify.success(`${sheet.label} saved.`);
    } catch (e) {
      setError(failure(e));
    } finally {
      setSaving(false);
    }
  }

  async function exportSheet(sheet: MonthlyExpense, format: ExportFormat) {
    setError(null);
    if (format === "csv") {
      saveBlob(new Blob([monthlyExpenseCsv(sheet)], { type: "text/csv;charset=utf-8" }), `Monthly_Expense_${sheet.month}.csv`);
      return true;
    }
    try {
      saveBlob(await monthlyExpensePdf(sheet.month), `Monthly_Expense_${sheet.month}.pdf`);
      return true;
    } catch (e) {
      setError(failure(e));
      return false;
    }
  }

  const changeMonth = (value: string) => {
    if (!value || value === month) return;
    if (dirty && !window.confirm("Your changes to this month are not saved. Leave them?")) return;
    setMonth(value);
  };

  const discard = () => {
    if (load.status === "ready") show(load.sheet);
    setError(null);
  };

  const sheet = load.status === "ready" ? load.sheet : null;
  const figures: Figure[] = canEdit ? draft.map((l) => ({ name: l.name, amount: lineTotal(l) })) : (sheet?.lines ?? []);
  const total = sumMoney(figures.map((f) => f.amount));
  const shown = sheet && (sheet.saved || canEdit);

  return (
    <>
      <UnsavedChangesGuard dirty={dirty} pending={saving} subject="monthly expense changes" cancelLabel="Keep editing" />
      <PageHeader
        title="Monthly Expense"
        description="What the company expects to pay for the month, to share with the partners. It records no payment."
        actions={
          <>
            <div className="flex items-center gap-1">
              <IconButton icon={ChevronLeft} label="Previous month" onClick={() => changeMonth(shiftMonth(month, -1))} />
              <input className={cx(inputClass, "w-44")} type="month" aria-label="Month" value={month} onChange={(e) => changeMonth(e.target.value)} />
              <IconButton icon={ChevronRight} label="Next month" onClick={() => changeMonth(shiftMonth(month, 1))} />
            </div>
            {shown && (
              <ExportMenu what="Monthly expense" formats={["pdf", "csv"]} quiet
                unavailableReason={dirty || !sheet.saved ? "Save the month first, so the file matches the screen." : undefined}
                onExport={(format) => exportSheet(sheet, format)} />
            )}
            {canEdit && <Button icon={Save} disabled={!sheet || saving || (sheet.saved && !dirty)} onClick={save}>{saving ? "Saving..." : "Save"}</Button>}
          </>
        }
      />

      {load.status === "loading" && <LoadingState label="Loading the month..." />}
      {load.status === "error" && <LoadError message={load.message} onRetry={() => setAttempt((n) => n + 1)} />}
      {error && <ActionFailure message={error} />}

      {sheet && !shown && (
        <Card className="px-4 py-12 text-center">
          <CircleDashed aria-hidden="true" size={28} className="mx-auto text-ink-400" />
          <p className="mt-3 font-semibold text-ink-900">Nothing to show for {sheet.label} yet</p>
          <p className="mt-1 text-sm text-ink-600">The sheet appears here once it has been prepared. Use the arrows to look at another month.</p>
          {sheet.previousMonth && (
            <Button variant="secondary" size="sm" className="mt-4" onClick={() => changeMonth(sheet.previousMonth!)}>View {monthLabel(sheet.previousMonth)}</Button>
          )}
        </Card>
      )}

      {sheet && shown && (
        <div className="grid gap-4">
          <Summary label={sheet.label} figures={figures} total={total} previous={sheet.previousTotal}
            previousLabel={sheet.previousMonth ? monthLabel(sheet.previousMonth) : ""}
            saved={sheet.saved} dirty={dirty} updatedBy={sheet.updatedBy} copiedFrom={sheet.copiedFrom} />

          <Card className="overflow-hidden">
            {canEdit && (
              <div aria-hidden="true" className={cx("hidden gap-x-3 border-b border-line bg-ink-50 px-5 py-2.5 text-xs font-semibold text-ink-600 md:grid", COLUMNS)}>
                <span />
                <span>Item</span>
                <span>Note</span>
                <span className="text-right">Amount (AED)</span>
                <span />
              </div>
            )}
            {canEdit ? (
              <ul className="divide-y divide-line">
                {draft.map((line, i) => (
                  <EditLine key={line.key} line={line} number={i + 1} salary={sheet.salary}
                    onChange={(next) => edit(draft.map((l) => (l.key === line.key ? next : l)))}
                    onRemove={() => edit(draft.filter((l) => l.key !== line.key))} />
                ))}
              </ul>
            ) : (
              <ReadLines sheet={sheet} />
            )}
            {canEdit && (
              <div className="border-t border-line px-4 py-3 md:px-5">
                <Button variant="ghost" size="sm" icon={Plus} onClick={() => edit([...draft, newLine()])}>Add line</Button>
              </div>
            )}
            <div className="flex items-baseline justify-between gap-4 border-t-2 border-brand-600 bg-brand-50 px-4 py-4 md:px-5">
              <p className="font-display text-base font-bold text-ink-900">Total expense</p>
              <p className="font-display text-2xl font-bold tabular-nums text-ink-900">AED {formatMoney(total)}</p>
            </div>
          </Card>

          {dirty && (
            <div role="region" aria-label="Unsaved changes"
              className={cx("sticky z-20 flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-white/95 px-4 py-3 shadow-pop backdrop-blur",
                desktop ? "bottom-4" : "bottom-[calc(4.5rem+env(safe-area-inset-bottom))]")}>
              <p className="text-sm text-ink-700">Not saved. New total <strong className="tabular-nums text-ink-900">AED {formatMoney(total)}</strong></p>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" disabled={saving} onClick={discard}>Discard</Button>
                <Button size="sm" icon={Save} disabled={saving} onClick={save}>Save changes</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
