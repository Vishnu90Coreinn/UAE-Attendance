import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, FileCheck2, MoreHorizontal, Paperclip, Plus, Printer, Search, SlidersHorizontal, X } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { listFinAccounts, listFinCheques, type FinAccount, type FinCheque, type FinChequeDirection, type FinChequeFilter, type FinChequeList, type FinChequeStatus } from "../../api/finance";
import { ApiError } from "../../api/client";
import { useAuth } from "../../contexts/AuthContext";
import { can } from "../../permissions";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { useUrlSearch } from "../../utils/useUrlSearch";
import { Arrive, Button, Card, EmptyState, IconButton, LoadingState, Select, StatusBadge, Table, TableScroll, THead, Th, TRow, Td, cx, notify } from "../../ui";
import { TextField } from "../../components/TextField";
import { LoadError } from "../workers/WorkersFeedback";
import { ChequeDialog } from "./ChequeDialog";
import { ChequeDetails } from "./ChequeDetails";
import { ChequeStatusDialog, STATUS_ACTIONS } from "./ChequeStatusDialog";
import { CHEQUE_TONES } from "./chequePresentation";
import { formatDay, formatMoney } from "./financeFormat";

type Load = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; filter: FinChequeFilter; list: FinChequeList; accounts: FinAccount[] };
const STATUSES: FinChequeStatus[] = ["Issued", "Delivered", "Received", "Deposited", "Cleared", "Bounced", "Cancelled"];

function failure(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}

function ChequeDue({ cheque: c }: { cheque: FinCheque }) {
  return <div className="space-y-1">
    <p className={cx("text-[13px] tabular-nums", c.isOverdue ? "font-semibold text-danger" : "text-ink-700")}>{c.isOverdue ? "Overdue since " : "Due "}{formatDay(c.dueDate)}</p>
    {c.isPostDated && c.isOpen && !c.isOverdue && <span className="inline-block rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800">Post-dated</span>}
  </div>;
}

function ChequeTools({ cheque: c, canEdit, canMove, onDetails, onStatus }: { cheque: FinCheque; canEdit: boolean; canMove: boolean; onDetails: () => void; onStatus: (status: FinChequeStatus) => void }) {
  const next = canMove && c.isOpen ? c.nextStatuses.find(s => !STATUS_ACTIONS[s].danger) : undefined;
  return <div className="flex flex-wrap items-center justify-end gap-1">
    {next && <Button size="sm" variant="secondary" onClick={() => onStatus(next)} aria-label={`${STATUS_ACTIONS[next].label}: cheque ${c.serial}`}>{STATUS_ACTIONS[next].label.replace("Mark as ", "Mark ")}</Button>}
    <Link to={`/finance/vouchers?chequeId=${c.id}`} aria-label={`Voucher for cheque ${c.serial}`} title="Voucher" className="inline-flex size-11 items-center justify-center rounded-lg text-ink-600 hover:bg-ink-50 focus-visible:outline-2 focus-visible:outline-brand-500 md:size-9"><Printer aria-hidden="true" size={16} /></Link>
    {(canEdit || canMove) && c.isOpen && <IconButton icon={MoreHorizontal} label={`Manage cheque ${c.serial}`} onClick={onDetails} />}
  </div>;
}

/** Cheque commitments and collections, with status transitions supplied by the server. */
export function ChequesPage() {
  const { user } = useAuth();
  const canAdd = can(user, "finance.cheques.add");
  const canEdit = can(user, "finance.cheques.edit");
  const canMove = can(user, "finance.cheques.status");
  const navigate = useNavigate();
  const desktop = useIsDesktop(1366);
  const variant = desktop ? "center" : "sheet";
  const [direction, setDirection] = useState<"" | FinChequeDirection>("");
  const [view, setView] = useState<"open" | "all">("all");
  const [status, setStatus] = useState<"" | FinChequeStatus>("");
  const [account, setAccount] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [editing, setEditing] = useState<FinCheque | "new" | null>(null);
  const [details, setDetails] = useState<FinCheque | null>(null);
  const [moving, setMoving] = useState<{ cheque: FinCheque; status: FinChequeStatus } | null>(null);
  const latest = useRef(0);

  useUrlSearch(q => { setSearch(q); setQuery(q); setView("all"); setDirection(""); setStatus(""); setAccount(""); setFrom(""); setTo(""); setPage(1); });
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const filter = useMemo<FinChequeFilter>(() => ({
    direction: direction || undefined, status: status || undefined, openOnly: view === "open",
    accountId: account ? Number(account) : undefined, from: from || undefined, to: to || undefined,
    q: query.trim() || undefined, page, pageSize: 50,
  }), [direction, status, view, account, from, to, query, page]);

  useEffect(() => setPage(1), [direction, status, view, account, from, to, query]);
  const refresh = useCallback(async () => {
    const request = ++latest.current;
    try {
      const [list, accounts] = await Promise.all([
        listFinCheques(filter),
        canAdd || canEdit ? listFinAccounts() : Promise.resolve([] as FinAccount[]),
      ]);
      if (request === latest.current) setLoad({ status: "ready", filter, list, accounts });
    } catch (error) {
      if (request === latest.current) setLoad({ status: "error", message: failure(error) });
    }
  }, [canAdd, canEdit, filter]);
  useEffect(() => {
    void refresh();
    return () => { latest.current++; };
  }, [refresh]);

  const ready = load.status === "ready" && load.filter === filter ? load : null;
  const accounts = load.status === "ready" ? load.accounts : [];
  const hasBank = accounts.some(a => a.kind === "Bank" && a.isActive);
  const pages = Math.max(1, Math.ceil((ready?.list.count ?? 0) / 50));
  useEffect(() => { if (ready && page > pages) setPage(pages); }, [ready, page, pages]);

  const chips = [
    ...(direction ? [{ label: `Type: ${direction}`, clear: () => setDirection("") }] : []),
    ...(status ? [{ label: `Status: ${status}`, clear: () => setStatus("") }] : []),
    ...(account ? [{ label: `Account: ${accounts.find(a => a.id === Number(account))?.name ?? account}`, clear: () => setAccount("") }] : []),
    ...(from ? [{ label: `Due from: ${formatDay(from)}`, clear: () => setFrom("") }] : []),
    ...(to ? [{ label: `Due to: ${formatDay(to)}`, clear: () => setTo("") }] : []),
    ...(query.trim() ? [{ label: `Search: ${query.trim()}`, clear: () => { setSearch(""); setQuery(""); } }] : []),
  ];
  function clearFilters() { setDirection(""); setStatus(""); setAccount(""); setFrom(""); setTo(""); setSearch(""); setQuery(""); setPage(1); }
  function move(cheque: FinCheque, next: FinChequeStatus) { setDetails(null); setMoving({ cheque, status: next }); }
  function edit(cheque: FinCheque) { setDetails(null); setEditing(cheque); }
  const tools = (c: FinCheque) => <ChequeTools cheque={c} canEdit={canEdit} canMove={canMove} onDetails={() => setDetails(c)} onStatus={s => move(c, s)} />;
  const party = (c: FinCheque) => <button type="button" aria-label={`View details for cheque ${c.serial}`} onClick={() => setDetails(c)} className="min-h-9 break-words text-start text-sm font-semibold text-ink-900 underline-offset-4 hover:text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-brand-500">{c.partyName}{c.files && c.files.length > 0 && <Paperclip aria-label={`${c.files.length} file${c.files.length === 1 ? "" : "s"} attached`} role="img" size={13} className="ms-1.5 inline text-ink-500" />}</button>;
  const amount = (c: FinCheque) => <span className={cx("whitespace-nowrap font-display text-base font-semibold tabular-nums", c.status === "Cancelled" ? "text-ink-500 line-through" : "text-ink-900")}><span className="me-1 text-xs font-medium text-ink-500">AED</span>{formatMoney(c.amount)}</span>;

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="font-display text-2xl font-bold tracking-tight text-ink-900">Cheques</h1><p className="mt-1 text-sm text-ink-600">Track issued and received cheques, due dates and clearing.</p></div>
        {canAdd && <Button icon={Plus} disabled={!ready || !hasBank} onClick={() => setEditing("new")}>Add cheque</Button>}
      </header>
      {canAdd && ready && !hasBank && <p className="rounded-lg bg-amber-50 px-3 py-3 text-sm text-amber-900">Add an active bank account before recording a cheque. <Link to="/finance/accounts" className="font-medium underline">Open Accounts</Link></p>}

      <section aria-label="Cheque summary" className="@container rounded-xl border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2 text-xs text-ink-500"><span>{from || to ? `Cheque dates: ${from ? formatDay(from) : "Any"} – ${to ? formatDay(to) : "Any"}` : "All cheque dates"} · {chips.length ? "Filters applied" : "Current view"}</span><span>Open amounts are commitments, not balances</span></div>
        <dl className="grid grid-cols-2 divide-x divide-line @min-[600px]:grid-cols-3">
          <div className="min-w-0 px-4 py-3"><dt className="text-xs font-medium text-ink-600">Committed</dt><dd className="mt-1 font-display text-xl font-semibold tabular-nums text-ink-900"><span className="me-1 text-xs font-medium text-ink-500">AED</span>{ready ? formatMoney(ready.list.openIssued) : "…"}</dd><dd className="mt-1 text-xs text-ink-500">Open issued cheques</dd></div>
          <div className="min-w-0 px-4 py-3"><dt className="text-xs font-medium text-ink-600">Expected</dt><dd className="mt-1 font-display text-xl font-semibold tabular-nums text-ink-900"><span className="me-1 text-xs font-medium text-ink-500">AED</span>{ready ? formatMoney(ready.list.openReceived) : "…"}</dd><dd className="mt-1 text-xs text-ink-500">Open received cheques</dd></div>
          <div className="col-span-2 grid grid-cols-[1fr_auto] items-center border-t border-line px-4 py-2 @min-[600px]:col-span-1 @min-[600px]:block @min-[600px]:border-t-0 @min-[600px]:py-3"><dt className="text-xs font-medium text-ink-600">Overdue</dt><dd className={cx("font-display text-xl font-semibold tabular-nums @min-[600px]:mt-1", (ready?.list.overdueCount ?? 0) > 0 ? "text-danger" : "text-ink-900")}>{ready?.list.overdueCount ?? "…"}</dd><dd className="mt-1 hidden text-xs text-ink-500 @min-[600px]:block">Open cheques past their cheque date</dd></div>
        </dl>
      </section>

      <div className="space-y-3 rounded-xl border border-line bg-white p-3 sm:p-4">
        <div role="group" aria-label="Cheque views" className="flex gap-1 border-b border-line pb-3">{(["all", "open"] as const).map(v => <button key={v} type="button" aria-pressed={view === v} onClick={() => { setView(v); setPage(1); }} className={cx("min-h-11 rounded-lg px-3 text-sm font-medium", view === v ? "bg-brand-700 text-white" : "text-ink-600 hover:bg-ink-50")}>{v === "all" ? "All" : "Open"}</button>)}</div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 xl:flex xl:flex-wrap xl:items-end">
          <div className="relative [&_input]:pe-9 min-w-0 flex-1 basis-64"><TextField label="Search" hideLabel value={search} onChange={e => setSearch(e.target.value)} placeholder="Search number, name or notes" autoComplete="off" /><Search aria-hidden="true" size={16} className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-ink-400" /></div>
          <Button variant="secondary" icon={SlidersHorizontal} aria-expanded={filtersOpen} aria-controls="cheque-filters" onClick={() => setFiltersOpen(v => !v)}>Filters{chips.length ? ` (${chips.length})` : ""}</Button>
          <div className="col-span-2 min-w-0 xl:w-52"><Select label="Type" hideLabel value={direction} onChange={e => setDirection(e.target.value as "" | FinChequeDirection)}><option value="">Issued and received</option><option value="Issued">Issued by us</option><option value="Received">Received by us</option></Select></div>
        </div>
        {filtersOpen && <div id="cheque-filters" className="grid gap-3 border-t border-line pt-3 sm:grid-cols-2 xl:grid-cols-4">
          <Select label="Status" value={status} onChange={e => setStatus(e.target.value as "" | FinChequeStatus)}><option value="">All statuses</option>{STATUSES.map(s => <option key={s} value={s}>{s}</option>)}</Select>
          {accounts.length > 0 && <Select label="Account" value={account} onChange={e => setAccount(e.target.value)}><option value="">All accounts</option>{accounts.filter(a => a.kind === "Bank").map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>}
          <TextField label="Cheque date from" type="date" value={from} onChange={e => setFrom(e.target.value)} /><TextField label="Cheque date to" type="date" value={to} onChange={e => setTo(e.target.value)} />
        </div>}
        {chips.length > 0 && <div aria-label="Applied filters" className="flex flex-wrap gap-2">{chips.map(c => <button key={c.label} type="button" onClick={c.clear} aria-label={`Remove ${c.label} filter`} className="inline-flex min-h-9 max-w-full items-center gap-2 rounded-full bg-ink-50 px-3 text-xs text-ink-700"><span className="truncate">{c.label}</span><X aria-hidden="true" size={12} className="shrink-0" /></button>)}<Button size="sm" variant="ghost" onClick={clearFilters}>Clear filters</Button></div>}
      </div>

      {load.status === "error" ? <LoadError message={load.message} onRetry={() => { setLoad({ status: "loading" }); void refresh(); }} /> : !ready ? <LoadingState label="Loading cheques..." /> : ready.list.items.length === 0 ? <Card><EmptyState icon={FileCheck2} title={chips.length ? "No cheques match" : view === "open" ? "No open cheques" : "No cheques yet"} description={chips.length ? "Try another view or clear the filters." : "Record issued and received cheques to track their due dates and clearing."} action={canAdd && hasBank && !chips.length ? <Button icon={Plus} onClick={() => setEditing("new")}>Add a cheque</Button> : undefined} /></Card> : desktop ? (
        <Card><TableScroll><Table className="[&_tbody_td]:py-2.5 [&_tbody_td]:align-middle"><THead><tr><Th>Cheque date</Th><Th>Cheque / party</Th><Th>Account</Th><Th align="right">Amount</Th><Th>Status</Th><Th align="right">Actions</Th></tr></THead><tbody>
          {ready.list.items.map(c => <TRow key={c.id}><Td className="min-w-32"><ChequeDue cheque={c} /></Td><Td className="min-w-48 max-w-xs">{party(c)}<p className="text-xs text-ink-500"><span className="font-mono">#{c.serial}</span> · {c.direction}</p>{c.entryNo && <p className="mt-1 font-mono text-xs text-ink-500">{c.entryNo}</p>}</Td><Td className="max-w-48 text-[13px]">{c.accountName}</Td><Td numeric>{amount(c)}</Td><Td><StatusBadge tone={CHEQUE_TONES[c.status]} variant="soft">{c.status}</StatusBadge></Td><Td>{tools(c)}</Td></TRow>)}
        </tbody></Table></TableScroll></Card>
      ) : (
        <ul className="space-y-3">{ready.list.items.map((c, i) => <Arrive as="li" key={c.id} order={i}><article aria-label={`Cheque ${c.serial}`} className="rounded-xl border border-line bg-white p-4">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0">{party(c)}<p className="mt-0.5 text-xs text-ink-500"><span className="font-mono">#{c.serial}</span> · {c.direction}</p></div><div className="shrink-0 pt-1 text-right">{amount(c)}</div></div>
          <div className="mt-2 flex flex-wrap items-center gap-2"><StatusBadge tone={CHEQUE_TONES[c.status]} variant="soft">{c.status}</StatusBadge><ChequeDue cheque={c} /></div>
          <p className="mt-3 text-[13px] text-ink-600">{c.accountName}{c.entryNo && <span className="ms-2 font-mono text-xs text-ink-500">{c.entryNo}</span>}</p>
          {c.statusNote && <p className="mt-1 line-clamp-1 text-xs text-ink-500">{c.statusNote}</p>}
          <div className="mt-3 border-t border-line pt-2">{tools(c)}</div>
        </article></Arrive>)}</ul>
      )}
      {ready && ready.list.count > 0 && <nav aria-label="Cheque pagination" className="flex flex-wrap items-center justify-between gap-3 text-sm text-ink-600"><p aria-live="polite">Showing {(page - 1) * 50 + 1}–{Math.min((page - 1) * 50 + ready.list.items.length, ready.list.count)} of {ready.list.count} · Earliest cheque date first</p><div className="flex items-center gap-2"><Button size="sm" variant="secondary" icon={ChevronLeft} aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</Button><span className="text-xs tabular-nums">{page} / {pages}</span><Button size="sm" variant="secondary" icon={ChevronRight} aria-label="Next page" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Next</Button></div></nav>}

      {details && <ChequeDetails cheque={details} compact={!desktop} canEdit={canEdit} canMove={canMove} onClose={() => setDetails(null)} onEdit={() => edit(details)} onStatus={s => move(details, s)} />}
      {editing && <ChequeDialog cheque={editing === "new" ? null : editing} direction={direction || "Issued"} accounts={accounts} variant={variant} onClose={() => setEditing(null)} onSaved={(saved, text) => { setEditing(null); notify.success(text, { label: "Print voucher", onClick: () => navigate(`/finance/vouchers?chequeId=${saved.id}`) }); void refresh(); }} />}
      {moving && <ChequeStatusDialog cheque={moving.cheque} status={moving.status} variant={variant} onClose={() => setMoving(null)} onDone={(_, text) => { setMoving(null); notify.success(text); void refresh(); }} />}
    </section>
  );
}
