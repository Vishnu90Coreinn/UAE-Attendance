import { Fragment, useEffect, useState } from "react";
import { CalendarDays, CheckCircle2, Info, XCircle } from "lucide-react";
import {
  downloadBalanceSheet, downloadProfitAndLoss, getBalanceSheet, getProfitAndLoss,
  type BalanceSheet, type LedgerFile, type PnlBlockKey, type PnlColumns, type PnlTaxEstimate, type ProfitAndLoss, type StatementLine,
} from "../../api/finance";
import { ApiError } from "../../api/client";
import { TextField } from "../../components/TextField";
import { Arrive, Button, Card, CardHeader, Select, cx, notify, segmentClass, segmentGroupClass, ExportMenu, fileFormat, type ExportFormat } from "../../ui";
import { saveBlob } from "../payroll/downloadPdf";
import { formatDay, formatMoney, todayInUae } from "./financeFormat";
import { presetRange, type ReportPreset } from "./reportPeriods";

const PERIODS: { key: ReportPreset; label: string }[] = [
  { key: "month", label: "This month" },
  { key: "last", label: "Last month" },
  { key: "year", label: "This year" },
  { key: "lastYear", label: "Last year" },
  { key: "custom", label: "Custom dates" },
];

function failure(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}

function Group({ title, lines, total, totalLabel, strong, empty = "Nothing in this period." }: { title: string; lines: StatementLine[]; total: number; totalLabel: string; strong?: boolean; empty?: string }) {
  return (
    <section aria-label={title}>
      <h3 className="bg-brand-50/50 px-5 py-1.5 text-xs font-semibold uppercase tracking-wide text-brand-800">{title}</h3>
      <ul className="divide-y divide-line">
        {lines.length === 0 && <li className="px-5 py-2.5 text-sm text-ink-500">{empty}</li>}
        {lines.map((l) => (
          <li key={l.code + l.name} className="flex items-baseline gap-3 px-5 py-2.5 text-sm">
            <span className="w-14 font-mono text-[13px] text-ink-500">{l.code}</span>
            <span className="min-w-0 flex-1 break-words text-ink-900">{l.name}</span>
            <span className="tabular-nums text-ink-900">{formatMoney(l.amount)}</span>
          </li>
        ))}
      </ul>
      <p className={cx("flex items-baseline justify-between gap-3 border-t border-line bg-ink-50 px-5 py-2.5 text-sm font-semibold text-ink-900", strong && "font-display text-base")}>
        <span>{totalLabel}</span>
        <span className="tabular-nums">AED {formatMoney(total)}</span>
      </p>
    </section>
  );
}

/** The one Export menu with the three file types. */
function Downloads({ make, name, what }: { make: (f: LedgerFile) => Promise<Blob>; name: string; what: string }) {
  async function run(format: ExportFormat) {
    const file = fileFormat(format);
    try {
      saveBlob(await make(file), `${name}.${file}`);
    } catch (e) {
      notify.error(failure(e));
      return false;
    }
  }
  return <ExportMenu what={what} size="sm" onExport={run} />;
}

/** What the Profit and Loss is showing: the period and how its columns are laid out. Kept by the Books page so it survives opening a ledger and coming back. */
export interface PnlView {
  preset: ReportPreset;
  range: { from: string; to: string };
  columns: PnlColumns;
}

export function defaultPnlView(today = todayInUae()): PnlView {
  return { preset: "month", range: presetRange("month", today), columns: "single" };
}

type CompareChoice = "none" | "previous" | "lastYear";
const COMPARE_CHOICES: { key: CompareChoice; label: string }[] = [
  { key: "none", label: "Nothing" },
  { key: "previous", label: "Previous period" },
  { key: "lastYear", label: "Same period last year" },
];

/** "1 Dec – 7 Dec 2026", or with both years when the range crosses one. */
function formatRange(from: string, to: string): string {
  const a = formatDay(from);
  const b = formatDay(to);
  if (from === to) return b;
  return from.slice(0, 4) === to.slice(0, 4) ? `${a.replace(/ \d{4}$/, "")} – ${b}` : `${a} – ${b}`;
}

function monthCount(from: string, to: string): number {
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  return (ty - fy) * 12 + tm - fm + 1;
}

/** "18.2%" of the base, or a dash when there is no base to take a share of. */
function share(part: number, whole: number): string {
  // With no revenue, or so little that the share runs past ±999%, a percentage says nothing: show a dash.
  if (whole <= 0) return "–";
  const pct = (part / whole) * 100;
  return Math.abs(pct) > 999.9 ? "–" : `${pct.toFixed(1)}%`;
}

/** "+1,200.00" or "−300.00": a change always carries its sign, so it never depends on colour. */
function signed(amount: number): string {
  if (amount === 0) return "0.00";
  return `${amount > 0 ? "+" : "−"}${formatMoney(Math.abs(amount))}`;
}

function changePercent(now: number, before: number): string {
  if (before === 0) return now === 0 ? "–" : "new";
  const pct = ((now - before) / Math.abs(before)) * 100;
  return `${pct > 0 ? "+" : pct < 0 ? "−" : ""}${Math.abs(pct).toFixed(1)}%`;
}

const TOTAL_LABEL: Partial<Record<PnlBlockKey, string>> = {
  revenue: "Total revenue", costOfRevenue: "Total cost of revenue", operating: "Total operating expenses",
  otherIncome: "Total other income", financeCosts: "Total finance costs", incomeTax: "Total corporate tax",
};

const MARGIN_LABEL: Partial<Record<PnlBlockKey, string>> = { grossProfit: "Gross margin", operatingProfit: "Operating margin", netProfit: "Net margin" };

function Kpi({ label, amount, compare, note }: { label: string; amount: number; compare: number | null; note?: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-white px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-600">{label}</p>
      <p className={cx("mt-1 font-display text-base font-bold tabular-nums sm:text-lg", amount < 0 ? "text-danger" : "text-ink-900")}><span className="text-xs font-semibold text-ink-600 sm:text-sm">AED</span> {formatMoney(amount)}</p>
      <p className="mt-0.5 text-[13px] text-ink-600">
        {note}
        {note && compare !== null && " · "}
        {compare !== null && <span className="tabular-nums">{changePercent(amount, compare)} vs {formatMoney(compare)}</span>}
      </p>
    </div>
  );
}

function PnlTable({ data, onOpenAccount }: { data: ProfitAndLoss; onOpenAccount?: (accountId: number, from: string, to: string) => void }) {
  const compare = data.compareFrom !== null;
  const months = data.months;
  const base = data.revenue;
  const head = months
    ? [...months.map((m) => m.label), "Total"]
    : compare ? ["This period", `${formatDay(data.compareFrom!)} – ${formatDay(data.compareTo!)}`, "Change", "%"] : ["Amount", "% of revenue"];
  const width = head.length + 1;
  const num = cx("whitespace-nowrap px-3 py-2 text-right tabular-nums", !months && "max-sm:px-2");
  /** On a phone a comparison's four figures sit under their account, each with its own label. */
  const stacked = compare && !months;
  const row = stacked ? "max-sm:grid max-sm:grid-cols-2" : "";
  const nameCell = stacked ? "max-sm:col-span-2" : "";
  const cell = (label: string) => stacked
    ? { "data-label": label, extra: "max-sm:flex max-sm:justify-between max-sm:gap-2 max-sm:py-1 max-sm:before:text-xs max-sm:before:text-ink-500 max-sm:before:content-[attr(data-label)]" }
    : { extra: "" };
  const sticky = months ? "sticky left-0 z-10 bg-inherit" : "";

  function figures(amount: number, earlier: number | null, perMonth: number[] | null, marginKey?: PnlBlockKey) {
    if (months) return [...(perMonth ?? []).map((v, i) => <td key={i} className={cx(num, v === 0 && "text-ink-500")}>{formatMoney(v)}</td>), <td key="t" className={cx(num, "font-semibold")}>{formatMoney(amount)}</td>];
    if (compare) {
      const e = earlier ?? 0;
      return [
        ...([["a", "Now", formatMoney(amount), ""], ["c", "Before", formatMoney(e), "text-ink-600"], ["d", "Change", signed(amount - e), "text-ink-700"], ["p", "Change %", changePercent(amount, e), "text-ink-600"]] as const).map(([key, label, value, tone]) => {
          const { extra, ...data } = cell(label);
          return <td key={key} {...data} className={cx(num, tone, extra)}>{value}</td>;
        }),
      ];
    }
    return [
      <td key="a" className={num}>{formatMoney(amount)}</td>,
      <td key="p" className={cx(num, "text-ink-600")} title={marginKey ? MARGIN_LABEL[marginKey] : undefined}>{share(amount, base)}</td>,
    ];
  }

  return (
    <div className="overflow-x-auto border-t border-line">
      <table className={cx("w-full text-sm", months ? "min-w-[64rem]" : compare ? "max-sm:block sm:min-w-[40rem]" : "sm:min-w-[26rem]")}>
        <caption className="sr-only">Profit and loss from {formatDay(data.from)} to {formatDay(data.to)}, in AED</caption>
        <thead className={cx(stacked && "max-sm:sr-only")}>
          <tr className="border-b border-line bg-white text-xs font-semibold uppercase tracking-wide text-ink-600">
            <th scope="col" className={cx("px-5 py-2.5 text-left sm:min-w-[13rem] max-sm:px-3", months && "max-sm:min-w-[9rem]", sticky, months && "bg-white")}>Account</th>
            {head.map((h) => <th key={h} scope="col" className={cx("px-3 py-2.5 text-right sm:whitespace-nowrap", !months && "max-sm:px-2")}>{h}</th>)}
          </tr>
        </thead>
        <tbody className={cx(stacked && "max-sm:block")}>
          {data.blocks.map((b) => b.kind === "section" ? (
            <Fragment key={b.key}>
              <tr className={cx("bg-brand-50/50", stacked && "max-sm:block")}>
                <th scope="colgroup" colSpan={width} className={cx("px-5 py-1.5 max-sm:px-3 text-left text-xs font-semibold uppercase tracking-wide text-brand-800", stacked && "max-sm:block")}><span className="sticky left-5">{b.title}</span></th>
              </tr>
              {b.lines.length === 0 && <tr className={cx("bg-white", stacked && "max-sm:block")}><td colSpan={width} className={cx("px-5 py-2.5 max-sm:px-3 text-ink-500", stacked && "max-sm:block")}><span className="sticky left-5">Nothing in this period.</span></td></tr>}
              {b.lines.map((l) => (
                <tr key={l.accountId} className={cx("border-b border-line bg-white last:border-0 hover:bg-ink-50", row)}>
                  <th scope="row" className={cx("px-5 py-0 text-left font-normal max-sm:px-3", sticky, nameCell)}>
                    {onOpenAccount ? (
                      <button type="button" onClick={() => onOpenAccount(l.accountId, data.from, data.to)} aria-label={`Open the ledger of ${l.name}`}
                        className="flex min-h-11 w-full items-center gap-3 rounded text-left text-ink-900 max-sm:gap-2 hover:text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600">
                        <span className="w-12 shrink-0 font-mono text-[13px] text-ink-500 max-sm:w-9">{l.code}</span>
                        <span className="min-w-0 break-words">{l.name}</span>
                      </button>
                    ) : (
                      <span className="flex min-h-11 items-center gap-3"><span className="w-12 shrink-0 font-mono text-[13px] text-ink-500 max-sm:w-9">{l.code}</span><span className="min-w-0 break-words">{l.name}</span></span>
                    )}
                  </th>
                  {figures(l.amount, l.compare, l.months)}
                </tr>
              ))}
              <tr className={cx("border-t border-line bg-ink-50 font-semibold text-ink-900", row)}>
                <th scope="row" className={cx("px-5 py-2.5 text-left max-sm:px-3", sticky, nameCell)}>{TOTAL_LABEL[b.key] ?? `Total ${b.title.toLowerCase()}`}</th>
                {figures(b.amount, b.compare, b.months)}
              </tr>
            </Fragment>
          ) : (
            <tr key={b.key} className={cx("border-t-2 border-ink-300 bg-white font-display font-bold", b.key === "netProfit" ? "text-base" : "text-[15px]", b.amount < 0 ? "text-danger" : "text-ink-900", row)}>
              <th scope="row" className={cx("px-5 py-3 text-left max-sm:px-3", sticky, nameCell)}>{b.title}</th>
              {figures(b.amount, b.compare, b.months, b.key)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TaxNote({ tax }: { tax: PnlTaxEstimate }) {
  const partYear = tax.days < tax.yearDays;
  return (
    <div className="mx-5 mb-4 flex gap-3 rounded-lg border border-line bg-ink-50 px-4 py-3 text-[13px] text-ink-700">
      <Info aria-hidden="true" size={16} className="mt-0.5 shrink-0 text-ink-500" />
      <p>
        <span className="font-semibold text-ink-900">Corporate Tax estimate: AED {formatMoney(tax.estimate)}.</span>{" "}
        9% of the profit before tax (AED {formatMoney(tax.profitBeforeTax)}) above AED {formatMoney(tax.threshold)}
        {partYear ? `, the AED 375,000 yearly allowance for ${tax.days} of ${tax.yearDays} days` : ""}. It is not deducted above, and ignores the adjustments and reliefs (such as Small Business Relief) your accountant applies.
      </p>
    </div>
  );
}

function ProfitLoss({ view: controlled, onView, onOpenAccount, onOpenChart }: { view?: PnlView; onView?: (v: PnlView) => void; onOpenAccount?: (accountId: number, from: string, to: string) => void; onOpenChart?: () => void }) {
  const today = todayInUae();
  const [own, setOwn] = useState<PnlView>(() => defaultPnlView(today));
  const view = controlled ?? own;
  const setView = onView ?? setOwn;
  const { range, preset, columns } = view;
  const [data, setData] = useState<ProfitAndLoss | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tooManyMonths = columns === "monthly" && monthCount(range.from, range.to) > 12;
  useEffect(() => {
    if (tooManyMonths) return;
    let cancelled = false;
    setData(null);
    setError(null);
    getProfitAndLoss(range.from, range.to, columns)
      .then((d) => !cancelled && setData(d))
      .catch((e) => !cancelled && setError(failure(e)));
    return () => {
      cancelled = true;
    };
  }, [range.from, range.to, columns, tooManyMonths]);

  const [about, setAbout] = useState(false);
  const blocks = Object.fromEntries((data?.blocks ?? []).map((b) => [b.key, b])) as Partial<Record<PnlBlockKey, ProfitAndLoss["blocks"][number]>>;
  const kpiCompare = (key: PnlBlockKey) => (data?.compareFrom ? blocks[key]?.compare ?? 0 : null);
  const compare: CompareChoice = columns === "previous" || columns === "lastYear" ? columns : "none";
  const monthly = columns === "monthly";
  return (
    <Card>
      <CardHeader title={`Profit and loss, ${formatRange(range.from, range.to)}`} description="Revenue less costs, in steps. Counts what was invoiced and billed, paid or not."
        actions={<>
          <Button size="sm" variant="ghost" icon={Info} aria-expanded={about} aria-controls="pnl-about" onClick={() => setAbout((v) => !v)}>About this report</Button>
          {data && <Downloads make={(f) => downloadProfitAndLoss(data.from, data.to, data.columns, f)} name={`Profit_and_Loss_${data.from}_${data.to}`} what="Profit and loss" />}
        </>} />
      {about && (
        <div id="pnl-about" className="space-y-1.5 border-b border-line bg-ink-50 px-5 py-3 text-[13px] text-ink-700">
          <p><strong className="font-semibold text-ink-900">Gross profit</strong> is revenue less the direct cost of the workers. <strong className="font-semibold text-ink-900">Operating profit</strong> also takes away running costs such as office rent. <strong className="font-semibold text-ink-900">Net profit</strong> is what is left after everything.</p>
          <p>It counts what was invoiced and billed, paid or not. The Finance screens count money actually received and paid, so their totals can differ; the Receivables and Payables tabs show the difference.</p>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3 border-b border-line bg-ink-50/60 px-5 py-4">
        <div className="w-full sm:w-48">
          <Select label="Period" value={preset} onChange={(e) => {
            const next = e.target.value as ReportPreset;
            setView({ ...view, preset: next, range: next === "custom" ? range : presetRange(next, today) });
          }}>
            {PERIODS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
          </Select>
        </div>
        {preset === "custom" ? (
          <div className="grid w-full grid-cols-2 gap-3 sm:w-auto sm:grid-cols-[10.5rem_10.5rem]">
            <TextField label="From" type="date" value={range.from} max={today} onChange={(e) => setView({ ...view, range: { ...range, from: e.target.value } })} />
            <TextField label="To" type="date" value={range.to} max={today} onChange={(e) => setView({ ...view, range: { ...range, to: e.target.value } })} />
          </div>
        ) : (
          <p className="flex min-h-11 items-center gap-2 text-sm font-medium text-ink-800" aria-live="polite">
            <CalendarDays aria-hidden="true" size={16} className="text-ink-500" />{formatRange(range.from, range.to)}
          </p>
        )}
        <div className="w-full sm:w-56">
          <Select label="Compare with" value={compare} onChange={(e) => {
            const next = e.target.value as CompareChoice;
            setView({ ...view, columns: next === "none" ? "single" : next });   // a comparison shows the totals, not months
          }}>
            {COMPARE_CHOICES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </Select>
        </div>
        <div>
          <p id="pnl-layout" className="mb-1 text-sm font-medium text-ink-800">Layout</p>
          <div role="radiogroup" aria-labelledby="pnl-layout" className={segmentGroupClass}>
            <button type="button" role="radio" aria-checked={!monthly} className={segmentClass(!monthly)} onClick={() => setView({ ...view, columns: compare === "none" ? "single" : compare })}>Total</button>
            <button type="button" role="radio" aria-checked={monthly} className={segmentClass(monthly)} onClick={() => setView({ ...view, columns: "monthly" })}>Month by month</button>
          </div>
        </div>
      </div>
      {monthly && compare === "none" && data?.months && <p className="px-5 pt-3 text-[13px] text-ink-600">Month by month shows one column a month. Choose Total to compare with another period.</p>}
      {tooManyMonths && <p role="alert" className="px-5 py-4 text-sm text-danger">Month by month shows up to 12 months. Choose a shorter period, or the Total layout.</p>}
      {error && <p role="alert" className="px-5 py-4 text-sm text-danger">{error}</p>}
      {data && (
        <Arrive>
          <div className="grid grid-cols-2 gap-3 px-5 py-4 lg:grid-cols-4">
            <Kpi label="Revenue" amount={data.revenue} compare={kpiCompare("revenue")} />
            <Kpi label="Gross profit" amount={data.grossProfit} compare={kpiCompare("grossProfit")} note={`Margin ${share(data.grossProfit, data.revenue)}`} />
            <Kpi label="Operating profit" amount={blocks.operatingProfit?.amount ?? 0} compare={kpiCompare("operatingProfit")} note={`Margin ${share(blocks.operatingProfit?.amount ?? 0, data.revenue)}`} />
            <Kpi label={data.netProfit < 0 ? "Net loss" : "Net profit"} amount={data.netProfit} compare={kpiCompare("netProfit")} note={`Margin ${share(data.netProfit, data.revenue)}`} />
          </div>
          <PnlTable data={data} onOpenAccount={onOpenAccount} />
          <div className="space-y-1 px-5 py-3 text-[13px] text-ink-600">
            {onOpenAccount && <p>Select an account to see its entries for the same dates.</p>}
            {data.manualJournals > 0 && <p>Includes {data.manualJournals === 1 ? "1 journal" : `${data.manualJournals} journals`} posted by hand in this period.</p>}
            <p>
              Which accounts are direct costs, operating expenses, finance costs or corporate tax is set on each account
              {onOpenChart ? <> in <button type="button" onClick={onOpenChart} className="font-semibold text-brand-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600">Chart of accounts</button>.</> : " in the chart of accounts."}
            </p>
          </div>
          {data.taxEstimate && <TaxNote tax={data.taxEstimate} />}
        </Arrive>
      )}
      {!data && !error && !tooManyMonths && <p className="px-5 pb-5 text-sm text-ink-600">Loading...</p>}
    </Card>
  );
}

function Sheet() {
  const today = todayInUae();
  const [asOf, setAsOf] = useState(today);
  const [data, setData] = useState<BalanceSheet | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    getBalanceSheet(asOf)
      .then((d) => !cancelled && setData(d))
      .catch((e) => !cancelled && setError(failure(e)));
    return () => {
      cancelled = true;
    };
  }, [asOf]);
  return (
    <Card>
      <CardHeader title={`Balance sheet as at ${formatDay(asOf)}`} description="What the company holds, what it owes, and the owners' share, at one date. Unpaid invoices appear as money owed to the company, and unpaid supplier bills as money the company owes."
        actions={data ? <Downloads make={(f) => downloadBalanceSheet(data.asOf, f)} name={`Balance_Sheet_${data.asOf}`} what="Balance sheet" /> : undefined} />
      <div className="px-5 py-4 sm:max-w-xs"><TextField label="As at" type="date" value={asOf} max={today} onChange={(e) => setAsOf(e.target.value)} /></div>
      {error && <p role="alert" className="px-5 pb-4 text-sm text-danger">{error}</p>}
      {data && (
        <Arrive>
          <div className="border-t border-line">
            <Group title="Assets" lines={data.assets} total={data.totalAssets} totalLabel="Total assets" strong />
            <Group title="Liabilities" lines={data.liabilities} total={data.totalLiabilities} totalLabel="Total liabilities" empty="None at this date." />
            <Group title="Equity" lines={[...data.equity, { code: "", name: "Profit retained to date", amount: data.retainedProfit }]} total={data.totalEquity} totalLabel="Total equity" />
            <p className="flex items-baseline justify-between gap-3 border-t-2 border-ink-300 px-5 py-3 font-display text-base font-bold text-ink-900">
              <span>Total liabilities and equity</span>
              <span className="tabular-nums">AED {formatMoney(data.totalLiabilitiesAndEquity)}</span>
            </p>
            <p role="status" className={cx("flex items-center gap-2 px-5 py-3 text-sm", data.balanced ? "text-green-800" : "text-danger")}>
              {data.balanced ? <CheckCircle2 aria-hidden="true" size={16} /> : <XCircle aria-hidden="true" size={16} />}
              {data.balanced ? `Assets equal liabilities plus equity on ${formatDay(data.asOf)}.` : "Assets and liabilities plus equity differ. The books need attention."}
            </p>
            <p className="px-5 pb-4 text-[13px] text-ink-600">Profit retained is every revenue less every expense up to this date. There is no year-end closing yet.</p>
          </div>
        </Arrive>
      )}
      {!data && !error && <p className="px-5 pb-5 text-sm text-ink-600">Loading...</p>}
    </Card>
  );
}

/** The two statements an accountant signs, taken from the journals alone. */
export function StatementsTab({ which, pnlView, onPnlView, onOpenAccount, onOpenChart }: {
  which: "pl" | "sheet"; pnlView?: PnlView; onPnlView?: (v: PnlView) => void; onOpenAccount?: (accountId: number, from: string, to: string) => void; onOpenChart?: () => void;
}) {
  return which === "pl" ? <ProfitLoss view={pnlView} onView={onPnlView} onOpenAccount={onOpenAccount} onOpenChart={onOpenChart} /> : <Sheet />;
}
