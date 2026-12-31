import { useCallback, useEffect, useMemo, useState } from "react";
import { Ban, Check, ChevronLeft, ChevronRight, Lock, Paperclip, Pencil, Plus, Printer, ReceiptText, X } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { approveFinExpense, listFinAccounts, listFinCategories, listFinEntries, listFinMonthLocks, rejectFinExpense, voidFinEntry, type FinAccount, type FinCategory, type FinEntry, type FinEntryFilter, type FinEntryKind, type FinEntryList } from "../../api/finance";
import { ApiError } from "../../api/client";
import { useAuth } from "../../contexts/AuthContext";
import { can } from "../../permissions";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { useUrlSearch } from "../../utils/useUrlSearch";
import { Arrive, Button, buttonClass, Card, EmptyState, RowMenu, LoadingState, Select, SortTh, StatusBadge, Table, TableScroll, THead, Th, TRow, Td, cx, notify } from "../../ui";
import { TextField } from "../../components/TextField";
import { ActionFailure, LoadError } from "../workers/WorkersFeedback";
import { EntryDialog } from "./EntryDialog";
import { ImportDialog } from "./ImportDialog";
import { ReceiptDialog } from "./ReceiptDialog";
import { VoidDialog } from "./VoidDialog";
import { saveBlob } from "../payroll/downloadPdf";
import { entriesCsv } from "./entriesCsv";
import { formatDay, formatMoney, parseMoneyInput, todayInUae } from "./financeFormat";
import { EntryWorkspace, type EntryLayout, type EntryView, type FilterChip } from "./EntryWorkspace";
import { EntryDetails } from "./EntryDetails";

type Preset = "month" | "30" | "year" | "all";
function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

function presetRange(preset: Preset): { from: string; to: string } {
  const today = todayInUae();
  if (preset === "month") return { from: today.slice(0, 8) + "01", to: today };
  if (preset === "30") return { from: addDays(today, -29), to: today };
  if (preset === "year") return { from: today.slice(0, 5) + "01-01", to: today };
  return { from: "", to: "" };
}

function failure(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}

const LAYOUT_KEY = "hrpayroll.entriesLayout";
function initialLayout(): EntryLayout {
  try {
    const saved = localStorage.getItem(LAYOUT_KEY);
    if (saved === "table" || saved === "card") return saved;
  } catch {
    // Storage may be unavailable; default to table.
  }
  return "table";
}

/** What to say when an entry has no file. Advances and salaries are made by the app: their paper is the signed voucher or the bank's report. */
function missingFile(entry: FinEntry): string {
  if (entry.advanceWorkerId != null) return "No signed copy";
  if (entry.isSalary) return "No attachment";
  return entry.kind === "Income" ? "No attachment" : "No receipt";
}

function ReceiptButton({ entry, onOpen }: { entry: FinEntry; onOpen: () => void }) {
  const count = entry.attachments.length;
  const word = entry.kind === "Income" ? "attachment" : "receipt";
  if (count === 0) return <span className="text-sm text-ink-500">{missingFile(entry)}</span>;
  return (
    <button type="button" onClick={onOpen} aria-label={`View ${count === 1 ? word : `${count} ${word}s`} for ${entry.entryNo}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-brand-700 hover:bg-brand-50 md:min-h-9">
      <Paperclip aria-hidden="true" size={16} />
      {count === 1 ? (word === "receipt" ? "Receipt" : "Attachment") : `${count} ${word}s`}
    </button>
  );
}

/** Voided, corrected and locked-month notes under an entry's name. Words as well as colour. */
function EntryMeta({ entry, locked, compact = false }: { entry: FinEntry; locked: boolean; compact?: boolean }) {
  return (
    <span className={cx("flex flex-wrap items-center gap-x-2 gap-y-1 empty:hidden", compact ? "text-xs [&>span]:text-xs" : "mt-1")}>
      {entry.status === "Voided" && <StatusBadge tone="danger" variant="soft">{entry.voidReason?.startsWith("Rejected") ? "Rejected" : "Voided"}</StatusBadge>}
      {entry.status === "Pending" && <StatusBadge tone="warning" variant="soft">Waiting for approval</StatusBadge>}
      {entry.noReceiptReason && <StatusBadge tone="warning" variant="soft">No receipt</StatusBadge>}
      {entry.replacesEntryNo && <span className="text-[13px] text-ink-600">Corrects {entry.replacesEntryNo}</span>}
      {entry.replacedByEntryNo && <span className="text-[13px] text-ink-600">Replaced by {entry.replacedByEntryNo}</span>}
      {entry.invoiceId != null && <span className="inline-flex items-center rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800" title="Change or remove it on the tax invoice">Payment on a tax invoice</span>}
      {entry.billId != null && <span className="inline-flex items-center rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800" title="Take it back on the supplier bill">Payment on a supplier bill</span>}
      {entry.advanceWorkerId != null && !(compact && entry.categoryName === "Salary Advance") && <span className="inline-flex items-center rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800" title="Void it on the Deductions page">Salary advance</span>}
      {entry.isSalary && <span className="inline-flex items-center rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800" title="Void it on the payroll screen">Salary payment</span>}
      {locked && entry.status === "Active" && <span className="inline-flex items-center gap-1 text-[13px] text-ink-600"><Lock aria-hidden="true" size={12} /> Locked month</span>}
      {!compact && (entry.taxAmount ?? 0) > 0 && <span className="text-xs tabular-nums text-ink-500">VAT AED {formatMoney(entry.taxAmount ?? 0)}{entry.kind === "Expense" && ` · ${entry.recoverableTaxPercent ?? 100}% recoverable`}</span>}
      {!compact && entry.kind === "Expense" && <span className="text-[13px] text-ink-500">Entered by {entry.createdBy}</span>}
      {entry.status === "Voided" && entry.voidReason && <span className="w-full text-[13px] text-ink-600">{entry.voidedBy ? `${entry.voidedBy}: ` : ""}{entry.voidReason}</span>}
    </span>
  );
}

function EntryActions({ entry, canCorrect, canVoid, onCorrect, onVoid }: { entry: FinEntry; canCorrect: boolean; canVoid: boolean; onCorrect: () => void; onVoid: () => void }) {
  if (entry.kind === "Income") return <span className="flex gap-1">
    {canCorrect && <Button size="sm" variant="ghost" icon={Pencil} aria-label={`Correct ${entry.entryNo}`} onClick={onCorrect}>Correct</Button>}
    {canVoid && <Button size="sm" variant="ghost" icon={Ban} aria-label={`Void ${entry.entryNo}`} onClick={onVoid}>Void</Button>}
  </span>;
  return <RowMenu label={`More actions for ${entry.entryNo}`} items={[
    ...(canCorrect ? [{ label: `Correct ${entry.entryNo}`, icon: Pencil, onSelect: onCorrect }] : []),
    ...(canVoid ? [{ label: `Void ${entry.entryNo}`, icon: Ban, danger: true, onSelect: onVoid }] : []),
  ]} />;
}

/** A staff member's expense waiting for a Manager: approve it into the books, or reject it with a reason. Outlined, not
 * plain text, so the decision this row is asking for is as visible as the "waiting for approval" badge next to it;
 * Reject gets its own icon rather than Void's, since the two are not the same action. */
function ReviewActions({ entry, onApprove, onReject, busy }: { entry: FinEntry; onApprove: () => void; onReject: () => void; busy: boolean }) {
  return (
    <span className="flex flex-wrap gap-1">
      <Button size="sm" icon={Check} className="expense-approve" disabled={busy} onClick={onApprove} aria-label={`Approve ${entry.entryNo}`}>Approve</Button>
      <Button size="sm" variant="secondary" icon={X} className="expense-reject" disabled={busy} onClick={onReject} aria-label={`Reject ${entry.entryNo}`}>Reject</Button>
    </span>
  );
}

/** Voucher, correct and void tools, separate from supporting documents. */
function RowTools({ entry, canAct, canCorrect, canVoid, onCorrect, onVoid }: { entry: FinEntry; canAct: boolean; canCorrect: boolean; canVoid: boolean; onCorrect: () => void; onVoid: () => void }) {
  return (
    <span className="flex items-center justify-end gap-0.5">
      {entry.status !== "Pending" && (
        <Link to={`/finance/vouchers?entryId=${entry.id}`} aria-label={`Voucher for ${entry.entryNo}`} title="Voucher"
          className="inline-flex size-9 items-center justify-center rounded-lg text-ink-600 hover:bg-ink-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
          <Printer aria-hidden="true" size={16} />
        </Link>
      )}
      {canAct && <EntryActions entry={entry} canCorrect={canCorrect} canVoid={canVoid} onCorrect={onCorrect} onVoid={onVoid} />}
    </span>
  );
}

function CategoryChip({ name }: { name: string }) {
  return <span className="inline-block max-w-44 break-words rounded-xl bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-800">{name}</span>;
}

/** One chip for an ordinary entry; for a split entry, the categories with the part each one has. */
function Categories({ entry }: { entry: FinEntry }) {
  const lines = entry.lines ?? [];
  if (lines.length < 2) return <CategoryChip name={entry.categoryName} />;
  return (
    <span className="flex max-w-52 flex-col items-start gap-1">
      <span className="inline-block rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-800">Split in {lines.length}</span>
      {lines.map((l, i) => (
        <span key={i} className="text-[13px] text-ink-600">
          {l.categoryName} <span className="tabular-nums text-ink-800">{formatMoney(l.amount)}</span>
          {l.note ? <span className="text-ink-500"> ({l.note})</span> : null}
        </span>
      ))}
    </span>
  );
}

function Amount({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cx("tabular-nums", className)}>
      <span className="mr-1 text-xs font-medium text-ink-500">AED</span>
      {formatMoney(value)}
    </span>
  );
}

/** Every recorded expense or income, newest first, with search and filters and the total of whatever is shown. */
export function EntriesPage({ kind }: { kind: FinEntryKind }) {
  const income = kind === "Income";
  const noun = income ? "income" : "expense";
  const { user } = useAuth();
  const area = income ? "finance.income" : "finance.expenses";
  const canAdd = can(user, `${area}.create`);
  const canCorrect = can(user, `${area}.edit`);
  const canVoid = can(user, `${area}.void`);
  const canImport = can(user, `${area}.import`);
  const canReview = !income && can(user, "finance.expenses.approve");
  const navigate = useNavigate();
  const voucherFor = (entry: FinEntry) => ({ label: "Print voucher", onClick: () => navigate(`/finance/vouchers?entryId=${entry.id}`) });
  const desktop = useIsDesktop(1366);
  const [tools, setTools] = useState(false);
  // Arriving from an account card ("?account=3&period=all") opens that account's whole history.
  const [params] = useSearchParams();
  const [preset, setPreset] = useState<Preset>(() => (params.get("period") === "all" ? "all" : "month"));
  const [from, setFrom] = useState(() => presetRange(params.get("period") === "all" ? "all" : "month").from);
  const [to, setTo] = useState(() => presetRange(params.get("period") === "all" ? "all" : "month").to);
  const [categoryId, setCategoryId] = useState("");
  const [accountId, setAccountId] = useState(() => params.get("account") ?? "");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [search, setSearch] = useState(() => params.get("q") ?? "");   // the VAT page links here with the entry number
  const [query, setQuery] = useState(() => params.get("q") ?? "");
  const [missingDocuments, setMissingDocuments] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [lists, setLists] = useState<{ accounts: FinAccount[]; categories: FinCategory[] } | null>(null);
  const [fetchedResult, setResult] = useState<FinEntryList | null>(null);
  const [loadedFilter, setLoadedFilter] = useState<FinEntryFilter | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState<FinEntry | null>(null);
  const [voiding, setVoiding] = useState<FinEntry | null>(null);
  const [rejecting, setRejecting] = useState<FinEntry | null>(null);
  const [importing, setImporting] = useState(false);
  const [approving, setApproving] = useState<number | null>(null);
  const [correcting, setCorrecting] = useState<FinEntry | null>(null);
  const [lockedMonths, setLockedMonths] = useState<string[]>([]);
  // The attention panel counts approvals from every date, so it arrives with "?view=pending&period=all".
  const [view, setView] = useState<EntryView>(() => (!income && params.get("view") === "pending" ? "pending" : "all"));
  const [layout, setLayout] = useState<EntryLayout>(initialLayout);
  const [page, setPage] = useState(1);
  const [details, setDetails] = useState<FinEntry | null>(null);
  const [exporting, setExporting] = useState(false);
  const [entrySort, setEntrySort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);

  // A record picked in the top bar: search for it across all dates and accounts.
  useUrlSearch((q) => {
    setMissingDocuments(false);
    setSearch(q);
    setQuery(q);
    setPreset("all");
    const range = presetRange("all");
    setFrom(range.from);
    setTo(range.to);
    setCategoryId("");
    setAccountId("");
  });

  useEffect(() => {
    const id = window.setTimeout(() => setQuery(search), 300);
    return () => window.clearTimeout(id);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listFinAccounts(), listFinCategories(true), listFinMonthLocks()])
      .then(([accounts, categories, locks]) => {
        if (cancelled) return;
        setLists({ accounts, categories: categories.filter((c) => c.kind === kind) });
        setLockedMonths(locks.filter((l) => l.isLocked).map((l) => l.month));
      })
      .catch((e) => !cancelled && setError(failure(e)));
    return () => {
      cancelled = true;
    };
  }, [kind]);

  const minValue = min ? parseMoneyInput(min) : null;
  const maxValue = max ? parseMoneyInput(max) : null;
  const filter = useMemo<FinEntryFilter>(
    () => ({
      from: from || undefined, to: to || undefined, categoryId: categoryId ? Number(categoryId) : undefined, accountId: accountId ? Number(accountId) : undefined,
      min: minValue ?? undefined, max: maxValue ?? undefined, q: query.trim() || undefined,
      missingDocuments: missingDocuments || undefined,
      status: view === "pending" ? "Pending" as const : view === "voided" ? "Voided" as const : undefined, page, pageSize: 50, sortBy: entrySort?.key, sortDirection: entrySort?.dir,
    }),
    [from, to, categoryId, accountId, minValue, maxValue, query, income, view, page, entrySort, missingDocuments],
  );

  useEffect(() => setPage(1), [from, to, categoryId, accountId, minValue, maxValue, query, view, entrySort, missingDocuments]);

  // A tab, page or filter change must never display records from the previous query.
  const result = loadedFilter === filter ? fetchedResult : null;

  const load = useCallback(() => {
    let cancelled = false;
    setError(null);
    listFinEntries(kind, filter)
      .then((list) => {
        if (cancelled) return;
        setResult(list);
        setLoadedFilter(filter);
        setError(null);
      })
      .catch((e) => !cancelled && setError(failure(e)));
    return () => {
      cancelled = true;
    };
  }, [kind, filter]);

  useEffect(() => load(), [load]);

  useEffect(() => {
    if (result?.matchingCount !== undefined && page > Math.max(1, Math.ceil(result.matchingCount / 50))) setPage(Math.max(1, Math.ceil(result.matchingCount / 50)));
  }, [income, result, page]);

  async function approve(entry: FinEntry) {
    setApproving(entry.id);
    try {
      await approveFinExpense(entry.id);
      notify.success(`${entry.entryNo}: AED ${formatMoney(entry.amount)} to ${entry.party} was approved and now counts.`, voucherFor(entry));
      load();
    } catch (e) {
      setError(failure(e));
    } finally {
      setApproving(null);
    }
  }

  function addCategory(category: FinCategory) {
    setLists((current) => current && { ...current, categories: [...current.categories, category].sort((a, b) => a.name.localeCompare(b.name)) });
  }

  function chooseLayout(next: EntryLayout) {
    setLayout(next);
    try {
      localStorage.setItem(LAYOUT_KEY, next);
    } catch {
      // Not persisting is harmless.
    }
  }

  function choose(next: Preset) {
    const range = presetRange(next);
    setPreset(next);
    setFrom(range.from);
    setTo(range.to);
  }

  const sorted = result?.items ?? [];
  const sort = entrySort;
  function toggle(key: string) {
    setEntrySort(current => !current || current.key !== key ? { key, dir: "asc" } : current.dir === "asc" ? { key, dir: "desc" } : null);
    setPage(1);
  }

  async function downloadCsv() {
    if (!result) return;
    const stamp = `${from || "start"}_${to || "today"}`;
    setExporting(true);
    try {
      const rows: FinEntry[] = [];
        for (let exportPage = 1; ; exportPage++) {
          const list = await listFinEntries(kind, { ...filter, page: exportPage, pageSize: 500 });
          rows.push(...list.items);
          if (list.items.length < 500 || rows.length >= (list.matchingCount ?? rows.length)) break;
        }
      saveBlob(new Blob([entriesCsv(rows, kind)], { type: "text/csv;charset=utf-8" }), `${income ? "Income" : "Expenses"}_${view}_${stamp}.csv`);
    } catch (e) { notify.error(failure(e)); }
    finally { setExporting(false); }
  }

  const filtered = Boolean(categoryId || accountId || min || max || query.trim() || missingDocuments);
  const periodLabel = preset === "all" && !from && !to ? "All time" : from && to ? `${formatDay(from)} to ${formatDay(to)}` : from ? `From ${formatDay(from)}` : to ? `Until ${formatDay(to)}` : "All time";
  const activeAccounts = lists?.accounts.filter((a) => a.isActive) ?? [];
  const activeCategories = lists?.categories.filter((c) => c.isActive) ?? [];
  const variant = desktop ? "center" : "sheet";
  const chips: FilterChip[] = [
    ...(missingDocuments ? [{ label: "Missing documents", clear: () => setMissingDocuments(false) }] : []),
    ...(categoryId ? [{ label: `Category: ${lists?.categories.find(c => c.id === Number(categoryId))?.name ?? categoryId}`, clear: () => setCategoryId("") }] : []),
    ...(accountId ? [{ label: `Account: ${lists?.accounts.find(a => a.id === Number(accountId))?.name ?? accountId}`, clear: () => setAccountId("") }] : []),
    ...(min ? [{ label: `From AED ${min}`, clear: () => setMin("") }] : []),
    ...(max ? [{ label: `Up to AED ${max}`, clear: () => setMax("") }] : []),
    ...(query.trim() ? [{ label: `Search: ${query.trim()}`, clear: () => { setSearch(""); setQuery(""); } }] : []),
  ];
  function clearFilters() { setMissingDocuments(false); setCategoryId(""); setAccountId(""); setMin(""); setMax(""); setSearch(""); setQuery(""); }
  const matchingCount = result?.matchingCount ?? result?.items.length ?? 0;
  const pages = Math.max(1, Math.ceil(matchingCount / 50));

  const filters = (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Select label="Category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
        <option value="">All categories</option>
        {lists?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </Select>
      <Select label="Account" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
        <option value="">All accounts</option>
        {lists?.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </Select>
      <TextField label="From date" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPreset("all"); }} />
      <TextField label="To date" type="date" value={to} onChange={(e) => { setTo(e.target.value); setPreset("all"); }} />
      <TextField label="Amount from (AED)" value={min} inputMode="decimal" onChange={(e) => setMin(e.target.value)} error={min && minValue === null ? "Enter a number." : undefined} />
      <TextField label="Amount to (AED)" value={max} inputMode="decimal" onChange={(e) => setMax(e.target.value)} error={max && maxValue === null ? "Enter a number." : undefined} />
    </div>
  );

  return (
    <section className={cx("space-y-4", !income && "expenses-page")}>
      <EntryWorkspace
        onMissingDocuments={() => { setMissingDocuments(v => !v); setView("all"); setPage(1); }} missingDocuments={missingDocuments}
        income={income} result={result} period={periodLabel} preset={preset} onPeriod={choose} view={view}
        onView={next => { setView(next); setPage(1); }} layout={layout} onLayout={chooseLayout} showLayoutToggle={desktop} search={search} onSearch={setSearch}
        filtersOpen={showFilters} onFilters={() => setShowFilters(v => !v)} filters={filters} chips={chips} clearFilters={clearFilters}
        toolsOpen={tools} onTools={() => setTools(v => !v)} canAdd={canAdd && !!lists} canImport={canImport && !!lists}
        onAdd={() => setAdding(true)} onImport={() => setImporting(true)} onExport={() => void downloadCsv()} exporting={exporting}
        lockedThrough={lockedMonths.length ? formatDay([...lockedMonths].sort().at(-1)! + "-01").replace(/^1 /, "") : undefined}
      />

      {error && result === null && <LoadError message={error} onRetry={() => { setError(null); load(); }} />}
      {error && result !== null && <ActionFailure message={error} />}
      {!error && result === null && <LoadingState label={income ? "Loading income..." : "Loading expenses..."} />}

      {result && result.items.length === 0 && (
        <Card>
          <EmptyState
            icon={ReceiptText}
            title={!income && view === "pending" ? "No expenses awaiting approval" : view === "voided" ? income ? "No voided income" : "No voided expenses" : filtered || preset !== "all" ? (income ? "No income matches" : "No expenses match") : income ? "No income yet" : "No expenses yet"}
            description={view !== "all" ? "No records in this view for the selected period and filters." : filtered || preset !== "all" ? "Try another period or clear the filters." : canAdd ? (income ? "Record the first income received." : "Record the first expense with its receipt.") : `A Manager records ${noun}. It will appear here.`}
            action={view !== "all" ? <Button variant="secondary" onClick={() => setView("all")}>View all {income ? "income" : "expenses"}</Button> : canAdd && !filtered && preset === "all" && lists ? <Button icon={Plus} onClick={() => setAdding(true)}>{income ? "Add income" : "Add expense"}</Button> : undefined}
          />
        </Card>
      )}

      {result && result.items.length > 0 && (desktop && layout === "table" ? (
        <Arrive>
          <Card>
            <TableScroll>
              <Table className="[&_tbody_td]:py-2 [&_tbody_td]:align-middle [&_thead_th]:py-2.5">
                <THead>
                  <tr>
                    <SortTh label="Date" sortKey="date" sort={sort} onToggle={toggle} className="px-4 py-3 text-left font-semibold" />
                    <SortTh label={income ? "Received from" : "Paid to"} sortKey="party" sort={sort} onToggle={toggle} className="px-4 py-3 text-left font-semibold" />
                    <SortTh label="Category" sortKey="category" sort={sort} onToggle={toggle} className="px-4 py-3 text-left font-semibold" />
                    <SortTh label="Account" sortKey="account" sort={sort} onToggle={toggle} className="px-4 py-3 text-left font-semibold" />
                    <SortTh label="Amount" sortKey="amount" sort={sort} onToggle={toggle} align="right" className="px-4 py-3 text-right font-semibold" />
                    <Th className="w-36">{income ? "Attachment" : "Receipt"}</Th>
                    <Th align="right" className="w-32">Actions</Th>
                  </tr>
                </THead>
                <tbody>
                  {sorted.map((e) => (
                    <TRow key={e.id} className={e.status === "Voided" ? "bg-ink-50 text-ink-500" : undefined}>
                      <Td className="whitespace-nowrap align-top"><span className="font-medium tabular-nums text-ink-900">{formatDay(e.entryDate)}</span><br /><span className="font-mono text-[13px] text-ink-500">{e.entryNo}</span></Td>
                      <Td className="min-w-56 max-w-md align-top">
                        <button type="button" aria-label={`View details for ${e.entryNo}`} onClick={() => setDetails(e)} className={cx("text-start text-sm font-semibold underline-offset-4 hover:text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-brand-500", e.status === "Voided" ? "text-ink-600 line-through" : "text-ink-900")}>{e.party}</button>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                        {(e.reference || e.notes) && (
                          <span title={[e.reference && `Ref ${e.reference}`, e.notes].filter(Boolean).join(" · ")} className="line-clamp-1 max-w-md text-xs text-ink-500">
                            {e.reference && <span className="mr-2 font-mono text-[13px] text-ink-500">Ref {e.reference}</span>}
                            {e.notes}
                          </span>
                        )}
                        <EntryMeta entry={e} locked={lockedMonths.includes(e.entryDate.slice(0, 7))} compact />
                        </div>
                      </Td>
                      <Td className="align-top"><Categories entry={e} /></Td>
                      <Td className="align-top text-ink-700"><span className="block min-w-28">{e.accountName}</span></Td>
                      <Td className={cx("whitespace-nowrap text-right align-top font-display text-base font-bold", e.status === "Voided" ? "text-ink-500 line-through" : "text-ink-900")}><Amount value={e.amount} /></Td>
                      <Td className="whitespace-nowrap [&>span]:text-xs [&>button]:px-0 [&>button]:text-xs"><ReceiptButton entry={e} onOpen={() => setViewing(e)} /></Td>
                      <Td className="align-top">
                        <span className="flex flex-wrap items-center justify-end gap-1">
                          <RowTools entry={e} canCorrect={canCorrect} canVoid={canVoid} canAct={(canCorrect || canVoid) && e.status === "Active" && e.invoiceId == null && e.billId == null && e.advanceWorkerId == null && !e.isSalary && !lockedMonths.includes(e.entryDate.slice(0, 7))} onCorrect={() => setCorrecting(e)} onVoid={() => setVoiding(e)} />
                          {canReview && e.status === "Pending" && <ReviewActions entry={e} busy={approving === e.id} onApprove={() => void approve(e)} onReject={() => setRejecting(e)} />}
                        </span>
                      </Td>
                    </TRow>
                  ))}
                </tbody>
              </Table>
            </TableScroll>
          </Card>
        </Arrive>
      ) : (
        <ul className={desktop ? "grid gap-3 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" : "space-y-3"}>
          {result.items.map((e, index) => (
            <Arrive as="li" order={index} key={e.id}>
              <article aria-label={`${e.party} ${e.entryNo}`} className={cx("rounded-card border border-line p-4 shadow-card", e.status === "Voided" ? "bg-ink-50" : "bg-white")}>
                {/* 1. who and how much lead; 2. when; 3. notes, account and reference are quiet; 4. actions are quietest */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button type="button" aria-label={`View details for ${e.entryNo}`} onClick={() => setDetails(e)} className={cx("min-h-11 break-words text-start text-[15px] font-semibold leading-snug underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand-500", e.status === "Voided" ? "text-ink-500 line-through" : "text-ink-900")}>{e.party}</button>
                    <p className="mt-0.5 text-[13px] text-ink-500"><span className="tabular-nums">{formatDay(e.entryDate)}</span> · <span className="font-mono">{e.entryNo}</span></p>
                  </div>
                  <p className={cx("shrink-0 text-right", e.status === "Voided" && "line-through")}>
                    <span className="mr-1 text-xs font-medium text-ink-500">AED</span>
                    <span className={cx("font-display text-xl font-bold tabular-nums", e.status === "Voided" ? "text-ink-500" : "text-ink-900")}>{formatMoney(e.amount)}</span>
                  </p>
                </div>
                {e.notes && <p className="mt-2 line-clamp-2 text-[13px] leading-snug text-ink-600">{e.notes}</p>}
                <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13px] text-ink-600">
                  <Categories entry={e} />
                  <span>{e.accountName}</span>
                  {e.reference && <span className="font-mono text-ink-500">Ref {e.reference}</span>}
                </div>
                <div className="mt-1 empty:hidden"><EntryMeta entry={e} locked={lockedMonths.includes(e.entryDate.slice(0, 7))} compact /></div>
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-1.5">
                  <ReceiptButton entry={e} onOpen={() => setViewing(e)} />
                  {e.status !== "Pending" && <Link to={`/finance/vouchers?entryId=${e.id}`} aria-label={`Voucher for ${e.entryNo}`} className={buttonClass("ghost", "sm", "text-ink-600")}><Printer aria-hidden="true" size={16} /> Voucher</Link>}
                  {(canCorrect || canVoid) && e.status === "Active" && e.invoiceId == null && e.billId == null && e.advanceWorkerId == null && !e.isSalary && !lockedMonths.includes(e.entryDate.slice(0, 7)) && <EntryActions entry={e} canCorrect={canCorrect} canVoid={canVoid} onCorrect={() => setCorrecting(e)} onVoid={() => setVoiding(e)} />}
                  {canReview && e.status === "Pending" && <ReviewActions entry={e} busy={approving === e.id} onApprove={() => void approve(e)} onReject={() => setRejecting(e)} />}
                </div>
              </article>
            </Arrive>
          ))}
        </ul>
      ))}
      {result && matchingCount > 0 && <nav aria-label={income ? "Income pagination" : "Expense pagination"} className="flex flex-wrap items-center justify-between gap-3 text-sm text-ink-600">
        <p aria-live="polite">Showing {(page - 1) * 50 + 1}–{Math.min((page - 1) * 50 + result.items.length, matchingCount)} of {matchingCount} · {view === "pending" ? "Needs approval" : view === "voided" ? "Voided" : "All"}</p>
        <div className="flex items-center gap-2"><Button size="sm" variant="secondary" icon={ChevronLeft} aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</Button><span className="text-xs tabular-nums">{page} / {pages}</span><Button size="sm" variant="secondary" icon={ChevronRight} aria-label="Next page" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Next</Button></div>
      </nav>}
      {result?.truncated && <p className="text-sm text-ink-600">Showing the newest 500. Narrow the period or filters to see the rest. The total above covers every match.</p>}

      {adding && lists && (
        <EntryDialog
          kind={kind}
          accounts={activeAccounts}
          categories={activeCategories}
          variant={variant}
          onClose={() => setAdding(false)}
          onSavedAndContinue={() => load()}
          onCategoryCreated={addCategory}
          onSaved={(entry) => {
            setAdding(false);
            notify.success(`${entry.entryNo}: AED ${formatMoney(entry.amount)} ${income ? "received from" : "paid to"} ${entry.party} was recorded.`, voucherFor(entry));
            load();
          }}
        />
      )}
      {correcting && lists && (
        <EntryDialog
          kind={kind}
          entry={correcting}
          accounts={activeAccounts}
          categories={lists.categories.filter((c) => c.isActive || c.id === correcting.categoryId)}
          variant={variant}
          onClose={() => setCorrecting(null)}
          onCategoryCreated={addCategory}
          onSaved={(entry) => {
            setCorrecting(null);
            notify.success(`${correcting.entryNo} was voided and replaced by ${entry.entryNo}.`, voucherFor(entry));
            load();
          }}
        />
      )}
      {voiding && (
        <VoidDialog
          title={`Void ${voiding.entryNo}?`}
          message={`AED ${formatMoney(voiding.amount)} ${income ? "from" : "to"} ${voiding.party} will no longer count in balances or totals. The record stays, with who voided it and why.`}
          confirmLabel="Void"
          variant={variant}
          onClose={() => setVoiding(null)}
          onConfirm={async (reason) => {
            await voidFinEntry(kind, voiding.id, reason);
            notify.success(`${voiding.entryNo} was voided.`);
            setVoiding(null);
            load();
          }}
        />
      )}
      {importing && (
        <ImportDialog
          kind={kind}
          variant={variant}
          onClose={() => setImporting(false)}
          onImported={(count) => {
            setImporting(false);
            notify.success(`${count} ${income ? "income" : "expense"}${count === 1 ? "" : "s"} imported. They have no receipt yet.`);
            load();
          }}
        />
      )}
      {rejecting && (
        <VoidDialog
          title={`Reject ${rejecting.entryNo}?`}
          message={`AED ${formatMoney(rejecting.amount)} to ${rejecting.party}, entered by ${rejecting.createdBy}, will not be counted. They will see your reason.`}
          confirmLabel="Reject"
          variant={variant}
          onClose={() => setRejecting(null)}
          onConfirm={async (reason) => {
            await rejectFinExpense(rejecting.id, reason);
            notify.success(`${rejecting.entryNo} was rejected.`);
            setRejecting(null);
            load();
          }}
        />
      )}
      {viewing && <ReceiptDialog title={`${income ? "Attachment" : "Receipt"} · ${viewing.party}`} files={viewing.attachments} variant={variant} onClose={() => setViewing(null)} />}
      {details && <EntryDetails entry={details} onUpdated={canCorrect ? (updated) => { setDetails(updated); load(); } : undefined} compact={!desktop} onClose={() => setDetails(null)} onReceipt={() => { setViewing(details); setDetails(null); }} />}
    </section>
  );
}
