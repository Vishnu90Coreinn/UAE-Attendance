import { useSearchParams } from "react-router-dom";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeftRight, BookOpen, CheckCircle2, ChevronDown, FileText, Plus, Settings2, TriangleAlert, Undo2, XCircle, type LucideIcon } from "lucide-react";
import {
  downloadJournals, downloadLedger, downloadTrialBalance, getLedgerChart, getLedgerCheck, getLedgerStatement, getLedgerTrialBalance, listJournals, reverseManualJournal, syncLedger,
  type Journal, type LedgerAccount, type LedgerCheckResult, type LedgerFile, type LedgerStatement, type LedgerTrialBalance,
} from "../../api/finance";
import { ApiError } from "../../api/client";
import { TextField } from "../../components/TextField";
import { useAuth } from "../../contexts/AuthContext";
import { can } from "../../permissions";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { saveBlob } from "../payroll/downloadPdf";
import { ChartTab } from "./ChartTab";
import { ManualJournalDialog } from "./ManualJournalDialog";
import { MappingTab } from "./MappingTab";
import { StatementsTab, defaultPnlView, type PnlView } from "./StatementsTab";
import { PayablesTab } from "./PayablesTab";
import { ReceivablesTab } from "./ReceivablesTab";
import { RecurringTab } from "./RecurringTab";
import { YearEndTab } from "./YearEndTab";
import { VoidDialog } from "./VoidDialog";
import { Arrive, Button, Card, CardHeader, EmptyState, ExportMenu, fileFormat, type ExportFormat, LoadingState, PageHeader, Select, cx, notify } from "../../ui";
import { ActionFailure, LoadError } from "../workers/WorkersFeedback";
import { formatDay, formatMoney, quietZero, todayInUae } from "./financeFormat";

type Tab = "trial" | "ledger" | "journals" | "pl" | "sheet" | "chart" | "mapping" | "year" | "receivables" | "payables" | "recurring";
type Load = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; trial: LedgerTrialBalance; check: LedgerCheckResult; chart: LedgerAccount[] };

/** The eleven views in four groups: the groups are one row of tabs, and the open group's views sit under it. */
const GROUPS: { key: string; label: string; icon: LucideIcon; tabs: readonly (readonly [Tab, string])[] }[] = [
  { key: "statements", label: "Statements", icon: FileText, tabs: [["trial", "Trial balance"], ["pl", "Profit & loss"], ["sheet", "Balance sheet"]] },
  { key: "owed", label: "Money owed", icon: ArrowLeftRight, tabs: [["receivables", "Receivables"], ["payables", "Payables"]] },
  { key: "records", label: "Records", icon: BookOpen, tabs: [["ledger", "Ledger"], ["journals", "Journals"], ["recurring", "Monthly journals"]] },
  { key: "setup", label: "Setup", icon: Settings2, tabs: [["chart", "Chart of accounts"], ["mapping", "Account mapping"], ["year", "Year end"]] },
];

const bookTab = "flex min-h-11 w-full items-center justify-center rounded-lg text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";

/**
 * One panel of tabs instead of a side menu, so the reports get the whole width of the page. The four groups are a
 * solid switch across the top; the open group's views are outlined tabs under it, so the two levels read apart.
 */
function BooksNav({ tab, onTab }: { tab: Tab; onTab: (tab: Tab) => void }) {
  const group = GROUPS.find((g) => g.tabs.some(([key]) => key === tab)) ?? GROUPS[0];
  return (
    <nav aria-label="Books views" className="rounded-card border border-line bg-white p-2 shadow-card">
      <ul className="grid grid-cols-4 gap-1 rounded-xl bg-ink-100 p-1">
        {GROUPS.map((g) => (
          <li key={g.key}>
            <button type="button" aria-current={g === group ? "true" : undefined} onClick={() => { if (g !== group) onTab(g.tabs[0][0]); }}
              className={cx(bookTab, "gap-2", g === group ? "bg-sidebar text-white shadow-card" : "text-ink-700 hover:bg-white hover:text-ink-900")}>
              <g.icon aria-hidden="true" size={17} className="hidden sm:block" />
              {g.label}
            </button>
          </li>
        ))}
      </ul>
      <ul aria-label={`${group.label} views`} className="mt-2 flex flex-wrap gap-2 max-sm:grid max-sm:auto-cols-fr max-sm:grid-flow-col max-sm:gap-1">
        {group.tabs.map(([key, label]) => (
          <li key={key}>
            <button type="button" aria-current={tab === key ? "page" : undefined} onClick={() => onTab(key)}
              className={cx(bookTab, "h-full border px-4 text-center leading-tight max-sm:px-1 max-sm:text-[13px] md:min-h-10", tab === key ? "border-brand-600 bg-brand-50 text-brand-800" : "border-ink-300 bg-white text-ink-700 hover:border-brand-400 hover:text-ink-900")}>
              {label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** On a phone a debit or credit sits on its account's row, marked Dr or Cr, and the empty side is left out. */
const phoneDebit = "max-sm:px-2 max-sm:before:mr-1 max-sm:before:text-xs before:text-ink-500 max-sm:before:content-['Dr']";
const phoneCredit = "max-sm:px-2 max-sm:before:mr-1 max-sm:before:text-xs before:text-ink-500 max-sm:before:content-['Cr']";

const TYPE_ORDER = ["Asset", "Liability", "Equity", "Revenue", "Expense"] as const;
const GROUP_LABEL = { Asset: "Assets", Liability: "Liabilities", Equity: "Equity", Revenue: "Revenue", Expense: "Expenses" } as const;

function failure(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}

type Notice = "check" | "warnings";

/**
 * The ledger check and the classification warnings, folded into one row of chips so they take a line, not half the
 * screen. Each chip keeps its colour and count, so the state is clear at a glance; its full text opens below it.
 */
function BooksNotices({ check, accounts, onOpen, actions }: { check: LedgerCheckResult; accounts: LedgerAccount[]; onOpen: (a: LedgerAccount) => void; actions: ReactNode }) {
  const [open, setOpen] = useState<Notice | null>(null);
  const off = check.checks.filter((c) => !c.agrees);
  const warnings = check.warnings ?? [];
  const toggle = (n: Notice) => setOpen((o) => (o === n ? null : n));
  const chip = "inline-flex min-h-9 items-center gap-2 rounded-full border px-3 py-1 text-left text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1";
  const count = "rounded-full px-1.5 text-[11px] font-bold tabular-nums";
  return (
    <div role="status">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-expanded={open === "check"} aria-controls="books-check" onClick={() => toggle("check")}
          className={cx(chip, check.allAgree ? "border-green-200 bg-green-50 text-green-900 hover:bg-green-100 focus-visible:ring-green-600" : "border-red-200 bg-red-50 text-red-900 hover:bg-red-100 focus-visible:ring-red-600")}>
          {check.allAgree ? <CheckCircle2 aria-hidden="true" size={16} /> : <XCircle aria-hidden="true" size={16} />}
          {check.allAgree ? "The books agree with the finance screens" : "The books and the finance screens disagree"}
          {!check.allAgree && <span className={cx(count, "bg-red-600 text-white")} aria-label={`${off.length} differences`}>{off.length}</span>}
          <ChevronDown aria-hidden="true" size={15} className={cx("transition-transform", open === "check" && "rotate-180")} />
        </button>
        {warnings.length > 0 && (
          <button type="button" aria-expanded={open === "warnings"} aria-controls="books-warnings" onClick={() => toggle("warnings")}
            className={cx(chip, "border-amber-200 bg-amber-50 text-amber-950 hover:bg-amber-100 focus-visible:ring-amber-600")}>
            <TriangleAlert aria-hidden="true" size={16} />
            Accounting classifications to review
            <span className={cx(count, "bg-amber-500 text-amber-950")} aria-label={`${warnings.length} to review`}>{warnings.length}</span>
            <ChevronDown aria-hidden="true" size={15} className={cx("transition-transform", open === "warnings" && "rotate-180")} />
          </button>
        )}
        <div className="ml-auto flex gap-2">{actions}</div>
      </div>
      {open === "check" && (
        <div id="books-check" className={cx("mt-2 rounded-card border px-4 py-3 text-sm", check.allAgree ? "border-green-200 bg-green-50 text-green-900" : "border-red-200 bg-red-50 text-red-900")}>
          {check.allAgree ? (
            <p>{check.checks.length} checks passed. Bank, cash, partner capital, unpaid invoices and unpaid bills all match.</p>
          ) : (
            <ul className="space-y-1">
              {off.map((c) => {
                const account = accounts.find((a) => a.name === c.subject);
                return (
                  <li key={`${c.name}-${c.subject}`} className="flex flex-wrap items-center gap-x-3">
                    <span>{c.name} ({c.subject}): books {formatMoney(c.ledger)}, screens {formatMoney(c.screens)}</span>
                    <span className="font-semibold tabular-nums">Difference {formatMoney(Math.abs(c.ledger - c.screens))}</span>
                    {account && (
                      <button type="button" onClick={() => onOpen(account)} className="min-h-9 rounded font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-red-600">
                        Open {c.subject} ledger
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {!check.allAgree && <p className="mt-1">Reconcile these differences before closing the month. Check older invoice payments without bank links and manual journals posted to bank, cash, capital, receivables or payables. Do not add a second receipt if the money is already recorded.</p>}
        </div>
      )}
      {open === "warnings" && (
        <div id="books-warnings" className="mt-2 rounded-card border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <ul className="list-disc space-y-2 pl-5">{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

/** Excel, PDF and CSV of what is on screen, from the one Export menu. */
function Downloads({ make, name, what }: { make: (f: LedgerFile) => Promise<Blob>; name: string; what: string }) {
  const { user: viewer } = useAuth();
  async function run(format: ExportFormat) {
    const file = fileFormat(format);
    try {
      saveBlob(await make(file), `${name}.${file}`);
    } catch (e) {
      notify.error(failure(e));
      return false;
    }
  }
  if (!can(viewer, "finance.books.export")) return null;
  return <ExportMenu what={what} size="sm" onExport={run} />;
}

function TrialBalance({ trial, asOf, onDate, onOpen }: { trial: LedgerTrialBalance; asOf: string; onDate: (date: string) => void; onOpen: (a: LedgerAccount) => void }) {
  return (
    <Card>
      <CardHeader title={`Trial balance as at ${formatDay(trial.asOf)}`} description="Everything posted up to this date. Total debits must equal total credits."
        actions={trial.asOf === asOf ? <Downloads make={(f) => downloadTrialBalance(f, trial.asOf)} name={`Trial_Balance_${trial.asOf}`} what="Trial balance" /> : undefined} />
      <div className="px-5 py-3 sm:max-w-xs"><TextField label="Trial balance as at" type="date" value={asOf} max={todayInUae()} onChange={(e) => { if (e.target.value) onDate(e.target.value); }} /></div>
      {trial.asOf !== asOf && <p role="status" className="px-5 pb-3 text-sm text-ink-600">Loading the trial balance for {formatDay(asOf)}. Downloads are available when the selected report is ready.</p>}
      {trial.accounts.length === 0 ? (
        <EmptyState icon={BookOpen} title="Nothing posted yet" description="Entries, transfers and opening balances post here by themselves." />
      ) : (
        <div className="overflow-x-auto border-t border-line">
          <table className="w-full text-sm max-sm:block sm:min-w-[34rem]">
            <caption className="sr-only">Debit and credit total of every account with activity</caption>
            <thead className="bg-ink-50 text-xs uppercase tracking-wide text-ink-600 max-sm:sr-only">
              <tr>
                <th scope="col" className="px-4 py-2.5 text-left font-semibold">Code</th>
                <th scope="col" className="px-4 py-2.5 text-left font-semibold">Account</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">Debit</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">Credit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line max-sm:block">
              {TYPE_ORDER.flatMap((type) => {
                const rows = trial.accounts.filter((a) => a.type === type);
                if (rows.length === 0) return [];
                return [
                  <tr key={type} className="bg-brand-50/50 max-sm:block"><th colSpan={4} scope="colgroup" className="px-4 py-1.5 text-left max-sm:block text-xs font-semibold uppercase tracking-wide text-brand-800">{GROUP_LABEL[type]}</th></tr>,
                  ...rows.map((a) => (
                    <tr key={a.id} className="max-sm:flex max-sm:items-center max-sm:px-2">
                      <td className="px-4 py-2.5 font-mono text-[13px] text-ink-500 max-sm:px-2">{a.code}</td>
                      <td className="px-4 py-2.5 max-sm:min-w-0 max-sm:flex-1 max-sm:px-2"><button type="button" onClick={() => onOpen(a)} className="text-left font-medium text-brand-700 hover:underline">{a.name}</button></td>
                      <td className={cx("px-4 py-2.5 text-right tabular-nums", quietZero(a.debit), phoneDebit, a.debit === 0 && a.credit !== 0 && "max-sm:hidden")}>{a.debit ? formatMoney(a.debit) : "–"}</td>
                      <td className={cx("px-4 py-2.5 text-right tabular-nums", quietZero(a.credit), phoneCredit, a.credit === 0 && "max-sm:hidden")}>{a.credit ? formatMoney(a.credit) : "–"}</td>
                    </tr>
                  )),
                ];
              })}
              <tr className="bg-ink-50 font-semibold text-ink-900 max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:justify-end max-sm:px-2">
                <td className="px-4 py-2.5 max-sm:mr-auto max-sm:px-2" colSpan={2}>Total {trial.balanced ? "" : "(does not balance)"}</td>
                <td className={cx("px-4 py-2.5 text-right font-display tabular-nums", phoneDebit)}>{formatMoney(trial.totalDebit)}</td>
                <td className={cx("px-4 py-2.5 text-right font-display tabular-nums", phoneCredit)}>{formatMoney(trial.totalCredit)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function LedgerView({ accounts, accountId, onAccount, range }: { accounts: LedgerAccount[]; accountId: number | null; onAccount: (id: number | null) => void; range?: { from: string; to: string } | null }) {
  const [from, setFrom] = useState(range?.from ?? `${todayInUae().slice(0, 4)}-01-01`);
  const [to, setTo] = useState(range?.to ?? todayInUae());
  const [statement, setStatement] = useState<LedgerStatement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (accountId === null) return;
    let cancelled = false;
    setStatement(null);
    setError(null);
    getLedgerStatement(accountId, from, to)
      .then((s) => !cancelled && setStatement(s))
      .catch((e) => !cancelled && setError(failure(e)));
    return () => {
      cancelled = true;
    };
  }, [accountId, from, to]);

  return (
    <Card>
      <CardHeader title="Ledger" description="Every line that touched one account, with a running balance."
        actions={accountId !== null ? <Downloads make={(f) => downloadLedger(accountId, from, to, f)} what="Ledger" name={`Ledger_${accounts.find((a) => a.id === accountId)?.code ?? accountId}_${from}_${to}`} /> : undefined} />
      <div className="grid gap-3 px-5 py-4 sm:grid-cols-3">
        <Select label="Ledger account" value={accountId === null ? "" : String(accountId)} onChange={(e) => onAccount(e.target.value ? Number(e.target.value) : null)}>
          <option value="">Choose an account</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
        </Select>
        <TextField label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <TextField label="To" type="date" value={to} max={todayInUae()} onChange={(e) => setTo(e.target.value)} />
      </div>
      {error && <p role="alert" className="px-5 pb-4 text-sm text-danger">{error}</p>}
      {accountId === null && <p className="border-t border-line px-5 py-6 text-sm text-ink-600">Choose an account, or open one from the trial balance.</p>}
      {statement && (
        <div className="overflow-x-auto border-t border-line">
          <table className="w-full text-sm max-sm:block sm:min-w-[40rem]">
            <caption className="sr-only">Ledger of {statement.account.name}</caption>
            <thead className="bg-ink-50 text-xs uppercase tracking-wide text-ink-600 max-sm:sr-only">
              <tr>
                <th scope="col" className="px-4 py-2.5 text-left font-semibold">Date</th>
                <th scope="col" className="px-4 py-2.5 text-left font-semibold">Journal</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">Debit</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">Credit</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line max-sm:block">
              <tr className="text-ink-600 max-sm:flex max-sm:justify-between max-sm:gap-3"><td className="px-4 py-2" colSpan={4}>Opening balance on {formatDay(statement.from)}</td><td className="px-4 py-2 text-right tabular-nums">{formatMoney(statement.opening)}</td></tr>
              {statement.lines.map((l, i) => (
                <tr key={i} className="max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-x-3 max-sm:px-4 max-sm:py-2.5">
                  <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-ink-700 max-sm:col-start-1 max-sm:row-start-1 max-sm:p-0">{formatDay(l.date)}</td>
                  <td className="px-4 py-2.5 max-sm:col-span-2 max-sm:row-start-2 max-sm:p-0"><span className="block text-ink-900">{l.description}{l.part === "Reversal" && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">Reversal</span>}</span><span className="font-mono text-[13px] text-ink-500">{l.journalNumber}</span></td>
                  <td className={cx("px-4 py-2.5 text-right tabular-nums", quietZero(l.debit), "max-sm:col-start-2 max-sm:row-start-1 max-sm:p-0", l.debit ? phoneDebit : "max-sm:hidden", "max-sm:px-0")}>{l.debit ? formatMoney(l.debit) : "–"}</td>
                  <td className={cx("px-4 py-2.5 text-right tabular-nums", quietZero(l.credit), "max-sm:col-start-2 max-sm:row-start-1 max-sm:p-0", l.credit ? phoneCredit : "max-sm:hidden", "max-sm:px-0")}>{l.credit ? formatMoney(l.credit) : "–"}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-ink-900 max-sm:col-span-2 max-sm:row-start-3 max-sm:p-0 max-sm:before:mr-1 max-sm:before:text-xs max-sm:before:text-ink-500 max-sm:before:content-['Balance']">{formatMoney(l.balance)}</td>
                </tr>
              ))}
              <tr className="bg-ink-50 font-semibold text-ink-900 max-sm:flex max-sm:justify-between max-sm:gap-3"><td className="px-4 py-2.5" colSpan={4}>Closing balance on {formatDay(statement.to)}</td><td className="px-4 py-2.5 text-right font-display tabular-nums">{formatMoney(statement.closing)}</td></tr>
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function Journals({ accounts, canEdit, onChanged }: { accounts: LedgerAccount[]; canEdit: boolean; onChanged: () => void }) {
  const desktop = useIsDesktop();
  const variant = desktop ? "center" : "sheet";
  const [list, setList] = useState<{ items: Journal[]; count: number; truncated: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [posting, setPosting] = useState(false);
  const [reversing, setReversing] = useState<Journal | null>(null);
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const words = query.trim().toLocaleLowerCase();
  const shown = (list?.items ?? []).filter((j) => (!from || j.date >= from) && (!to || j.date <= to)
    && (!words || [j.number, j.description, ...j.lines.flatMap((l) => [l.accountCode, l.accountName])].join(" ").toLocaleLowerCase().includes(words)));
  useEffect(() => {
    let cancelled = false;
    listJournals()
      .then((l) => !cancelled && setList(l))
      .catch((e) => !cancelled && setError(failure(e)));
    return () => {
      cancelled = true;
    };
  }, [version]);
  const changed = () => {
    setVersion((v) => v + 1);
    onChanged();
  };
  return (
    <Card>
      <CardHeader title="Journals" description="Every posting, newest first. A reversal undoes an earlier one; nothing is ever edited or deleted."
        actions={<>
          <Downloads make={downloadJournals} name="Journals" what="Journals" />
          {canEdit && <Button size="sm" icon={Plus} onClick={() => setPosting(true)}>Post a journal</Button>}
        </>} />
      {error && <p role="alert" className="px-5 pb-4 text-sm text-danger">{error}</p>}
      {!list && !error && <p className="px-5 pb-5 text-sm text-ink-600">Loading...</p>}
      {list && list.items.length > 0 && (
        <div className="grid grid-cols-2 gap-3 border-t border-line px-5 py-3 sm:grid-cols-[minmax(0,1fr)_11rem_11rem]">
          <div className="col-span-2 sm:col-span-1"><TextField label="Search journals" type="search" placeholder="Number, description or account" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
          <TextField label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <TextField label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      )}
      {list && list.items.length > 0 && shown.length === 0 && <p role="status" className="border-t border-line px-5 py-4 text-sm text-ink-600">No journals match.</p>}
      {list && (
        <ul className="divide-y divide-line border-t border-line">
          {shown.map((j) => (
            <li key={j.id} className="px-5 py-3">
              <p className="flex flex-wrap items-baseline gap-x-3 text-sm">
                <span className="font-mono text-[13px] text-ink-500">{j.number}</span>
                <span className="tabular-nums text-ink-700">{formatDay(j.date)}</span>
                <span className="min-w-0 flex-1 break-words font-medium text-ink-900 max-sm:order-last max-sm:basis-full">{j.description}</span>
                {j.part === "Reversal" && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">Reversal</span>}
                {j.isManual && j.part === "Post" && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800">By hand{j.createdBy ? ` · ${j.createdBy}` : ""}{j.reversed ? " · reversed" : ""}</span>}
                {canEdit && j.isManual && j.part === "Post" && !j.reversed && (
                  <Button size="sm" variant="ghost" icon={Undo2} className="text-red-700 hover:bg-red-50 hover:text-red-800" onClick={() => setReversing(j)} aria-label={`Reverse ${j.number}`}>Reverse</Button>
                )}
              </p>
              <table className="mt-1.5 w-full text-[13px] max-sm:block">
                <caption className="sr-only">Lines of {j.number}</caption>
                <tbody className="max-sm:block">
                  {j.lines.map((l, i) => (
                    <tr key={i} className="text-ink-700 max-sm:flex max-sm:items-baseline max-sm:gap-2 max-sm:py-0.5">
                      <td className="w-14 font-mono text-[13px] text-ink-500 max-sm:w-10 max-sm:shrink-0">{l.accountCode}</td>
                      <td className={cx("max-sm:min-w-0 max-sm:flex-1", l.credit > 0 && "pl-6 max-sm:pl-3")}>{l.accountName}{l.memo ? <span className="text-ink-500"> ({l.memo})</span> : null}</td>
                      <td className={cx("w-28 text-right tabular-nums max-sm:w-auto", l.debit > 0 ? phoneDebit : "max-sm:hidden", "max-sm:px-0")}>{l.debit > 0 ? formatMoney(l.debit) : ""}</td>
                      <td className={cx("w-28 text-right tabular-nums max-sm:w-auto", l.credit > 0 ? phoneCredit : "max-sm:hidden", "max-sm:px-0")}>{l.credit > 0 ? formatMoney(l.credit) : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </li>
          ))}
        </ul>
      )}
      {list?.truncated && <p className="border-t border-line px-5 py-3 text-sm text-ink-600">Showing the newest 500 of {list.count}.</p>}
      {posting && <ManualJournalDialog accounts={accounts} variant={variant} onClose={() => setPosting(false)} onPosted={(n) => { setPosting(false); notify.success(`${n} was posted.`); changed(); }} />}
      {reversing && (
        <VoidDialog
          title={`Reverse ${reversing.number}?`}
          message="A reversing journal is posted today with every debit and credit swapped. The original stays on record."
          confirmLabel="Reverse"
          variant={variant}
          onClose={() => setReversing(null)}
          onConfirm={async (reason) => {
            await reverseManualJournal(reversing.id, reason);
            notify.success(`${reversing.number} was reversed.`);
            setReversing(null);
            changed();
          }}
        />
      )}
    </Card>
  );
}

/** The books, derived from every finance record: trial balance, ledger per account and journals, with the check that they agree with the finance screens. */
export function BooksPage() {
  const { user } = useAuth();
  const canPost = can(user, "finance.books.journals");
  const booksAdmin = can(user, "finance.books.admin");
  const desktop = useIsDesktop();
  const [syncing, setSyncing] = useState(false);
  const [syncFailure, setSyncFailure] = useState<string | null>(null);
  const [syncVersion, setSyncVersion] = useState(0);
  // The tab is part of the address, so it survives a refresh and Back returns to it. A notification uses ?tab=year.
  const [params, setParams] = useSearchParams();
  const tab: Tab = GROUPS.flatMap((g) => g.tabs).find(([key]) => key === params.get("tab"))?.[0] ?? "trial";
  const setTab = (next: Tab) => { if (next !== tab) setParams({ tab: next }); };
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [accountId, setAccountId] = useState<number | null>(null);
  const [ledgerRange, setLedgerRange] = useState<{ from: string; to: string } | null>(null);
  const [pnlView, setPnlView] = useState<PnlView>(() => defaultPnlView());
  const [asOf, setAsOf] = useState(todayInUae());
  const request = useRef(0);

  const refresh = useCallback(async () => {
    const version = ++request.current;
    try {
      const [trial, check, chart] = await Promise.all([getLedgerTrialBalance(asOf), getLedgerCheck(), getLedgerChart()]);
      if (version === request.current) setLoad({ status: "ready", trial, check, chart });
    } catch (error) {
      if (version === request.current) setLoad({ status: "error", message: failure(error) });
    }
  }, [asOf]);

  useEffect(() => {
    void refresh();
  }, [refresh, syncVersion]);

  async function synchronize() {
    setSyncing(true);
    setSyncFailure(null);
    try {
      const result = await syncLedger();
      setLoad({ status: "loading" });
      setSyncVersion((version) => version + 1);
      notify.success(`Books synchronized. Posted ${result.posted} and reversed ${result.reversed} journals.`);
    } catch (error) {
      setSyncFailure(failure(error));
    } finally {
      setSyncing(false);
    }
  }

  const ready = load.status === "ready" ? load : null;
  const chart = ready?.chart;
  const syncButton = canPost ? <Button size="sm" variant="secondary" disabled={syncing} onClick={() => void synchronize()}>{syncing ? "Synchronizing…" : "Sync books"}</Button> : undefined;
  // The ledger opens on the first account with something in it, rather than on nothing.
  const ledgerAccountId = accountId ?? ready?.trial.accounts[0]?.id ?? null;
  return (
    <section className="space-y-5">
      <PageHeader title="Books" description="The double-entry view of the same records, posted automatically."
        actions={ready ? undefined : syncButton} />
      {syncFailure && <ActionFailure message={syncFailure} />}
      {load.status === "loading" && <LoadingState label="Loading the books..." withCards />}
      {load.status === "error" && <LoadError message={load.message} onRetry={() => { setLoad({ status: "loading" }); void refresh(); }} />}
      {ready && (
        <>
          <BooksNotices check={ready.check} accounts={ready.chart} onOpen={(a) => { setAccountId(a.id); setLedgerRange(null); setTab("ledger"); }}
            actions={<>
              <Button size="sm" variant="secondary" disabled={syncing} onClick={() => void refresh()}>Check again</Button>
              {syncButton}
            </>} />
          <BooksNav tab={tab} onTab={setTab} />
          <Arrive key={tab} className="space-y-5">
            {tab === "trial" && <TrialBalance trial={ready.trial} asOf={asOf} onDate={setAsOf} onOpen={(a) => { setAccountId(a.id); setLedgerRange(null); setTab("ledger"); }} />}
            {(tab === "pl" || tab === "sheet") && (
              <StatementsTab which={tab} pnlView={pnlView} onPnlView={setPnlView} onOpenChart={() => setTab("chart")}
                onOpenAccount={(id, from, to) => { setAccountId(id); setLedgerRange({ from, to }); setTab("ledger"); }} />
            )}
            {tab === "ledger" && <LedgerView accounts={ready.chart} accountId={ledgerAccountId} onAccount={setAccountId} range={ledgerRange} />}
            {tab === "journals" && <Journals accounts={ready.chart} canEdit={canPost} onChanged={() => void refresh()} />}
            {tab === "recurring" && <RecurringTab accounts={ready.chart} canEdit={can(user, "finance.books.recurring")} variant={desktop ? "center" : "sheet"} onChanged={() => void refresh()} />}
            {tab === "chart" && <ChartTab accounts={chart ?? []} variant={desktop ? "center" : "sheet"} canEdit={can(user, "finance.books.chart")} onChanged={(m) => { notify.success(m); void refresh(); }} />}
            {tab === "mapping" && <MappingTab accounts={chart ?? []} canEdit={booksAdmin} onChanged={() => void refresh()} />}
            {tab === "receivables" && <ReceivablesTab />}
            {tab === "payables" && <PayablesTab />}
            {tab === "year" && <YearEndTab canClose={can(user, "finance.books.closeYear")} canReopen={booksAdmin} onChanged={() => void refresh()} />}
          </Arrive>
        </>
      )}
    </section>
  );
}
