import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, CircleAlert, CircleCheck, Clock3, Plus, RefreshCw, type LucideIcon } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { getFinReport, type FinDashboard } from "../../api/finance";
import type { Load, TrendDay } from "./useDashboardData";
import { Arrive } from "../../ui";
import { clock, compact, focusClass, money, nothingRecorded, plural, shortDay, siteClosed, STATUS, type QuickAction } from "./helpers";

export function Skeleton({ height }: { height: number }) {
  return <div role="status" aria-label="Loading" style={{ height }} className="rounded bg-ink-100 motion-safe:animate-pulse" />;
}

function Failed() {
  return <p className="rounded bg-red-50 p-3 text-sm text-red-800">Could not load this section. Reload the page to try again.</p>;
}

const viewAll = `-my-2 inline-flex min-h-11 items-center gap-1 rounded px-2 text-sm font-semibold text-brand-700 hover:bg-brand-50 ${focusClass}`;

/** Every panel has the same frame: a sentence-case heading, an optional "View all", and the content. */
export function Panel({ title, to, note, children }: { title: string; to?: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col rounded-xl border border-ink-200 bg-white p-4">
      <header className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-ink-900">{title}</h2>
        {note && <div className="ml-auto text-right text-sm text-ink-600">{note}</div>}
        {to && (
          <Link to={to} className={viewAll} aria-label={`View all: ${title}`}>
            View all
          </Link>
        )}
      </header>
      {children}
    </section>
  );
}

/* ------------------------------------------------------------------ header */

/** Date and greeting on the left; one primary action and a "New" menu for the rest on the right. */
export function PageHeader({
  title,
  date,
  actions,
  updatedAt,
  refreshing,
  onRefresh,
}: {
  title: string;
  date: string;
  actions: QuickAction[];
  updatedAt: Date | null;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const primary = actions.find((a) => !a.done) ?? null;
  const done = actions.filter((a) => a.done);
  const rest = actions.filter((a) => a !== primary && !a.done);
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!menu.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink-600">{date}</p>
        <h1 className="text-balance font-display text-2xl font-semibold text-ink-900">{title}</h1>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          aria-label={updatedAt ? `Refresh figures. Last updated at ${clock.format(updatedAt)}` : "Refresh figures"}
          title={updatedAt ? `Updated ${clock.format(updatedAt)}` : "Refresh"}
          className={`inline-flex size-11 items-center justify-center rounded-md text-ink-600 transition-colors hover:bg-ink-100 hover:text-brand-700 disabled:cursor-wait ${focusClass}`}
        >
          <RefreshCw aria-hidden="true" size={16} className={refreshing ? "motion-safe:animate-spin" : ""} />
        </button>
        {done.map(({ label }) => (
          <button key={label} type="button" disabled className="inline-flex min-h-11 cursor-default items-center gap-1.5 rounded-md border border-ink-200 bg-ink-100 px-3 text-sm font-semibold text-ink-600">
            <CircleCheck aria-hidden="true" size={16} className="shrink-0 text-green-700" />
            {label}
          </button>
        ))}
        {rest.length > 0 && (
          <div ref={menu} className="relative" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-md border border-ink-300 bg-white px-3 text-sm font-semibold text-ink-800 hover:border-brand-500 hover:text-brand-700 ${focusClass}`}
            >
              <Plus aria-hidden="true" size={16} />
              New
              <ChevronDown aria-hidden="true" size={14} className={open ? "rotate-180" : ""} />
            </button>
            {open && (
              <ul role="menu" className="absolute right-0 z-30 mt-1 w-48 rounded-md border border-ink-300 bg-white p-1 shadow-pop">
                {rest.map(({ to, label, icon: Icon }) => (
                  <li key={label} role="none">
                    <Link
                      role="menuitem"
                      to={to}
                      onClick={() => setOpen(false)}
                      className={`flex min-h-11 items-center gap-2 rounded px-3 text-sm font-medium text-ink-800 hover:bg-brand-50 hover:text-brand-700 ${focusClass}`}
                    >
                      <Icon aria-hidden="true" size={16} />
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {primary && (
          <Link
            to={primary.to}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-md bg-brand-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-700 ${focusClass}`}
          >
            <primary.icon aria-hidden="true" size={16} className="shrink-0" />
            {primary.label}
          </Link>
        )}
      </div>
    </header>
  );
}

/* ------------------------------------------------------------ KPI cards */

export interface Figure {
  key: string;
  label: string;
  to: string;
  icon: LucideIcon;
  /** Tints the icon; the note beside the figure always says why in words. */
  tone?: "bad" | "warn" | "plain";
  state: "loading" | "error" | "ready";
  value: ReactNode;
  unit?: string;
  note?: ReactNode;
}

const ICON_TONE = { bad: "bg-red-50 text-red-700", warn: "bg-amber-50 text-amber-800", plain: "bg-brand-50 text-brand-700" } as const;

export function KpiRow({ figures }: { figures: Figure[] }) {
  return (
    <ul aria-label="Headline figures" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {figures.map(({ key, label, to, icon: Icon, tone = "plain", state, value, unit, note }) => (
        <li key={key} className="min-w-0">
          <Link to={to} className={`block h-full rounded-xl border border-ink-200 bg-white p-4 transition-colors hover:border-brand-400 ${focusClass}`}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-ink-600">{label}</p>
              <span className={`inline-flex size-9 shrink-0 items-center justify-center rounded-lg ${ICON_TONE[tone]}`}>
                <Icon aria-hidden="true" size={18} />
              </span>
            </div>
            {state === "loading" && <div className="mt-2"><Skeleton height={56} /></div>}
            {state === "error" && <p className="mt-2 text-sm text-red-800">Could not load.</p>}
            {state === "ready" && (
              <>
                <div className={`mt-1 break-words font-display text-2xl font-semibold tabular-nums ${tone === "bad" && typeof value === "string" && value.startsWith("−") ? "text-red-800" : "text-ink-900"}`}>
                  {unit && <span className="mr-1 text-sm font-medium text-ink-500">{unit}</span>}
                  {value}
                </div>
                {note && <p className="mt-0.5 text-sm text-ink-600">{note}</p>}
              </>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* ---------------------------------------------------------------- charts */

const AXIS = { tickLine: false, axisLine: false, tick: { fontSize: 12, fill: "var(--color-ink-500)" } } as const;

function Key({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className="size-2.5 shrink-0 rounded-sm" style={{ background: color }} />
      {label}
    </span>
  );
}

const MONEY_IN = "var(--color-brand-600)";
const MONEY_OUT = "var(--color-ink-300)";

export function MoneyChart({ state, onPick }: { state: Load<FinDashboard | null>; onPick?: (month: string) => void }) {
  const months = state.status === "ready" && state.value ? state.value.buckets.slice(-6) : [];
  const empty = months.every((m) => m.income === 0 && m.expense === 0);
  return (
    <Panel title="Money in and out" to="/finance">
      {state.status === "loading" && <Skeleton height={240} />}
      {state.status === "error" && <Failed />}
      {state.status === "ready" && empty && <p className="text-sm text-ink-600">No income or expenses recorded in the last 6 months.</p>}
      {state.status === "ready" && !empty && (
        <>
          <p aria-hidden="true" className="mb-2 flex gap-4 text-sm text-ink-700">
            <Key color={MONEY_IN} label="Money in" />
            <Key color={MONEY_OUT} label="Money out" />
            {onPick && <span className="ml-auto text-ink-500">Click a month to see its spending</span>}
          </p>
          <div aria-hidden="true" className="h-56 min-w-0">
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 224 }}>
              <BarChart accessibilityLayer={false}
                data={months}
                margin={{ top: 4, right: 0, bottom: 0, left: -12 }}
                barGap={4}
                className={onPick ? "cursor-pointer" : undefined}
                onClick={(e) => {
                  const month = e?.activeTooltipIndex == null ? undefined : months[Number(e.activeTooltipIndex)];
                  if (month) onPick?.(month.start.slice(0, 7));
                }}
              >
                <CartesianGrid vertical={false} stroke="var(--color-ink-200)" />
                <XAxis dataKey="label" {...AXIS} />
                <YAxis {...AXIS} tickFormatter={(v: number) => compact.format(v)} />
                <Tooltip itemStyle={{ color: "var(--color-ink-800)" }} cursor={{ fill: "var(--color-ink-100)" }} formatter={(v) => `AED ${money.format(Number(v))}`} />
                <Bar dataKey="income" name="Money in" fill={MONEY_IN} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                <Bar dataKey="expense" name="Money out" fill={MONEY_OUT} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <table className="sr-only">
            <caption>Money in and out by month, AED</caption>
            <thead><tr><th>Month</th><th>In</th><th>Out</th></tr></thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.start}><th>{m.label}</th><td>{money.format(m.income)}</td><td>{money.format(m.expense)}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Panel>
  );
}

const monthYearFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long", year: "numeric" });
const monthYear = (month: string) => monthYearFmt.format(new Date(`${month}-01T00:00:00Z`));

const SLICES = ["#257de0", "#f47230", "#00a884", "#d99a1e"];

/** The four largest categories, and everything else as one slice. */
export function spendingSlices(spending: FinDashboard["spending"]) {
  const sorted = [...spending].sort((a, b) => b.amount - a.amount);
  const top = sorted.slice(0, 4).map((s, i) => ({ name: s.name, amount: s.amount, share: s.share, color: SLICES[i] }));
  const rest = sorted.slice(4);
  if (rest.length) {
    top.push({ name: "Other", amount: rest.reduce((a, s) => a + s.amount, 0), share: Math.round(rest.reduce((a, s) => a + s.share, 0) * 10) / 10, color: "#b3bfc2" });
  }
  return top;
}

/** "12m", "5y", or a month as yyyy-MM. */
export type SpendingPeriod = string;

function rangeOf(period: SpendingPeriod, today: string) {
  // The report covers at most five years, so that is the longest choice offered.
  if (period === "5y") return { from: `${Number(today.slice(0, 4)) - 4}-01-01`, to: today };
  const [y, m] = period.split("-").map(Number);
  const end = `${period}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
  return { from: `${period}-01`, to: end < today ? end : today };
}

/**
 * Spending by category for the chosen period. The last 12 months come with the dashboard figures; a single month and
 * five years come from the finance report, so they are only offered to people who may see reports.
 */
export function SpendingDonut({
  state,
  period,
  onPeriod,
  months,
  today,
  canPick,
}: {
  state: Load<FinDashboard | null>;
  period: SpendingPeriod;
  onPeriod: (period: SpendingPeriod) => void;
  /** yyyy-MM, newest first. */
  months: string[];
  today: string;
  canPick: boolean;
}) {
  const chosen = canPick ? period : "12m";
  const [report, setReport] = useState<{ period: string; spending: FinDashboard["spending"] | null }>();
  useEffect(() => {
    if (chosen === "12m") return;
    let cancelled = false;
    const { from, to } = rangeOf(chosen, today);
    Promise.resolve(getFinReport(from, to)).then(
      (r) => !cancelled && setReport({ period: chosen, spending: r.expenseCategories }),
      () => !cancelled && setReport({ period: chosen, spending: null }),
    );
    return () => {
      cancelled = true;
    };
  }, [chosen, today, state]);

  const own = chosen === "12m";
  const loading = own ? state.status === "loading" : report?.period !== chosen;
  const failed = own ? state.status === "error" : !loading && report?.spending === null;
  const spending = own ? (state.status === "ready" ? state.value?.spending : undefined) : loading ? undefined : report?.spending;
  const slices = spending ? spendingSlices(spending) : [];
  const total = slices.reduce((a, s) => a + s.amount, 0);
  return (
    <Panel
      title="Where money went"
      note={
        canPick ? (
          <select
            aria-label="Spending period"
            value={period}
            onChange={(e) => onPeriod(e.target.value)}
            className={`min-h-11 rounded-md border border-ink-300 bg-white px-2 text-sm font-medium text-ink-800 ${focusClass}`}
          >
            {months.map((m) => <option key={m} value={m}>{monthYear(m)}</option>)}
            <option value="12m">Last 12 months</option>
            <option value="5y">Last 5 years</option>
          </select>
        ) : (
          "Last 12 months"
        )
      }
    >
      {loading && <Skeleton height={240} />}
      {failed && <Failed />}
      {!loading && !failed && slices.length === 0 && <p className="text-sm text-ink-600">No expenses recorded in this period.</p>}
      {slices.length > 0 && (
        <>
          <div aria-hidden="true" className="relative h-36">
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 300, height: 144 }}>
              <PieChart accessibilityLayer={false}>
                <Pie data={slices} dataKey="amount" nameKey="name" innerRadius="68%" outerRadius="100%" paddingAngle={1} isAnimationActive={false}>
                  {slices.map((s) => <Cell key={s.name} fill={s.color} />)}
                </Pie>
                <Tooltip itemStyle={{ color: "var(--color-ink-800)" }} formatter={(v) => `AED ${money.format(Number(v))}`} />
              </PieChart>
            </ResponsiveContainer>
            <p className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-display text-lg font-semibold text-ink-900">{compact.format(total)}</span>
              <span className="text-xs text-ink-600">AED spent</span>
            </p>
          </div>
          <ul className="mt-3 space-y-1 text-sm">
            {slices.map((s) => (
              <li key={s.name} className="flex items-center justify-between gap-3">
                <span className="inline-flex min-w-0 items-center gap-2 text-ink-700">
                  <span aria-hidden="true" className="size-2.5 shrink-0 rounded-sm" style={{ background: s.color }} />
                  <span className="truncate" title={s.name}>{s.name}</span>
                </span>
                <span className="font-semibold tabular-nums text-ink-900">{Math.round(s.share)}%</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

const HATCH = `repeating-linear-gradient(135deg, ${STATUS.open}55 0 3px, transparent 3px 7px)`;

/**
 * The last seven days, one bar per day for people present, on a scale from 0 to the head-count. The count and anything
 * out of the ordinary (absent, on leave) are written under each bar, so nothing depends on reading colours or hovering.
 */
export function AttendanceChart({ state, todayText }: { state: Load<TrendDay[]>; todayText: string }) {
  const days = state.status === "ready" ? state.value.slice(-7) : [];
  const max = Math.max(...days.map((d) => d.total), 1);
  const empty = days.every((d) => d.present + d.absent + d.onLeave === 0);
  return (
    <Panel title="Site attendance, last 7 days" to="/attendance" note={state.status === "ready" ? `Today: ${todayText.toLowerCase()}` : undefined}>
      {state.status === "loading" && <Skeleton height={200} />}
      {state.status === "error" && <Failed />}
      {state.status === "ready" && empty && <p className="text-sm text-ink-600">No attendance recorded in the last 7 days.</p>}
      {state.status === "ready" && !empty && (
        <>
          <p className="mb-3 text-right text-xs text-ink-600">Head-count {max}</p>
          <div className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2">
            <div aria-hidden="true" className="relative h-32 text-right text-xs tabular-nums text-ink-500">
              <span className="absolute right-0 top-0 -translate-y-1/2">{max}</span>
              <span className="absolute right-0 top-1/2 -translate-y-1/2">{Math.round(max / 2)}</span>
              <span className="absolute bottom-0 right-0 translate-y-1/2">0</span>
            </div>
            <div className="relative">
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-32">
                <span className="absolute inset-x-0 top-0 border-t border-dashed border-ink-200" />
                <span className="absolute inset-x-0 top-1/2 border-t border-dashed border-ink-200" />
                <span className="absolute inset-x-0 bottom-0 border-t border-ink-300" />
              </div>
              <ol className="relative grid grid-cols-7 gap-1.5 sm:gap-2">
                {days.map((day, index) => {
                  const today = index === days.length - 1;
                  const closed = siteClosed(day);
                  const unrecorded = !closed && nothingRecorded(day);
                  const label = closed
                    ? `${shortDay(day.date)}: ${day.holiday ?? "Sunday"}, site off`
                    : unrecorded
                      ? `${shortDay(day.date)}: not recorded`
                      : `${shortDay(day.date)}: ${day.present} present, ${day.absent} absent, ${day.onLeave} on leave`;
                  return (
                    <li key={day.date} title={label} className={`min-w-0 rounded text-center ${today ? "bg-brand-50" : ""}`}>
                      <span className="sr-only">{label}</span>
                      <span aria-hidden="true">
                        <span className="flex h-32 items-end justify-center px-1.5">
                          {unrecorded ? (
                            <span data-unrecorded className="block h-full w-full max-w-10 rounded-t-sm border border-dashed border-ink-300" style={{ backgroundImage: HATCH }} />
                          ) : (
                            <span data-bar={day.date} className="block w-full max-w-10 rounded-t-sm" style={{ height: `${(day.present / max) * 100}%`, background: STATUS.present }} />
                          )}
                        </span>
                        <span className={`mt-1 block text-xs ${today ? "font-semibold text-ink-900" : "text-ink-600"}`}>{today ? "Today" : shortDay(day.date).slice(0, 3)}</span>
                        <span className={`block text-sm font-semibold tabular-nums ${unrecorded ? "text-ink-500" : "text-ink-900"}`}>
                          {closed ? <span className="rounded-[3px] bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">{day.holiday ? "Holiday" : "Off"}</span> : unrecorded ? "–" : day.present}
                        </span>
                        <span className="block min-h-8 pb-1 text-xs font-medium leading-tight">
                          {day.absent > 0 && <span className="block text-red-800">{day.absent} absent</span>}
                          {day.onLeave > 0 && <span className="block text-ink-700">{day.onLeave} leave</span>}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        </>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ to do */

export interface Todo {
  key: string;
  /** "bad" is late, "warn" is due, "info" is coming up. */
  tone: "bad" | "warn" | "info";
  title: string;
  detail?: string;
  to: string;
}

const TODO_LIMIT = 4;

/** What needs doing, worst first, kept small beside the charts. */
export function TodoList({ items, loading, failed }: { items: Todo[]; loading: boolean; failed: boolean }) {
  const [all, setAll] = useState(false);
  const order = { bad: 0, warn: 1, info: 2 };
  const sorted = [...items].sort((a, b) => order[a.tone] - order[b.tone]);
  const shown = all ? sorted : sorted.slice(0, TODO_LIMIT);
  return (
    <Panel title="To do" note={!loading && sorted.length ? String(sorted.length) : undefined}>
      {loading && <Skeleton height={200} />}
      {!loading && failed && <p className="pb-2 text-sm text-red-800">Some items could not be loaded.</p>}
      {!loading && !failed && sorted.length === 0 && (
        <p className="flex items-center gap-2 text-sm font-medium text-ink-800">
          <CircleCheck aria-hidden="true" size={18} className="text-green-700" />
          All clear. Nothing needs you today.
        </p>
      )}
      {!loading && sorted.length > 0 && (
        <ul className="-mx-2 divide-y divide-ink-200">
          {shown.map(({ key, tone, title, detail, to }) => {
            const Icon = tone === "bad" ? CircleAlert : Clock3;
            return (
              <li key={key}>
                <Link to={to} className={`flex min-h-12 items-start gap-2.5 rounded px-2 py-2 hover:bg-brand-50 ${focusClass}`}>
                  <Icon aria-hidden="true" size={17} className={`mt-0.5 shrink-0 ${tone === "bad" ? "text-red-700" : tone === "warn" ? "text-amber-700" : "text-ink-500"}`} />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink-900">{title}</span>
                    {detail && <span className={`block text-sm ${tone === "bad" ? "text-red-800" : "text-ink-600"}`}>{detail}</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {!loading && sorted.length > TODO_LIMIT && (
        <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className={`mt-1 min-h-11 rounded text-sm font-semibold text-brand-700 hover:bg-brand-50 ${focusClass}`}>
          {all ? "Show fewer" : `Show ${sorted.length - TODO_LIMIT} more`}
        </button>
      )}
    </Panel>
  );
}
