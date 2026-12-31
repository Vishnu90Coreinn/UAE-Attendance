import { useIsDesktop } from "../../utils/useIsDesktop";
import { Dialog } from "../../components/Dialog";
import "./expenses.css";
import type { ReactNode } from "react";
import { Download, FileUp, LayoutGrid, Lock, MoreHorizontal, Plus, Search, SlidersHorizontal, TableIcon, X } from "lucide-react";
import { Button, cx, segmentClass, segmentGroupClass } from "../../ui";
import { TextField } from "../../components/TextField";
import type { FinEntryList } from "../../api/finance";
import { formatMoney } from "./financeFormat";

export type EntryView = "all" | "pending" | "voided";
export type EntryLayout = "table" | "card";
export interface FilterChip { label: string; clear: () => void }

interface Props {
  income: boolean;
  missingDocuments: boolean;
  onMissingDocuments: () => void;
  result: FinEntryList | null;
  period: string;
  preset: string;
  onPeriod: (value: "month" | "30" | "year" | "all") => void;
  view: EntryView;
  onView: (view: EntryView) => void;
  layout: EntryLayout;
  onLayout: (layout: EntryLayout) => void;
  showLayoutToggle: boolean;
  search: string;
  onSearch: (value: string) => void;
  filtersOpen: boolean;
  onFilters: () => void;
  filters: ReactNode;
  chips: FilterChip[];
  clearFilters: () => void;
  toolsOpen: boolean;
  onTools: () => void;
  canAdd: boolean;
  canImport: boolean;
  onAdd: () => void;
  onImport: () => void;
  onExport: () => void;
  exporting: boolean;
  lockedThrough?: string;
}

/** Expense workspace controls; summaries always cover the selected date range and filters, across workflow views. */
export function EntryWorkspace(p: Props) {
  const desktopFilters = useIsDesktop();
  return (
    <>
      <header className="entry-workspace-header flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink-900">{p.income ? "Income" : "Expenses"}</h1>
          <p className="entry-intro mt-1 text-sm text-ink-600">{p.income ? "Track received payments, invoice collections and supporting documents." : "Record payments, review submissions and keep supporting documents."}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" icon={MoreHorizontal} aria-expanded={p.toolsOpen} aria-controls="expense-tools" onClick={p.onTools}>More tools</Button>
          {p.canAdd && <Button size="sm" icon={Plus} onClick={p.onAdd}>{p.income ? "Add income" : "Add expense"}</Button>}
        </div>
      </header>
      {p.toolsOpen && (
        <div id="expense-tools" className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white p-2">
          <Button variant="ghost" icon={Download} disabled={!p.result?.items.length || p.exporting} onClick={p.onExport}>{p.exporting ? "Exporting…" : "Export view to CSV"}</Button>
          {p.canImport && <Button variant="ghost" icon={FileUp} onClick={p.onImport}>Import from Excel</Button>}
          <span className="px-2 text-xs text-ink-500">Export includes every match in the selected view.</span>
        </div>
      )}
      <section aria-label={p.income ? "Income summary" : "Payment summary"} className="entry-summary @container rounded-xl border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line px-4 py-2 text-xs text-ink-600">
          <span>{p.period}{p.chips.length > 0 ? " · Filters applied" : ""}</span>
          {p.lockedThrough && <span title="Entries in locked periods cannot be changed. Manage period locks in Finance setup." className="inline-flex items-center gap-1"><Lock aria-hidden="true" size={12} />Locked through {p.lockedThrough}</span>}
        </div>
        <dl className="grid grid-cols-2 divide-x divide-line @min-[600px]:grid-cols-3">
          <div className="entry-summary-primary px-4 py-3">
            <dt className="text-xs font-medium text-ink-600">{p.income ? "Total received" : "Recorded payments"}</dt>
            <dd className="mt-1 font-display text-xl font-semibold tabular-nums text-ink-900"><span className="me-1 text-xs font-medium text-ink-500">AED</span>{p.result ? formatMoney(p.result.total) : "…"}</dd>
            <dd className="entry-summary-note mt-1 hidden text-xs text-ink-500 @min-[600px]:block">{p.income ? "Recorded receipts. Excludes voided entries." : "Includes advances. Excludes pending and voided."}</dd>
          </div>
          <div className={cx("entry-summary-pending px-4 py-3", !p.income && (p.result?.pendingCount ?? 0) > 0 && "entry-summary-alert")}>
            <dt className="text-xs font-medium text-ink-600">{p.income ? "Recorded receipts" : "Awaiting approval"}</dt>
            <dd className="mt-1 font-display text-xl font-semibold tabular-nums text-ink-900">{p.income ? p.result?.count ?? "…" : <><span className="me-1 text-xs font-medium text-ink-500">AED</span>{p.result ? formatMoney(p.result.pendingTotal ?? 0) : "…"}</>}</dd>
            <dd className="entry-summary-note mt-1 text-xs text-ink-500">{p.income ? "Includes invoice collections" : <>{p.result?.pendingCount ?? 0} pending<span className="hidden @min-[600px]:inline"> · Not in recorded payments</span></>}</dd>
          </div>
          <div className={cx(!p.income && (p.result?.missingDocumentCount ?? 0) > 0 && "entry-summary-alert", "entry-summary-documents col-span-2 grid grid-cols-[1fr_auto] items-center border-t border-line px-4 py-2 @min-[600px]:col-span-1 @min-[600px]:block @min-[600px]:border-t-0 @min-[600px]:py-3")}>
            <dt className="text-xs font-medium text-ink-600">{p.income ? "Without attachments" : "Missing documents"}</dt>
            <dd className="font-display text-xl font-semibold tabular-nums text-ink-900 @min-[600px]:mt-1">{p.income ? p.result?.missingDocumentCount ?? "…" : <button type="button" className="entry-missing-link" aria-label="Filter missing documents" aria-pressed={p.missingDocuments} onClick={p.onMissingDocuments} disabled={!p.result || !p.result.missingDocumentCount}>{p.result?.missingDocumentCount ?? "…"}<span className="entry-missing-caption">Review</span></button>}</dd>
            <dd className="entry-summary-note mt-1 hidden text-xs text-ink-500 @min-[600px]:block">{p.income ? "Attachments are optional for income" : "Recorded and pending · Receipts or signed copies"}</dd>
          </div>
        </dl>
        <details className="border-t border-line px-4 py-2 text-xs text-ink-600 @min-[600px]:hidden"><summary className="cursor-pointer py-1">About these totals</summary><p className="pt-2 leading-relaxed">{p.income ? "Total received includes recorded receipts and invoice collections, excluding voided entries. Attachments are optional for income." : "Recorded payments include advances and exclude pending and voided entries. Missing documents covers recorded and pending entries without receipts or signed copies."} Totals cover the selected period and filters across all views.</p></details>
      </section>
      <div className="entry-controls space-y-3 rounded-xl border border-line bg-white p-3 sm:p-4">
        <div role="group" aria-label={p.income ? "Income views" : "Expense views"} className="entry-view-tabs flex flex-wrap gap-1 border-b border-line pb-3">
          {([{ key: "all", label: "All" }, { key: "pending", label: "Needs approval" }, { key: "voided", label: "Voided" }] as const).filter(v => !p.income || v.key !== "pending").map(v => (
            <button key={v.key} type="button" aria-label={v.label} aria-pressed={p.view === v.key} onClick={() => p.onView(v.key)} className={cx("inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium transition-colors sm:px-3 sm:text-sm", p.view === v.key ? "bg-brand-700 text-white" : "text-ink-600 hover:bg-ink-50")}>
              {v.label}<span aria-hidden="true" className={cx("entry-view-count", v.key === "pending" && "entry-view-count--pending")}>{p.result ? v.key === "pending" ? p.result.pendingCount ?? 0 : v.key === "voided" ? p.result.voidedCount ?? 0 : p.result.count + (p.result.pendingCount ?? 0) : "–"}</span>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 xl:flex xl:flex-wrap">
          <div className="relative [&_input]:pe-9 min-w-0 flex-1 basis-64">
            <TextField label="Search" hideLabel placeholder={p.income ? "Payer, number or reference" : "Payee, number or reference"} title="Also finds notes" value={p.search} onChange={e => p.onSearch(e.target.value)} />
            <Search aria-hidden="true" size={16} className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-ink-400" />
          </div>
          <Button variant="secondary" icon={SlidersHorizontal} aria-expanded={p.filtersOpen} aria-controls="expense-filters" onClick={p.onFilters}>Filters{p.chips.length > 0 ? ` (${p.chips.length})` : ""}</Button>
          {p.showLayoutToggle && (
            <div role="group" aria-label="View" className={cx(segmentGroupClass, "shrink-0")}>
              <button type="button" aria-pressed={p.layout === "table"} aria-label="Table view" title="Table view" onClick={() => p.onLayout("table")} className={cx(segmentClass(p.layout === "table"), "px-2.5!")}>
                <TableIcon aria-hidden="true" size={16} />
              </button>
              <button type="button" aria-pressed={p.layout === "card"} aria-label="Card view" title="Card view" onClick={() => p.onLayout("card")} className={cx(segmentClass(p.layout === "card"), "px-2.5!")}>
                <LayoutGrid aria-hidden="true" size={16} />
              </button>
            </div>
          )}
          <div role="group" aria-label="Period" className={cx(segmentGroupClass, "col-span-2 grid w-full grid-cols-4 xl:flex xl:w-auto")}>
            {([{ key: "month", label: "This month" }, { key: "30", label: "30 days" }, { key: "year", label: "This year" }, { key: "all", label: "All time" }] as const).map(v => (
              <button key={v.key} type="button" aria-pressed={p.preset === v.key} onClick={() => p.onPeriod(v.key)} className={cx(segmentClass(p.preset === v.key), "px-2! text-xs! sm:text-sm!")}>{v.label}</button>
            ))}
          </div>
        </div>
        {p.filtersOpen && desktopFilters && <div id="expense-filters" className="border-t border-line pt-3">{p.filters}</div>}
        {!desktopFilters && <Dialog open={p.filtersOpen} onClose={p.onFilters} title={p.income ? "Income filters" : "Expense filters"} variant="sheet" framed footer={<div className="flex justify-between gap-2"><Button variant="ghost" onClick={p.clearFilters}>Clear filters</Button><Button onClick={p.onFilters}>Show results</Button></div>}><div id="expense-filters" className="py-3">{p.filters}</div></Dialog>}
        {p.chips.length > 0 && <div aria-label="Applied filters" className="flex flex-wrap items-center gap-2">
          {p.chips.map(c => <button key={c.label} type="button" onClick={c.clear} aria-label={`Remove ${c.label} filter`} className="inline-flex min-h-9 max-w-full items-center gap-2 rounded-full bg-ink-50 px-3 text-xs text-ink-700 hover:bg-ink-100"><span className="truncate">{c.label}</span><X aria-hidden="true" size={12} className="shrink-0" /></button>)}
          <Button size="sm" variant="ghost" onClick={p.clearFilters}>Clear filters</Button>
        </div>}
      </div>
    </>
  );
}
