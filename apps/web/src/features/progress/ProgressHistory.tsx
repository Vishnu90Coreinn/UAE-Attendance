import { useEffect, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, FileDown, FileSpreadsheet, History } from "lucide-react";
import { alignmentLabel, completionLabel, downloadHistoryCsv, downloadHistoryPdf, getHistory, wirLabel, type SiteDay, type SiteDelta, type SiteFloorChange, type SiteHistory, type SiteKpis } from "../../api/siteProgress";
import { Button, EmptyState, LoadingState, cx } from "../../ui";
import { saveBlob } from "../payroll/downloadPdf";
import { ActionFailure, LoadError } from "../workers/WorkersFeedback";
import { useAuth } from "../../contexts/AuthContext";
import { can } from "../../permissions";

export type ProgressView = "current" | "history";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500";

export function ViewSwitch({ view, onChange }: { view: ProgressView; onChange: (view: ProgressView) => void }) {
  return (
    <div role="group" aria-label="View" className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 md:inline-grid">
      {(
        [
          ["current", "Current status"],
          ["history", "Daily & monthly"],
        ] as const
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={view === value}
          onClick={() => onChange(value)}
          className={cx("min-h-11 rounded-lg px-4 text-sm font-semibold md:min-h-9", focus, view === value ? "bg-white text-ink-900 shadow-sm" : "text-ink-600 hover:text-ink-900")}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const thisMonth = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
const shift = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};
const monthName = (month: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(`${month}-01T00:00:00Z`));
const dayName = (date: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${date}T00:00:00Z`)).replace(",", "");

/** +4, −2 or 0: the sign is always written, so a correction never reads as new work. */
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
const tone = (n: number) => (n > 0 ? "text-ink-900" : n < 0 ? "text-red-800" : "text-ink-500");

type Measure = keyof SiteDelta;

/** What can be totalled and charted. `standing` is where the project stood after the month's last saved report. */
const MEASURES: { key: Measure; label: string; unit: string; standing: (kpis: SiteKpis) => string }[] = [
  { key: "frames", label: "Frames", unit: "frames", standing: (k) => `${k.totalFrames} installed` },
  { key: "glass", label: "Fixed glass", unit: "glass", standing: (k) => `${k.totalGlass} installed` },
  { key: "shutters", label: "Shutters", unit: "shutters", standing: (k) => `${k.totalShutters} installed` },
  { key: "completedFloors", label: "Floors done", unit: "floors done", standing: (k) => `${k.completedFloors} done` },
  { key: "approvedWir", label: "WIR approved", unit: "WIR approved", standing: (k) => `${k.approvedWir} approved` },
];

type Measures = typeof MEASURES;

/** A balustrade project records glass by apartment; it has no frames or shutters to total. */
const BALUSTRADE_MEASURES: Measures = [
  { key: "glass", label: "Glass installed", unit: "glass", standing: () => "on apartments" },
  ...MEASURES.filter((m) => m.key === "completedFloors" || m.key === "approvedWir"),
];

/** A balustrade history counts the apartments' glass where other projects count the floors' fixed glass. */
function balustradeHistory(history: SiteHistory): SiteHistory {
  const days = history.days.map((d) => ({
    ...d,
    change: { ...d.change, glass: d.apartmentGlass ?? 0 },
    floors: d.floors.map((f) => ({ ...f, frames: 0, glass: 0, shutters: 0 })),
  }));
  return { ...history, totals: { ...history.totals, glass: days.reduce((sum, d) => sum + d.change.glass, 0) }, days };
}

/** Date, the five measures and the open/close arrow: one set of columns shared by the heading, the days and their floors. */
const columns = (measures: Measures) =>
  cx("md:grid md:items-center md:gap-x-3", measures.length === 3 ? "md:grid-cols-[minmax(8rem,1fr)_repeat(3,minmax(0,6.5rem))_1.25rem]" : "md:grid-cols-[minmax(8rem,1fr)_repeat(5,minmax(0,6.5rem))_1.25rem]");

const isSunday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() === 0;
const daysIn = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
};

/** The month's totals. Each one is also the switch for what the chart below plots. */
function Totals({ history, measures, measure, onChange }: { history: SiteHistory; measures: Measures; measure: Measure; onChange: (measure: Measure) => void }) {
  const standing = history.days[0].kpis;
  return (
    <section aria-label="Month total" className={cx("grid grid-cols-2 gap-px border-b border-ink-200 bg-ink-200 sm:grid-cols-3", measures.length === 5 && "lg:grid-cols-5")}>
      {measures.map((m) => {
        const on = m.key === measure;
        return (
          <button
            key={m.key}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(m.key)}
            className={cx("relative min-w-0 px-4 py-3 text-left last:col-span-2 sm:last:col-span-1", "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500", on ? "bg-brand-50" : "bg-white hover:bg-ink-50")}
          >
            <span aria-hidden="true" className={cx("absolute inset-x-0 top-0 h-[3px]", on ? "bg-brand-600" : "bg-transparent")} />
            <span className="block text-xs font-semibold text-ink-700">{m.label}</span>
            <span className={cx("block text-3xl font-semibold leading-tight tabular-nums", tone(history.totals[m.key]))}>{signed(history.totals[m.key])}</span>
            <span className="block text-xs tabular-nums text-ink-600">{m.standing(standing)}</span>
          </button>
        );
      })}
    </section>
  );
}

const PLOT = 112;

/**
 * One column for every day of the month, so quiet days and gaps show as plainly as busy ones. Corrections hang below
 * the line in red, with the minus sign written.
 */
function MonthChart({ month, days, measures, measure, selected, onSelect }: { month: string; days: SiteDay[]; measures: Measures; measure: Measure; selected: string | null; onSelect: (date: string) => void }) {
  const { label, unit } = measures.find((m) => m.key === measure)!;
  const byDate = new Map(days.map((d) => [d.date, d]));
  const up = Math.max(0, ...days.map((d) => d.change[measure]));
  const down = Math.max(0, ...days.map((d) => -d.change[measure]));
  const scale = (PLOT - 18) / Math.max(up + down, 1);
  const below = down > 0 ? down * scale + 18 : 0;
  const above = PLOT - below;
  const all = daysIn(month);
  return (
    <figure className="border-b border-ink-200 px-3 pb-3 pt-3 sm:px-4">
      <figcaption className="mb-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-sm font-semibold text-ink-900">{label}, day by day</h3>
        <p className="flex items-center gap-3 text-xs text-ink-600">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-[2px] bg-amber-100" />
            Sunday
          </span>
          {days.some((d) => d.isOpening) && (
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 rounded-full border-2 border-brand-600" />
              First report
            </span>
          )}
        </p>
      </figcaption>
      <ol className="flex">
        {all.map((date, index) => {
          const day = byDate.get(date);
          const value = day?.change[measure] ?? 0;
          const size = value === 0 ? 0 : Math.max(3, Math.abs(value) * scale);
          const n = index + 1;
          const edge = index < 5 ? "left-0" : index > all.length - 6 ? "right-0" : "left-1/2 -translate-x-1/2";
          const text = day ? `${dayName(date)}: ${day.isOpening ? "first report" : `${signed(value)} ${unit}`}` : "";
          const column = (
            <>
              <span className="relative block" style={{ height: PLOT }}>
                <span aria-hidden="true" className="absolute inset-x-0 border-t border-ink-300" style={{ top: above }} />
                {value > 0 && (
                  <>
                    <span className="absolute inset-x-px mx-auto max-w-6 rounded-t-[4px] bg-brand-600" style={{ height: size, bottom: below }} />
                    <span className="absolute inset-x-0 hidden text-center text-xs font-semibold tabular-nums text-ink-900 sm:block" style={{ bottom: below + size + 1 }}>
                      {value}
                    </span>
                  </>
                )}
                {value < 0 && (
                  <>
                    <span className="absolute inset-x-px mx-auto max-w-6 rounded-b-[4px] bg-red-700" style={{ height: size, top: above }} />
                    <span className="absolute inset-x-0 hidden text-center text-xs font-semibold tabular-nums text-red-800 sm:block" style={{ top: above + size + 1 }}>
                      {signed(value)}
                    </span>
                  </>
                )}
                {day && value === 0 && (
                  <span
                    aria-hidden="true"
                    className={cx("absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full", day.isOpening ? "size-2.5 border-2 border-brand-600 bg-white" : "size-1.5 bg-ink-400")}
                    style={{ top: above }}
                  />
                )}
              </span>
              <span className={cx("mt-1 block h-4 text-center text-[0.6875rem] tabular-nums", day ? "font-semibold text-ink-900" : "text-ink-500")}>
                <span className={n === 1 || n % 5 === 0 ? "" : "hidden lg:inline"}>{n}</span>
              </span>
            </>
          );
          return (
            <li key={date} className={cx("group relative min-w-0 flex-1", isSunday(date) && "bg-amber-50")}>
              {day ? (
                <>
                  <button
                    type="button"
                    aria-label={text}
                    onClick={() => onSelect(date)}
                    className={cx("block w-full rounded-[3px]", focus, selected === date ? "bg-brand-100/70" : "hover:bg-brand-50")}
                  >
                    {column}
                  </button>
                  <span
                    aria-hidden="true"
                    className={cx("pointer-events-none absolute bottom-full z-20 mb-1 hidden whitespace-nowrap rounded border border-ink-300 bg-white px-2 py-1 text-xs font-medium text-ink-900 shadow-pop group-focus-within:block group-hover:block", edge)}
                  >
                    {text}
                  </span>
                </>
              ) : (
                column
              )}
            </li>
          );
        })}
      </ol>
    </figure>
  );
}

const statuses = (f: SiteFloorChange) =>
  [
    f.removed ? null : f.alignment && !(f.added && f.alignment === "NotComplete") ? alignmentLabel(f.alignment) : null,
    f.removed ? null : f.completion && !(f.added && f.completion === "NotStarted") ? completionLabel(f.completion) : null,
    f.removed ? null : f.wirStatus && !(f.added && f.wirStatus === "Pending") ? `WIR: ${wirLabel(f.wirStatus).replace(/^WIR: /, "")}` : null,
    f.remarksChanged ? "Site note updated" : null,
  ].filter(Boolean) as string[];

const counts = (change: Partial<Record<Measure, number>>, measures: Measures) =>
  measures.filter((m) => change[m.key]).map((m) => `${m.label} ${signed(change[m.key]!)}`);

/** One figure under its column heading. A dash keeps the unchanged ones quiet so the changes stand out. */
function Cell({ label, value, strong }: { label: string; value: number | null; strong: boolean }) {
  return (
    <span className={cx("hidden text-right tabular-nums md:block", value ? cx("font-semibold", tone(value)) : "text-ink-400", strong && "text-base")}>
      <span className="sr-only">{label} </span>
      {value ? signed(value) : "–"}
    </span>
  );
}

function Floor({ floor, measures }: { floor: SiteFloorChange; measures: Measures }) {
  const notes = statuses(floor);
  const figures = counts({ frames: floor.frames, glass: floor.glass, shutters: floor.shutters }, measures);
  return (
    <li className={cx("px-4 py-2 text-sm", columns(measures))}>
      <div className="min-w-0 md:pl-4">
        <p className="font-medium text-ink-900">
          {floor.floor}
          {floor.added ? " (added)" : floor.removed ? " (removed)" : ""}
        </p>
        {figures.length > 0 && <p className="tabular-nums text-ink-800 md:hidden">{figures.join(" · ")}</p>}
        {notes.length > 0 && <p className="text-xs text-ink-600">{notes.join(" · ")}</p>}
      </div>
      {measures.length === 5 && (
        <>
          <Cell label="Frames" value={floor.frames} strong={false} />
          <Cell label="Fixed glass" value={floor.glass} strong={false} />
          <Cell label="Shutters" value={floor.shutters} strong={false} />
        </>
      )}
    </li>
  );
}

function Day({ day, measures, open, onToggle }: { day: SiteDay; measures: Measures; open: boolean; onToggle: () => void }) {
  const expandable = day.floors.length > 0;
  const figures = counts(day.change, measures);
  const note = day.isOpening
    ? measures.length < 5
      ? "First report: where tracking started"
      : `First report, the starting figures: Frames ${day.kpis.totalFrames} · Fixed glass ${day.kpis.totalGlass} · Shutters ${day.kpis.totalShutters}`
    : !expandable
      ? "Saved with no change"
      : `${day.floors.length} ${day.floors.length === 1 ? "floor" : "floors"} updated`;
  const name = (
    <span className="block min-w-0 flex-1">
      <span className="block font-semibold text-ink-900">{dayName(day.date)}</span>
      <span className="block text-xs text-ink-600">
        {day.isOpening ? day.updatedBy : `${note} · ${day.updatedBy}`}
      </span>
    </span>
  );
  const row = cx("flex w-full items-start gap-3 px-4 py-2.5 text-left text-sm", columns(measures));
  return (
    <li id={`progress-day-${day.date}`} className="scroll-mt-24">
      {expandable ? (
        <button type="button" aria-expanded={open} onClick={onToggle} className={cx(row, "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500", open ? "bg-brand-50" : "hover:bg-ink-50")}>
          <span className="block min-w-0 flex-1">
            {name}
            {figures.length > 0 && <span className="mt-0.5 block font-medium tabular-nums text-ink-900 md:hidden">{figures.join(" · ")}</span>}
          </span>
          {measures.map((m) => (
            <Cell key={m.key} label={m.label} value={day.change[m.key]} strong />
          ))}
          <ChevronDown aria-hidden="true" size={16} className={cx("mt-1 shrink-0 text-ink-500 md:mt-0", open && "rotate-180")} />
        </button>
      ) : (
        <div className={cx(row, "flex-col !items-start gap-0.5 md:!items-center")}>
          {name}
          {day.isOpening && <p className={cx("text-xs text-ink-600", measures.length === 5 ? "md:col-span-6" : "md:col-span-4")}>{note}</p>}
        </div>
      )}
      {open && expandable && (
        <ul className="divide-y divide-ink-200 border-t border-ink-200 bg-ink-50">
          {day.floors.map((f) => (
            <Floor key={f.floor} floor={f} measures={measures} />
          ))}
        </ul>
      )}
    </li>
  );
}

/** What was recorded in a month: in total, across its days, and floor by floor. */
export function ProgressHistory({ projectId, projectName, balustrade = false }: { projectId: number; projectName: string; balustrade?: boolean }) {
  const { user: viewer } = useAuth();
  const current = thisMonth();
  const [month, setMonth] = useState(current);
  const [history, setHistory] = useState<SiteHistory | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [measure, setMeasure] = useState<Measure>(balustrade ? "glass" : "frames");
  const measures = balustrade ? BALUSTRADE_MEASURES : MEASURES;
  const [open, setOpen] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setHistory(null);
    setError(false);
    setFailure(null);
    setOpen(null);
    getHistory(projectId, month).then(
      (value) => !cancelled && setHistory(balustrade ? balustradeHistory(value) : value),
      () => !cancelled && setError(true),
    );
    return () => {
      cancelled = true;
    };
  }, [projectId, month, attempt, balustrade]);

  const select = (date: string) => {
    setOpen(date);
    document.getElementById(`progress-day-${date}`)?.scrollIntoView?.({ block: "nearest" });
  };
  const step = cx("inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-ink-700 hover:bg-brand-50 disabled:opacity-30 md:size-9", focus);
  const saved = history?.days.length ?? 0;

  async function download(kind: "pdf" | "csv") {
    setDownloading(true);
    setFailure(null);
    try {
      const blob = kind === "pdf" ? await downloadHistoryPdf(projectId, month) : await downloadHistoryCsv(projectId, month);
      const stem = projectName.replace(/[^A-Za-z0-9-]+/g, "_").replace(/^_+|_+$/g, "");
      saveBlob(blob, `SiteProgress_${stem}_${month}.${kind}`);
    } catch (problem) {
      setFailure(problem instanceof Error ? problem.message : "Could not download the file. Please try again.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl border border-ink-300 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-ink-200 px-2 py-1.5">
          <div className="flex items-center gap-1">
            <button type="button" className={step} aria-label="Previous month" onClick={() => setMonth(shift(month, -1))}>
              <ChevronLeft aria-hidden="true" size={18} />
            </button>
            <h2 aria-live="polite" className="min-w-36 text-center text-base font-semibold text-ink-900">
              {monthName(month)}
            </h2>
            <button type="button" className={step} aria-label="Next month" disabled={month >= current} onClick={() => setMonth(shift(month, 1))}>
              <ChevronRight aria-hidden="true" size={18} />
            </button>
          </div>
          {saved > 0 && (
            <div className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1.5 sm:w-auto sm:justify-end">
              <p className="px-2 text-sm text-ink-600">
                Updated on {saved} {saved === 1 ? "day" : "days"}
              </p>
              {can(viewer, "progress.export") && <div className="flex gap-2">
                <Button variant="secondary" icon={FileDown} aria-label={`Download ${monthName(month)} as PDF`} disabled={downloading} onClick={() => void download("pdf")}>
                  PDF
                </Button>
                <Button variant="secondary" icon={FileSpreadsheet} aria-label={`Download ${monthName(month)} as CSV`} disabled={downloading} onClick={() => void download("csv")}>
                  CSV
                </Button>
              </div>}
            </div>
          )}
        </div>

        {failure && (
          <div className="p-3">
            <ActionFailure message={failure} />
          </div>
        )}

        {error && (
          <div className="p-4">
            <LoadError message="Could not load the history." onRetry={() => setAttempt((n) => n + 1)} />
          </div>
        )}
        {!error && !history && (
          <div className="p-4">
            <LoadingState label="Loading history..." rows={4} />
          </div>
        )}
        {history && saved === 0 && <EmptyState icon={History} title="Nothing recorded this month" description="No report was saved for this project in this month. Use the arrows to look at another month." />}
        {history && saved > 0 && (
          <>
            <Totals history={history} measures={measures} measure={measure} onChange={setMeasure} />
            <MonthChart month={history.month} days={history.days} measures={measures} measure={measure} selected={open} onSelect={select} />
            <section aria-label="Day by day">
              <div aria-hidden="true" className={cx("hidden border-b border-ink-200 bg-ink-50 px-4 py-2 text-xs font-semibold text-ink-700", columns(measures))}>
                <span>Date</span>
                {measures.map((m) => (
                  <span key={m.key} className="text-right">
                    {m.label}
                  </span>
                ))}
              </div>
              <ul className="divide-y divide-ink-200">
                {history.days.map((day) => (
                  <Day key={day.date} day={day} measures={measures} open={open === day.date} onToggle={() => setOpen(open === day.date ? null : day.date)} />
                ))}
              </ul>
            </section>
          </>
        )}
      </div>
      {saved > 0 && <p className="text-sm text-ink-600">Each day is compared with the report saved before it, using the last save of that day. A minus figure is a correction.</p>}
    </div>
  );
}
