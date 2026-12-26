import { useCallback, useEffect, useState } from "react";
import { clearNewParam, hasNewParam } from "../../utils/startParam";
import { AlertTriangle, Banknote, Download, FilePlus2, FileText, Hourglass, Loader2, Users, X } from "lucide-react";
import {
  deleteInvoice, duplicateInvoice, getInvoice, getInvoicePdf, getInvoicesCsv, listInvoiceClients, listInvoices,
  type Invoice, type InvoiceClient, type InvoiceFilters, type InvoiceStatusFilter, type InvoiceSummary,
} from "../../api/invoices";
import { useSearchParams } from "react-router-dom";
import { useInnerCrumb } from "../../components/InnerCrumb";
import { useAuth } from "../../contexts/AuthContext";
import { useInnerView } from "../../utils/useInnerView";
import { can } from "../../permissions";
import { Arrive, LoadingState, Mark, notify, Button, Card, Pager, SortTh, usePaging, useSort, EmptyState, PageHeader, Select, StatCard, Table, TableScroll, THead, TRow, Td } from "../../ui";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { LoadError } from "../workers/WorkersFeedback";
import { ClientsDialog } from "./ClientsDialog";
import { downloadFile } from "./download";
import { InvoiceEditor } from "./InvoiceEditor";
import { InvoiceRowActions, type InvoiceAction } from "./InvoiceRowActions";
import { formatMoney } from "./invoiceMath";
import { errorMessage, formatDate, InvoiceStatusBadges, todayInDubai } from "./invoiceUi";
import { CancelDialog, InvoiceView, IssueDialog, PaymentDialog } from "./InvoiceView";
import "./invoice.css";

type Mode = { kind: "list" } | { kind: "new" } | { kind: "edit"; invoice: Invoice };
/** A step started from a row, which has its own small dialog. */
type Asking = { kind: "payment" | "issue" | "cancel" | "delete"; row: InvoiceSummary };

const STATUS_OPTIONS: { value: InvoiceStatusFilter | ""; label: string }[] = [
  { value: "", label: "All statuses" },
  { value: "Draft", label: "Draft" },
  { value: "Issued", label: "Issued (unpaid)" },
  { value: "PartPaid", label: "Part-paid" },
  { value: "Credited", label: "Credited" },
  { value: "Paid", label: "Paid" },
  { value: "Overdue", label: "Overdue" },
  { value: "Cancelled", label: "Cancelled" },
];

const rangeButton =
  "min-h-9 rounded-lg border border-ink-300 bg-white px-3 font-medium text-ink-700 hover:bg-ink-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500";

/** First and last day of this month (offset 0) or an earlier one, in company time, as YYYY-MM-DD. */
function monthRange(offset: number): { from: string; to: string } {
  const [year, month] = todayInDubai().split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1 + offset, 1));
  const last = new Date(Date.UTC(year, month + offset, 0));
  return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
}

/** Tax invoices: Managers and the Administrator create and issue them; HR can read, print and download. */
export function InvoicesPage() {
  const { user } = useAuth();
  const rights = {
    create: can(user, "invoices.create"), edit: can(user, "invoices.edit"), issue: can(user, "invoices.issue"),
    remove: can(user, "invoices.delete"), cancel: can(user, "invoices.cancel"), removePayment: can(user, "invoices.payment.remove"),
    download: can(user, "invoices.export"),
  };
  const canWrite = rights.create;
  const canPay = can(user, "invoices.payment.add");   // HR, the accountant, records payments but does not write invoices
  // The editor lives in the address (?invoice=new or ?invoice=<id>), so the browser's Back button returns to the list.
  const [invoiceView, openInvoiceView, closeInvoiceView] = useInnerView("invoice");
  const [, setParams] = useSearchParams();
  const [editing, setEditing] = useState<Invoice | null>(null);
  const editId = invoiceView && invoiceView !== "new" ? Number(invoiceView) || null : null;
  const mode: Mode = invoiceView === "new" && canWrite ? { kind: "new" }
    : editId && editing?.id === editId ? { kind: "edit", invoice: editing } : { kind: "list" };
  useEffect(() => {
    // The dashboard's "New invoice" arrives as ?new=1: open the editor in its place.
    if (!hasNewParam()) return;
    if (!canWrite) { clearNewParam(); return; }
    setParams((p) => { const next = new URLSearchParams(p); next.delete("new"); next.set("invoice", "new"); return next; }, { replace: true });
  }, [canWrite, setParams]);
  useEffect(() => {
    if (!editId || editing?.id === editId) return;
    let cancelled = false;
    getInvoice(editId).then((found) => { if (!cancelled) setEditing(found); })
      .catch((e: unknown) => { if (!cancelled) { notify.error(errorMessage(e)); closeInvoiceView(); } });
    return () => { cancelled = true; };
  }, [editId, editing?.id, closeInvoiceView]);
  useInnerCrumb(mode.kind === "new" ? "New tax invoice" : editId ? `Edit ${editing?.number ?? "draft invoice"}` : null, closeInvoiceView);
  // "?q=INV-…" is how the top bar opens the list on one invoice.
  const [filters, setFilters] = useState<InvoiceFilters>(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    return q ? { q } : {};
  });
  const [rows, setRows] = useState<InvoiceSummary[] | null>(null);
  const [clients, setClients] = useState<InvoiceClient[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [clientsOpen, setClientsOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [previewing, setPreviewing] = useState<Invoice | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [downloading, setDownloading] = useState<number | null>(null);
  const desktop = useIsDesktop();
  const activeFilters = Object.values(filters).filter((v) => v !== undefined && v !== "").length;

  const load = useCallback(async () => {
    setError(null);
    try {
      setRows(await listInvoices(filters));
    } catch (e) {
      setRows(null);
      setError(errorMessage(e));
    }
  }, [filters]);

  useEffect(() => {
    if (mode.kind === "list") void load();
  }, [mode.kind, load]);

  const loadClients = useCallback(() => {
    listInvoiceClients(true).then(setClients).catch(() => undefined);
  }, []);
  useEffect(loadClients, [loadClients]);

  async function open(id: number) {
    try {
      setPreviewing(await getInvoice(id));
    } catch (e) {
      notify.error(errorMessage(e));
    }
  }

  async function downloadPdf(row: InvoiceSummary) {
    setDownloading(row.id);
    try {
      downloadFile(await getInvoicePdf(row.id), `${row.number ?? `Draft-${row.id}`}.pdf`);
    } catch (e) {
      notify.error(errorMessage(e));
    } finally {
      setDownloading(null);
    }
  }

  async function act(action: InvoiceAction, row: InvoiceSummary) {
    if (action === "preview") return open(row.id);
    if (action === "download") return downloadPdf(row);
    if (action === "payment" || action === "issue" || action === "cancel" || action === "delete") return setAsking({ kind: action, row });
    try {
      if (action === "edit") { setEditing(await getInvoice(row.id)); openInvoiceView(String(row.id)); }
      else {
        setPreviewing(await duplicateInvoice(row.id));
        notify.success("Copied to a new draft.");
        void load();
      }
    } catch (e) {
      notify.error(errorMessage(e));
    }
  }

  /** A row's dialog finished: say so and bring the list up to date. */
  function done(message: string) {
    setAsking(null);
    notify.success(message);
    void load();
  }

  async function removeDraft(row: InvoiceSummary) {
    setDeleting(true);
    try {
      await deleteInvoice(row.id);
      done("Draft deleted.");
    } catch (e) {
      setAsking(null);
      notify.error(errorMessage(e));
    } finally {
      setDeleting(false);
    }
  }

  async function exportCsv() {
    setExporting(true);
    try {
      downloadFile(await getInvoicesCsv(filters), "Invoices.csv");
    } catch (e) {
      notify.error(errorMessage(e));
    } finally {
      setExporting(false);
    }
  }

  // Figures describe the invoices in view, so they follow the filters.
  const live = (rows ?? []).filter((r) => r.displayStatus !== "Draft" && r.displayStatus !== "Cancelled");
  const invoiced = live.reduce((sum, r) => sum + r.total, 0);
  const collected = live.reduce((sum, r) => sum + r.amountPaid, 0);
  const outstanding = live.reduce((sum, r) => sum + r.balanceDue, 0);
  const overdueRows = live.filter((r) => r.isOverdue);
  const overdueAmount = overdueRows.reduce((sum, r) => sum + r.balanceDue, 0);

  // Past-due invoices first; sorting a column still overrides this.
  const overdueFirst = [...(rows ?? [])].sort((a, b) => Number(b.isOverdue) - Number(a.isOverdue));
  const { sorted, sort, toggle } = useSort(overdueFirst, {
    number: (r) => r.number,
    client: (r) => r.clientName,
    date: (r) => r.invoiceDate,
    due: (r) => r.dueDate,
    total: (r) => r.total,
    balance: (r) => r.balanceDue,
    status: (r) => r.displayStatus,
  });
  const paging = usePaging(sorted);
  const thClass = "border-b border-line px-4 py-3 font-semibold md:px-2.5";
  const rowActions = (r: InvoiceSummary) => <InvoiceRowActions row={r} canWrite={canWrite} rights={rights} canPay={canPay} downloading={downloading === r.id} onAction={(action, row) => void act(action, row)} />;

  if (editId && mode.kind === "list") return <LoadingState label="Opening the invoice..." />;

  if (mode.kind === "new" || mode.kind === "edit") {
    return (
      <Arrive key={mode.kind}>
        <section>
          <PageHeader title={mode.kind === "new" ? "New tax invoice" : "Edit draft invoice"} />
          <InvoiceEditor
            invoice={mode.kind === "edit" ? mode.invoice : undefined}
            onSaved={(invoice) => {
              loadClients();   // a name typed on the invoice has just joined the list
              notify.success("Invoice saved.");
              setPreviewing(invoice);
              closeInvoiceView();
            }}
            onCancel={() => {
              if (mode.kind === "edit") setPreviewing(mode.invoice);
              closeInvoiceView();
            }}
          />
        </section>
      </Arrive>
    );
  }

  return (
    <section>
      <PageHeader
        title="Tax Invoices"
        description="Create, issue and track UAE tax invoices."
        actions={
          <>
            <Button variant="secondary" icon={Users} onClick={() => setClientsOpen(true)}>Clients</Button>
            {rights.download && <Button variant="secondary" icon={exporting ? Loader2 : Download} disabled={exporting} onClick={exportCsv}>Export CSV</Button>}
            {canWrite && <Button icon={FilePlus2} onClick={() => openInvoiceView("new")}>New invoice</Button>}
          </>
        }
      />

      {rows && rows.length > 0 && (
        <Arrive className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard compact label="Invoiced (AED)" value={<Mark value={invoiced}>{formatMoney(invoiced)}</Mark>} icon={FileText} note={`${live.length} issued invoice${live.length === 1 ? "" : "s"}`} onClick={() => setFilters({ ...filters, status: undefined })} />
          <StatCard compact label="Collected (AED)" value={<Mark value={collected}>{formatMoney(collected)}</Mark>} icon={Banknote} tone="success" note={invoiced > 0 ? `${Math.round((collected / invoiced) * 100)}% of invoiced` : undefined} onClick={() => setFilters({ ...filters, status: "Paid" })} />
          <StatCard compact label="Outstanding (AED)" value={<Mark value={outstanding}>{formatMoney(outstanding)}</Mark>} icon={Hourglass} tone="warning" onClick={() => setFilters({ ...filters, status: "Issued" })} />
          <StatCard compact label="Past due (AED)" value={<Mark value={overdueAmount}>{formatMoney(overdueAmount)}</Mark>} icon={AlertTriangle} tone="danger" note={`${overdueRows.length} invoice${overdueRows.length === 1 ? "" : "s"}`} onClick={() => setFilters({ ...filters, status: "Overdue" })} />
        </Arrive>
      )}

      <Card className="mb-3 p-3 md:px-4">
        <button
          type="button"
          className="flex min-h-11 w-full items-center justify-between text-sm font-semibold text-ink-800 sm:hidden"
          aria-expanded={filtersOpen}
          aria-controls="invoice-filters"
          onClick={() => setFiltersOpen((v) => !v)}
        >
          <span>Filters{activeFilters > 0 ? ` (${activeFilters} active)` : ""}</span>
          <span aria-hidden="true">{filtersOpen ? "Hide" : "Show"}</span>
        </button>
        <form id="invoice-filters" role="search" aria-label="Filter invoices" className={`mt-3 gap-3 sm:mt-0 sm:grid sm:grid-cols-2 sm:gap-y-2 lg:grid-cols-4 xl:grid-cols-6 md:[&_label]:text-xs md:[&_label]:text-ink-600 md:[&_input]:min-h-9 md:[&_select]:min-h-9 md:[&_input]:py-0 ${filtersOpen ? "grid" : "hidden"}`} onSubmit={(e) => e.preventDefault()}>
          <div className="sm:col-span-2">
            <TextField label="Search" placeholder="Number, client, project or LPO" value={filters.q ?? ""} onChange={(e) => setFilters({ ...filters, q: e.target.value || undefined })} />
          </div>
          <Select label="Client" value={filters.clientId ?? ""} onChange={(e) => setFilters({ ...filters, clientId: e.target.value ? Number(e.target.value) : undefined })}>
            <option value="">All clients</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <TextField label="Project" value={filters.project ?? ""} onChange={(e) => setFilters({ ...filters, project: e.target.value || undefined })} />
          <TextField label="From" type="date" value={filters.from ?? ""} onChange={(e) => setFilters({ ...filters, from: e.target.value || undefined })} />
          <TextField label="To" type="date" value={filters.to ?? ""} onChange={(e) => setFilters({ ...filters, to: e.target.value || undefined })} />
          <Select label="Status" value={filters.status ?? ""} onChange={(e) => setFilters({ ...filters, status: (e.target.value || undefined) as InvoiceStatusFilter | undefined })}>
            {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
          <div className="flex flex-wrap items-center gap-2 self-end text-sm sm:col-span-2 md:gap-1 md:whitespace-nowrap md:text-xs md:[&_button]:px-2 lg:col-span-4 xl:col-span-5">
            <span className="sr-only">Quick range</span>
            <button type="button" className={rangeButton} onClick={() => setFilters({ ...filters, ...monthRange(0) })}>This month</button>
            <button type="button" className={rangeButton} onClick={() => setFilters({ ...filters, ...monthRange(-1) })}>Last month</button>
            {activeFilters > 0 && (
              <button type="button" className="ml-auto rounded font-medium text-brand-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand-500" onClick={() => setFilters({})}>
                Clear filters
              </button>
            )}
          </div>
        </form>
      </Card>

      {error && <LoadError message={error} onRetry={() => void load()} />}
      {!error && rows === null && (
        <LoadingState label="Loading invoices..." />
      )}
      {rows && rows.length === 0 && (
        <Card>
          <EmptyState icon={FileText} title="No invoices found" description={Object.values(filters).some(Boolean) ? "Try clearing the filters." : canWrite ? "Create the first invoice to get started." : "Invoices will appear here once a manager creates them."} />
        </Card>
      )}
      {rows && rows.length > 0 && (
        <Arrive order={1}>
          <Card>
            {desktop ? (
            <TableScroll>
              <Table className="md:max-2xl:[&_td]:px-1.5 md:max-2xl:[&_th]:px-1.5 md:[&_td]:py-2 md:[&_th]:py-2.5">
                <caption className="sr-only">Invoices</caption>
                <THead>
                  <TRow className="hover:bg-transparent">
                    <SortTh label="Invoice" sortKey="number" sort={sort} onToggle={toggle} className={thClass} />
                    <SortTh label="Client" sortKey="client" sort={sort} onToggle={toggle} className={thClass} />
                                        <SortTh label="Date" sortKey="date" sort={sort} onToggle={toggle} className={thClass} />
                    <SortTh label="Due" sortKey="due" sort={sort} onToggle={toggle} className={`${thClass} md:max-2xl:hidden`} />
                    <SortTh label="Total (AED)" sortKey="total" sort={sort} onToggle={toggle} className={`${thClass} text-right`} align="right" />
                    <SortTh label="Balance (AED)" sortKey="balance" sort={sort} onToggle={toggle} className={`${thClass} text-right`} align="right" />
                    <SortTh label="Status" sortKey="status" sort={sort} onToggle={toggle} className={thClass} />
                    <th scope="col" className={`${thClass} md:sticky md:right-0 md:bg-ink-50`}><span className="sr-only">Actions</span></th>
                  </TRow>
                </THead>
                <tbody>
                  {paging.pageRows.map((r) => (
                    <TRow key={r.id}>
                      <Td>
                        <button type="button" className="min-h-11 whitespace-nowrap rounded font-semibold text-brand-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand-500 md:min-h-0" onClick={() => void open(r.id)}>
                          {r.number ?? <><span aria-hidden="true">&mdash;</span><span className="sr-only">Draft</span></>}
                          <span className="sr-only">{`, ${r.clientName}`}</span>
                        </button>
                      </Td>
                      <Td className="max-w-[18rem] break-words">
                        <span className="block font-medium">{r.clientName}</span>
                        {r.project && <span className="block text-xs text-ink-600">{r.project}</span>}
                      </Td>
                      <Td className="whitespace-nowrap">
                        {formatDate(r.invoiceDate)}
                        {/* Narrower than 2xl the due date sits here, so Status and the actions stay on screen. */}
                        <span className={`block text-xs 2xl:hidden ${r.isOverdue ? "font-medium text-danger" : "text-ink-600"}`}>Due {formatDate(r.dueDate)}</span>
                      </Td>
                      <Td className={`whitespace-nowrap md:max-2xl:hidden ${r.isOverdue ? "font-medium text-danger" : ""}`}>{formatDate(r.dueDate)}</Td>
                      <Td numeric>{formatMoney(r.total)}</Td>
                      <Td numeric>{r.status === "Issued" ? formatMoney(r.balanceDue) : "-"}</Td>
                      <Td><InvoiceStatusBadges status={r.displayStatus} overdue={r.isOverdue} dueDate={r.dueDate} /></Td>
                      <Td className="bg-white !px-1 md:sticky md:right-0 md:shadow-[-8px_0_8px_-8px_rgb(19_38_42/0.12)]">{rowActions(r)}</Td>
                    </TRow>
                  ))}
                </tbody>
              </Table>
            </TableScroll>
            ) : (
              <ul className="divide-y divide-line">
                {paging.pageRows.map((r) => (
                  <li key={r.id} aria-label={r.number ?? `Draft for ${r.clientName}`} className="space-y-1.5 px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block font-semibold text-ink-900">{r.number ?? "Draft"}</span>
                        <span className="block break-words text-sm text-ink-700">{r.clientName}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block font-display text-base font-bold tabular-nums text-ink-900">{formatMoney(r.total)}</span>
                        {r.status === "Issued" && r.balanceDue > 0 && <span className="block text-xs tabular-nums text-ink-500">{formatMoney(r.balanceDue)} due</span>}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-500">
                      <InvoiceStatusBadges status={r.displayStatus} overdue={r.isOverdue} dueDate={r.dueDate} />
                      <span>{formatDate(r.invoiceDate)}</span>
                    </div>
                    {rowActions(r)}
                  </li>
                ))}
              </ul>
            )}
            <Pager {...paging} onPage={paging.setPage} className="border-t border-line px-4 pb-3" />
          </Card>
        </Arrive>
      )}

      {previewing && (
        <Dialog open onClose={() => setPreviewing(null)} title={previewing.number ?? "Draft invoice"} variant={desktop ? "center" : "sheet"} size="xl">
          <div className="mt-3 space-y-4">
            {desktop && <Button variant="ghost" size="sm" icon={X} onClick={() => setPreviewing(null)} className="invoice-controls text-ink-700">Close</Button>}
            <InvoiceView
              key={previewing.id}
              invoice={previewing}
              canWrite={canWrite}
              rights={rights}
              canPay={canPay}
              onChanged={(invoice) => { setPreviewing(invoice); void load(); }}
              onEdit={() => { setEditing(previewing); setPreviewing(null); openInvoiceView(String(previewing.id)); }}
              onDeleted={() => { setPreviewing(null); void load(); }}
              onOpen={(invoice) => { setPreviewing(invoice); void load(); }}
            />
          </div>
        </Dialog>
      )}

      {asking?.kind === "payment" && (
        <PaymentDialog open key={asking.row.id} invoiceId={asking.row.id} balance={asking.row.balanceDue} onClose={() => setAsking(null)} onDone={() => done("Payment recorded.")} />
      )}
      {asking?.kind === "issue" && <IssueDialog open key={asking.row.id} invoiceId={asking.row.id} onClose={() => setAsking(null)} onDone={() => done("Invoice issued.")} />}
      {asking?.kind === "cancel" && <CancelDialog open key={asking.row.id} invoiceId={asking.row.id} onClose={() => setAsking(null)} onDone={() => done("Invoice cancelled.")} />}
      <ConfirmDialog
        open={asking?.kind === "delete"} title="Delete this draft?" confirmLabel="Delete draft" pending={deleting}
        message="The draft is removed permanently. Issued invoices cannot be deleted."
        onCancel={() => setAsking(null)}
        onConfirm={() => { if (asking) void removeDraft(asking.row); }}
      />

      <ClientsDialog open={clientsOpen} onClose={() => setClientsOpen(false)} onChanged={loadClients} canWrite={can(user, "invoices.clients")} />
    </section>
  );
}
