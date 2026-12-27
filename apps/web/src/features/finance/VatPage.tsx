import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Receipt } from "lucide-react";
import { Link } from "react-router-dom";
import { getFinVatFile, getFinanceTaxPeriod, type FinanceTaxPeriodSettings, getFinVatReport, type FinVatReport, type FinVatRow, type FinVatUnrecorded, listFinAccounts, listFinCategories, type FinAccount, type FinCategory, type FinEntryKind } from "../../api/finance";
import { ApiError } from "../../api/client";
import { TextField } from "../../components/TextField";
import { Arrive, Card, ExportMenu, fileFormat, type ExportFormat, CardHeader, EmptyState, LoadingState, PageHeader, cx, notify, segmentClass, segmentGroupClass } from "../../ui";
import { LoadError } from "../workers/WorkersFeedback";
import { saveBlob } from "../payroll/downloadPdf";
import { formatDay, formatMoney, quietZero, todayInUae } from "./financeFormat";
import { vatBoxes } from "./vatBoxes";
import { EntryDialog } from "./EntryDialog";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { assignedVatPeriod, vatDueDate, vatQuarter } from "./vatPeriods";
import { useAuth } from "../../contexts/AuthContext";
import { can } from "../../permissions";

/** VAT is filed by calendar quarter, so the shortcuts are quarters, not months. */
type VatPreset = "quarter" | "lastQuarter" | "year";
const PRESETS: { key: VatPreset; label: string }[] = [
  { key: "quarter", label: "This quarter" }, { key: "lastQuarter", label: "Last quarter" }, { key: "year", label: "This year" },
];

function rangeFor(preset: VatPreset, today: string): { from: string; to: string } {
  if (preset === "year") return { from: `${today.slice(0, 4)}-01-01`, to: today };
  const quarter = vatQuarter(today, preset === "quarter" ? 0 : -1);
  return { from: quarter.from, to: quarter.to > today ? today : quarter.to };
}

function failure(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}

/** On a phone a VAT row is stacked, so each figure carries its column's name. */
const phoneFigure = "max-sm:p-0 max-sm:before:mr-1 max-sm:before:text-xs max-sm:before:font-normal max-sm:before:text-ink-500";
const phoneRow = "max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-start max-sm:gap-x-3 max-sm:px-4 max-sm:py-2.5";

function Block({ title, rows, vatLabel }: { title: string; rows: FinVatRow[]; vatLabel: string }) {
  const [open, setOpen] = useState<number[]>([]);
  const toggle = (id: number) => setOpen((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]));
  // On purchases, say how much of the VAT can be reclaimed and, when some cannot, how much is blocked (a partly claimable cost, such as entertainment).
  const recoverable = (vat: number, value: number) => {
    if (vatLabel !== "VAT / recoverable") return false;
    const blocked = Math.round((vat - value) * 100) / 100;
    return (
      <span className="block text-xs font-normal text-ink-600">
        Recoverable: {formatMoney(value)}
        {blocked > 0 && <span className="block font-medium text-amber-800">Not recoverable: {formatMoney(blocked)}</span>}
      </span>
    );
  };
  return (
    <Card>
      <CardHeader title={title} description={rows.some((r) => r.lines?.length) ? "Select a VAT type to see the bills behind its total." : undefined} />
      {rows.length === 0 ? (
        <p className="border-t border-line px-5 py-4 text-sm text-ink-600">Nothing with a VAT type in this period.</p>
      ) : (
        <div className="overflow-x-auto border-t border-line">
          <table className="w-full table-fixed text-sm max-sm:block sm:min-w-[30rem]">
            <caption className="sr-only">{title}: net amount and VAT for each VAT type</caption>
            <thead className="bg-ink-50 text-xs uppercase tracking-wide text-ink-600 max-sm:sr-only">
              <tr>
                <th scope="col" className="w-[40%] px-4 py-2.5 text-left font-semibold">VAT type</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">Entries</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">Net</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">{vatLabel}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line max-sm:block">
              {rows.map((r) => {
                const expanded = open.includes(r.taxTypeId);
                const Chevron = expanded ? ChevronDown : ChevronRight;
                return (
                  <Fragment key={r.taxTypeId}>
                    <tr className={phoneRow}>
                      <td className="px-4 py-2.5 text-ink-900 max-sm:col-start-1 max-sm:row-start-1 max-sm:p-0">
                        <button type="button" aria-expanded={expanded} onClick={() => toggle(r.taxTypeId)} className="flex min-h-9 items-center gap-1.5 text-left font-medium text-brand-700 hover:underline">
                          <Chevron aria-hidden="true" size={16} className="shrink-0" />
                          <span>{r.taxType}</span>
                        </button>
                        {r.rate > 0 && <span className="ml-5 text-[13px] text-ink-500">{r.rate}%</span>}
                      </td>
                      <td className={cx("px-4 py-2.5 text-right tabular-nums max-sm:col-start-2 max-sm:row-start-2 max-sm:before:content-['Entries']", phoneFigure)}>{r.count}</td>
                      <td className={cx("px-4 py-2.5 text-right tabular-nums max-sm:col-start-1 max-sm:row-start-2 max-sm:text-left max-sm:before:content-['Net']", phoneFigure)}>{formatMoney(r.net)}</td>
                      <td className={cx("px-4 py-2.5 text-right font-semibold tabular-nums max-sm:col-start-2 max-sm:row-start-1 max-sm:before:content-['VAT']", phoneFigure, quietZero(r.vat))}>{formatMoney(r.vat)}{recoverable(r.vat, r.recoverableVat ?? r.vat)}</td>
                    </tr>
                    {expanded && r.lines?.map((l) => (
                      <tr key={`${l.source}-${l.id}`} className={cx("bg-ink-50/60 text-[13px]", phoneRow)}>
                        <td colSpan={2} className="break-words py-2 pl-9 pr-4 max-sm:col-span-2 max-sm:py-0 max-sm:pl-5 max-sm:pr-0">
                          <span className="font-semibold text-ink-900">{l.number}</span>
                          {l.party && <span className="text-ink-800"> · {l.party}</span>}
                          <span className="block text-xs text-ink-600">{l.source} · {formatDay(l.date)}</span>
                        </td>
                        <td className={cx("px-4 py-2 text-right tabular-nums max-sm:col-start-1 max-sm:pl-5 max-sm:text-left max-sm:before:content-['Net']", phoneFigure)}>{formatMoney(l.net)}</td>
                        <td className={cx("px-4 py-2 text-right tabular-nums max-sm:col-start-2 max-sm:before:content-['VAT']", phoneFigure, quietZero(l.vat))}>{formatMoney(l.vat)}{recoverable(l.vat, l.recoverableVat)}</td>
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/** The entries left out of the return because they have no VAT type, each with a link to open and correct it. */
function Unclassified({ sales, purchases }: { sales: FinVatUnrecorded; purchases: FinVatUnrecorded }) {
  const [open, setOpen] = useState(false);
  const groups = [
    { key: "sales", title: "Sales", to: "/finance/income", data: sales },
    { key: "purchases", title: "Purchases", to: "/finance/expenses", data: purchases },
  ];
  return (
    <section role="status" aria-label="Entries without a VAT type" className="rounded-lg border border-amber-200 bg-amber-50 text-sm text-amber-900">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <p>
          {sales.count} sales (AED {formatMoney(sales.amount)}) and {purchases.count} purchases (AED {formatMoney(purchases.amount)}) have no VAT type, so they are not in these figures. Correct each one and choose its VAT type before filing.
        </p>
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-9 items-center gap-1 font-medium underline">
          {open ? <ChevronDown aria-hidden="true" size={16} /> : <ChevronRight aria-hidden="true" size={16} />}
          {open ? "Hide entries" : "Show entries"}
        </button>
      </div>
      {open && (
        <div className="max-h-96 space-y-4 overflow-y-auto border-t border-amber-200 px-4 py-3">
          {groups.map((g) => g.data.count > 0 && (
            <div key={g.key}>
              <h3 className="text-xs font-semibold uppercase tracking-wide">{g.title}</h3>
              <ul className="mt-1 divide-y divide-amber-200/70">
                {(g.data.lines ?? []).map((l) => {
                  const to = l.source === "Bill" ? `/finance/bills?q=${encodeURIComponent(l.number)}` : l.source === "Invoice" || l.source === "Credit note" ? null : `${g.to}?period=all&q=${encodeURIComponent(l.number)}`;
                  return (
                    <li key={`${l.source}-${l.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
                      <span className="min-w-0">
                        <span className="font-semibold">{l.number}</span>{l.party && <span> · {l.party}</span>}
                        <span className="block text-xs">{l.source} · {formatDay(l.date)}</span>
                      </span>
                      <span className="flex items-center gap-4">
                        <span className="font-semibold tabular-nums">AED {formatMoney(l.net)}</span>
                        {to ? <Link to={to} className="font-medium underline">Open to set VAT type</Link> : <Link to="/invoices" className="font-medium underline">Open invoices</Link>}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {g.data.lines && g.data.lines.length < g.data.count && <p className="mt-1 text-xs">Showing {g.data.lines.length} of {g.data.count}.</p>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** The figures grouped by the boxes of the FTA VAT 201 return, so they can be copied across as they are. */
function BoxesCard({ report }: { report: FinVatReport }) {
  const { sales, purchases } = vatBoxes(report);
  const part = (title: string, boxes: typeof sales, purchase: boolean) => (
    <div className="overflow-x-auto">
      <table className="w-full table-fixed text-sm max-sm:block sm:min-w-[30rem]">
        <caption className="sr-only">{title}: VAT 201 boxes</caption>
        <thead className="bg-ink-50 text-xs uppercase tracking-wide text-ink-600 max-sm:sr-only">
          <tr>
            <th scope="col" className="w-[52%] px-4 py-2.5 text-left font-semibold">{title}</th>
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">Amount</th>
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">{purchase ? "VAT / recoverable" : "VAT"}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line max-sm:block">
          {boxes.map((b) => (
            <tr key={b.box} className={phoneRow}>
              <td className="px-4 py-2.5 max-sm:col-span-2 max-sm:p-0"><span className="mr-2 inline-flex h-6 min-w-6 items-center justify-center rounded bg-ink-100 px-1.5 text-xs font-semibold tabular-nums text-ink-800">{b.box}</span>{b.label}</td>
              <td className={cx("px-4 py-2.5 text-right tabular-nums max-sm:text-left max-sm:before:content-['Amount']", phoneFigure)}>{formatMoney(b.net)}</td>
              <td className={cx("px-4 py-2.5 text-right font-semibold tabular-nums max-sm:before:content-['VAT']", phoneFigure, quietZero(b.vat))}>{formatMoney(b.vat)}{b.recoverable !== undefined && b.recoverable !== b.vat && <span className="block text-xs font-normal text-ink-600">Recoverable: {formatMoney(b.recoverable)}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <Card>
      <CardHeader title="VAT 201 boxes" description="The same figures in the order of the return. Sales are not split by emirate here, so divide box 1 when you enter it." />
      <div className="divide-y divide-line border-t border-line">
        {part("Sales and outputs", sales, false)}
        {part("Expenses and inputs", purchases, true)}
      </div>
    </Card>
  );
}

/** The VAT return figures for a period, from the entries: what was charged on sales, what was paid on purchases, and the difference to pay or reclaim. */
export function VatPage() {
  const { user: viewer } = useAuth();
  const today = useMemo(() => todayInUae(), []);
  const [range, setRange] = useState(() => rangeFor("quarter", today));
  const periodTouched = useRef(false);
  const [taxPeriod, setTaxPeriod] = useState<FinanceTaxPeriodSettings | null>(null);
  useEffect(() => { Promise.resolve(getFinanceTaxPeriod()).then((v) => { if (!v) return; setTaxPeriod(v); if (v.confirmed && !periodTouched.current) { const p = assignedVatPeriod(today, v.months, v.startMonth); setRange({ from: p.from, to: p.to > today ? today : p.to }); } }).catch(() => {}); }, [today]);
  const [preset, setPreset] = useState<VatPreset | "custom">("quarter");
  const [report, setReport] = useState<FinVatReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const desktop = useIsDesktop();
  // Paying VAT to the tax authority (or receiving a refund) is booked through the normal entry form, locked to its own category.
  const [settling, setSettling] = useState<{ kind: FinEntryKind; categoryId: number; amount?: number; accounts: FinAccount[]; categories: FinCategory[] } | null>(null);
  const [opening, setOpening] = useState(false);
  async function startSettling(kind: FinEntryKind, categoryId: number, amount: number) {
    setOpening(true);
    try {
      const [accounts, categories] = await Promise.all([listFinAccounts(), listFinCategories(true)]);
      setSettling({ kind, categoryId, amount: amount > 0 ? amount : undefined, accounts: accounts.filter((a) => a.isActive), categories: categories.filter((c) => c.id === categoryId) });
    } catch (e) {
      notify.error(failure(e));
    } finally {
      setOpening(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    setReport(null);
    setError(null);
    getFinVatReport(range.from, range.to)
      .then((r) => !cancelled && setReport(r))
      .catch((e) => !cancelled && setError(failure(e)));
    return () => {
      cancelled = true;
    };
  }, [range.from, range.to]);

  async function download(format: ExportFormat) {
    const file = fileFormat(format);
    try {
      saveBlob(await getFinVatFile(file, range.from, range.to), `VAT_${range.from}_${range.to}.${file}`);
    } catch (e) {
      notify.error(failure(e));   // the figures on screen are fine; only the file failed
      return false;
    }
  }

  // A due date means something only for exactly one quarter (the whole of it, or the part of it that has passed).
  const picked = range.from && taxPeriod?.confirmed ? assignedVatPeriod(range.from, taxPeriod.months, taxPeriod.startMonth) : null;
  const filing = picked && picked.from === range.from && (range.to === picked.to || (range.to === today && picked.to > today)) ? picked : null;
  const refund = !!report && report.netPayable < 0;
  const settled = report ? (report.vatPaid ?? 0) - (report.vatRefunded ?? 0) : 0;
  const outstanding = report ? Math.round((Math.abs(report.netPayable) - (refund ? -settled : settled)) * 100) / 100 : 0;
  const canSettle = refund ? can(viewer, "finance.income.create") : can(viewer, "finance.expenses.create");
  const unrecorded = report ? report.unrecordedSales.count + report.unrecordedPurchases.count : 0;
  return (
    <section className="space-y-5">
      <PageHeader
        title="VAT"
        description="VAT return figures for a period. Check them with your accountant before filing."
        actions={report && can(viewer, "finance.vat.export") && (
          <ExportMenu what="VAT figures" onExport={download} />
        )}
      />
      <Card>
        <div className="flex flex-wrap items-end gap-3 p-5">
          <div role="group" aria-label="Period" className={segmentGroupClass}>
            {PRESETS.map((p) => (
              <button key={p.key} type="button" aria-pressed={preset === p.key} onClick={() => { periodTouched.current = true; setPreset(p.key); const v = taxPeriod?.confirmed && p.key !== "year" ? assignedVatPeriod(today, taxPeriod.months, taxPeriod.startMonth, p.key === "lastQuarter" ? -1 : 0) : null; setRange(v ? { from: v.from, to: v.to > today ? today : v.to } : rangeFor(p.key, today)); }}
                className={segmentClass(preset === p.key)}>
                {taxPeriod?.confirmed && p.key !== "year" ? (p.key === "quarter" ? "This VAT period" : "Last VAT period") : p.label}
              </button>
            ))}
          </div>
          <div className="grid w-full grid-cols-2 gap-3 max-sm:[&_input]:pl-2.5 max-sm:[&_input]:text-[15px] sm:w-auto sm:grid-cols-[11rem_11rem]">
            <TextField label="From" type="date" value={range.from} max={today} onChange={(e) => { periodTouched.current = true; setPreset("custom"); setRange((r) => ({ ...r, from: e.target.value })); }} />
            <TextField label="To" type="date" value={range.to} max={today} onChange={(e) => { periodTouched.current = true; setPreset("custom"); setRange((r) => ({ ...r, to: e.target.value })); }} />
          </div>
        </div>
      </Card>

      {error && <LoadError message={error} onRetry={() => setRange({ ...range })} />}
      {!report && !error && <LoadingState label="Working out the VAT..." withCards />}
      {report && (
        <>
          <Arrive>
            <section aria-labelledby="vat-net" className="overflow-hidden rounded-card bg-sidebar text-white shadow-card">
              <div className="grid gap-5 p-5 md:grid-cols-3 md:p-7">
                <div className="md:col-span-1">
                  <p id="vat-net" className="flex items-center gap-2 text-sm font-medium text-white/75"><Receipt aria-hidden="true" size={16} /> {report.netPayable >= 0 ? "VAT to pay" : "VAT to reclaim"}</p>
                  <p className="mt-2 font-display text-4xl font-bold tracking-tight tabular-nums"><span className="mr-2 text-lg font-medium text-white/70">AED</span>{formatMoney(Math.abs(report.netPayable))}</p>
                  {(settled !== 0 || report.netPayable !== 0) && (
                    <p className="mt-2 text-sm text-white/80">
                      {settled !== 0 && <>{refund ? "Received so far" : "Paid so far"}: <strong className="tabular-nums text-white">AED {formatMoney(Math.abs(settled))}</strong>. </>}
                      {outstanding > 0 ? <>{refund ? "Still to receive" : "Still to pay"}: <strong className="tabular-nums text-white">AED {formatMoney(outstanding)}</strong>.</> : settled !== 0 && <strong className="text-white">Settled.</strong>}
                    </p>
                  )}
                  {canSettle && report.netPayable !== 0 && (
                    <button type="button" disabled={opening} onClick={() => void (refund ? startSettling("Income", 14, outstanding) : startSettling("Expense", 13, outstanding))}
                      className="mt-3 inline-flex min-h-10 items-center rounded-lg bg-white px-4 text-sm font-semibold text-sidebar hover:bg-white/90 disabled:opacity-60">
                      {refund ? "Record refund received" : "Record payment"}
                    </button>
                  )}
                </div>
                <p className="text-sm text-white/80 md:col-span-1">VAT charged on sales and on reverse-charge purchases<span className="mt-1 block font-display text-xl font-semibold tabular-nums text-white">AED {formatMoney(report.outputVat)}</span></p>
                <p className="text-sm text-white/80 md:col-span-1">VAT paid on purchases, which can be reclaimed<span className="mt-1 block font-display text-xl font-semibold tabular-nums text-white">AED {formatMoney(report.inputVat)}</span></p>
              </div>
            </section>
          </Arrive>
          {!taxPeriod?.confirmed && <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">VAT period has not been confirmed. These are calendar shortcuts; select the actual assigned dates before filing. <Link className="underline" to="/finance/setup#tax-period">Configure the assigned VAT period</Link>.</p>}
          {filing && (
            <p className="rounded-lg bg-ink-50 px-4 py-3 text-sm text-ink-800">
              Estimated filing deadline for <strong>{formatDay(filing.from)} to {formatDay(filing.to)}</strong> is <strong>{formatDay(vatDueDate(filing.to))}</strong>.
              {filing.to > today && " The period is not over, so these figures are so far."} Confirm the deadline in EmaraTax, including holiday extensions.
            </p>
          )}
          {unrecorded > 0 && (
            <Unclassified sales={report.unrecordedSales} purchases={report.unrecordedPurchases} />
          )}
          <Arrive order={1} className="space-y-5">
            <BoxesCard report={report} />
            <Block title="Sales" rows={report.sales} vatLabel="VAT charged" />
            <Block title="Purchases" rows={report.purchases} vatLabel="VAT / recoverable" />
          </Arrive>
          {report.sales.length === 0 && report.purchases.length === 0 && unrecorded === 0 && (
            <Card><EmptyState icon={Receipt} title="No entries in this period" description="Record an expense or income and choose its VAT type." /></Card>
          )}
        </>
      )}
      {settling && (
        <EntryDialog
          kind={settling.kind}
          accounts={settling.accounts}
          categories={settling.categories}
          variant={desktop ? "center" : "sheet"}
          preset={{ categoryId: settling.categoryId, amount: settling.amount, party: "Federal Tax Authority", title: settling.kind === "Income" ? "Record VAT refund received" : "Record VAT payment" }}
          onClose={() => setSettling(null)}
          onSaved={(entry) => {
            setSettling(null);
            notify.success(`${entry.entryNo}: AED ${formatMoney(entry.amount)} ${entry.kind === "Income" ? "received from" : "paid to"} ${entry.party} was recorded.`);
            setRange((r) => ({ ...r }));
          }}
        />
      )}
    </section>
  );
}
