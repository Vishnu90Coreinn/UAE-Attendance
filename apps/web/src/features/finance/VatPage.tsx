import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Download, Receipt } from "lucide-react";
import { Link } from "react-router-dom";
import { getFinVatFile, getFinanceTaxPeriod, type FinanceTaxPeriodSettings, getFinVatReport, type FinReportFormat, type FinVatReport, type FinVatRow } from "../../api/finance";
import { ApiError } from "../../api/client";
import { TextField } from "../../components/TextField";
import { Arrive, Button, Card, CardHeader, EmptyState, LoadingState, PageHeader, cx, notify, segmentClass, segmentGroupClass } from "../../ui";
import { LoadError } from "../workers/WorkersFeedback";
import { saveBlob } from "../payroll/downloadPdf";
import { formatDay, formatMoney, quietZero, todayInUae } from "./financeFormat";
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

function Block({ title, rows, vatLabel }: { title: string; rows: FinVatRow[]; vatLabel: string }) {
  const [open, setOpen] = useState<number[]>([]);
  const toggle = (id: number) => setOpen((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]));
  const recoverable = (value: number) => vatLabel === "VAT / recoverable" && <span className="block text-xs font-normal text-ink-600">Recoverable: {formatMoney(value)}</span>;
  return (
    <Card>
      <CardHeader title={title} description={rows.some((r) => r.lines?.length) ? "Select a VAT type to see the bills behind its total." : undefined} />
      {rows.length === 0 ? (
        <p className="border-t border-line px-5 py-4 text-sm text-ink-600">Nothing with a VAT type in this period.</p>
      ) : (
        <div className="overflow-x-auto border-t border-line">
          <table className="w-full min-w-[30rem] table-fixed text-sm">
            <caption className="sr-only">{title}: net amount and VAT for each VAT type</caption>
            <thead className="bg-ink-50 text-xs uppercase tracking-wide text-ink-600">
              <tr>
                <th scope="col" className="w-[40%] px-4 py-2.5 text-left font-semibold">VAT type</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">Entries</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">Net</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">{vatLabel}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => {
                const expanded = open.includes(r.taxTypeId);
                const Chevron = expanded ? ChevronDown : ChevronRight;
                return (
                  <Fragment key={r.taxTypeId}>
                    <tr>
                      <td className="px-4 py-2.5 text-ink-900">
                        <button type="button" aria-expanded={expanded} onClick={() => toggle(r.taxTypeId)} className="flex min-h-9 items-center gap-1.5 text-left font-medium text-brand-700 hover:underline">
                          <Chevron aria-hidden="true" size={16} className="shrink-0" />
                          <span>{r.taxType}</span>
                        </button>
                        {r.rate > 0 && <span className="ml-5 text-[13px] text-ink-500">{r.rate}%</span>}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{r.count}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatMoney(r.net)}</td>
                      <td className={cx("px-4 py-2.5 text-right font-semibold tabular-nums", quietZero(r.vat))}>{formatMoney(r.vat)}{recoverable(r.recoverableVat ?? r.vat)}</td>
                    </tr>
                    {expanded && r.lines?.map((l) => (
                      <tr key={`${l.source}-${l.id}`} className="bg-ink-50/60 text-[13px]">
                        <td colSpan={2} className="break-words py-2 pl-9 pr-4">
                          <span className="font-semibold text-ink-900">{l.number}</span>
                          {l.party && <span className="text-ink-800"> · {l.party}</span>}
                          <span className="block text-xs text-ink-600">{l.source} · {formatDay(l.date)}</span>
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums">{formatMoney(l.net)}</td>
                        <td className={cx("px-4 py-2 text-right tabular-nums", quietZero(l.vat))}>{formatMoney(l.vat)}{recoverable(l.recoverableVat)}</td>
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
  const [busy, setBusy] = useState<FinReportFormat | null>(null);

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

  async function download(format: FinReportFormat, extension: string) {
    setBusy(format);
    try {
      saveBlob(await getFinVatFile(format, range.from, range.to), `VAT_${range.from}_${range.to}.${extension}`);
    } catch (e) {
      notify.error(failure(e));   // the figures on screen are fine; only the file failed
    } finally {
      setBusy(null);
    }
  }

  // A due date means something only for exactly one quarter (the whole of it, or the part of it that has passed).
  const picked = range.from && taxPeriod?.confirmed ? assignedVatPeriod(range.from, taxPeriod.months, taxPeriod.startMonth) : null;
  const filing = picked && picked.from === range.from && (range.to === picked.to || (range.to === today && picked.to > today)) ? picked : null;
  const unrecorded = report ? report.unrecordedSales.count + report.unrecordedPurchases.count : 0;
  return (
    <section className="space-y-5">
      <PageHeader
        title="VAT"
        description="VAT return figures for a period. Check them with your accountant before filing."
        actions={report && can(viewer, "finance.vat.export") && (
          <div role="group" aria-label="Download these figures" className="flex flex-wrap gap-2">
              <Button variant="secondary" icon={Download} disabled={busy !== null} onClick={() => void download("xlsx", "xlsx")}>Excel</Button>
              <Button variant="secondary" icon={Download} disabled={busy !== null} onClick={() => void download("pdf", "pdf")}>PDF</Button>
              <Button variant="secondary" icon={Download} disabled={busy !== null} onClick={() => void download("csv", "csv")}>CSV</Button>
          </div>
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
          <div className="grid w-full grid-cols-2 gap-3 sm:w-auto sm:grid-cols-[11rem_11rem]">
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
            <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {report.unrecordedSales.count} sales (AED {formatMoney(report.unrecordedSales.amount)}) and {report.unrecordedPurchases.count} purchases (AED {formatMoney(report.unrecordedPurchases.amount)}) have no VAT type, so they are not in these figures.{" "}
              <Link to="/finance/income" className="font-medium underline">Review income</Link> and <Link to="/finance/expenses" className="font-medium underline">review expenses</Link> to classify these entries before filing.
            </p>
          )}
          <Arrive order={1} className="space-y-5">
            <Block title="Sales" rows={report.sales} vatLabel="VAT charged" />
            <Block title="Purchases" rows={report.purchases} vatLabel="VAT / recoverable" />
          </Arrive>
          {report.sales.length === 0 && report.purchases.length === 0 && unrecorded === 0 && (
            <Card><EmptyState icon={Receipt} title="No entries in this period" description="Record an expense or income and choose its VAT type." /></Card>
          )}
        </>
      )}
    </section>
  );
}
