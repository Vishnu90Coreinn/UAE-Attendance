import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { getFinChequeSummary, getFinReport, type FinCheque } from "../../api/finance";
import { focusClass } from "./helpers";
import { Skeleton } from "./panels";

type Tone = "bad" | "warn" | "plain";

export interface Fact {
  label: string;
  value: ReactNode;
  bad?: boolean;
}

export interface Figure {
  key: string;
  label: string;
  to: string;
  state: "loading" | "error" | "ready";
  /** A short word on how things stand, so it is never carried by colour alone. */
  status?: { text: string; tone: Tone };
  value: ReactNode;
  unit?: string;
  /** The value itself is bad news, such as an overdrawn balance. */
  alarm?: boolean;
  /** One line comparing or qualifying the figure. */
  compare?: ReactNode;
  /** Up to two figures that explain the headline. */
  facts?: Fact[];
}

const PILL: Record<Tone, string> = { bad: "bg-red-50 text-red-800", warn: "bg-amber-50 text-amber-900", plain: "bg-ink-100 text-ink-700" };

/** Every card has the same four parts in the same places: name and status, figure, comparison, two facts. */
export function KpiRow({ figures }: { figures: Figure[] }) {
  return (
    <ul aria-label="Headline figures" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {figures.map(({ key, label, to, state, status, value, unit, alarm, compare, facts }) => (
        <li key={key} className="min-w-0">
          <Link to={to} className={`flex h-full flex-col rounded-xl border border-ink-200 bg-white p-4 transition-colors hover:border-brand-400 ${focusClass}`}>
            <div className="flex min-h-6 items-center justify-between gap-2">
              <p className="truncate text-sm font-medium text-ink-600">{label}</p>
              {state === "ready" && status && <span className={`shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ${PILL[status.tone]}`}>{status.text}</span>}
            </div>
            {state === "loading" && <div className="mt-2"><Skeleton height={104} /></div>}
            {state === "error" && <p className="mt-2 text-sm text-red-800">Could not load.</p>}
            {state === "ready" && (
              <>
                <div className={`mt-1.5 break-words font-display text-2xl font-semibold tabular-nums ${alarm ? "text-red-800" : "text-ink-900"}`}>
                  {unit && <span className="mr-1 text-xs font-medium text-ink-500">{unit}</span>}
                  {value}
                </div>
                <p className="min-h-5 text-sm text-ink-600">{compare}</p>
                {facts && facts.length > 0 && (
                  <dl className="mt-auto space-y-1 border-t border-ink-200 pt-2.5 text-sm">
                    {facts.map((fact) => (
                      <div key={fact.label} className="flex items-baseline justify-between gap-3">
                        <dt className="min-w-0 text-ink-600">{fact.label}</dt>
                        <dd className={`shrink-0 font-semibold tabular-nums ${fact.bad ? "text-red-800" : "text-ink-900"}`}>{fact.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export interface CardFacts {
  /** How much cash and bank has moved since the 1st, including capital. Null when it cannot be worked out. */
  cashChange: number | null;
  /** The next cheque a customer has given that has not cleared. */
  cheque: FinCheque | null;
}

/** Extras shown on the cards. A failure leaves that line out rather than breaking the card. */
export function useCardFacts(may: { reports: boolean; cheques: boolean }, today: string, refreshKey: unknown): CardFacts {
  const [cashChange, setCashChange] = useState<number | null>(null);
  const [cheque, setCheque] = useState<FinCheque | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (may.reports) {
      Promise.resolve(getFinReport(`${today.slice(0, 7)}-01`, today))
        .then((r) => !cancelled && setCashChange(r?.totals ? r.totals.closing - r.totals.opening : null))
        .catch(() => {});
    }
    if (may.cheques) {
      Promise.resolve(getFinChequeSummary())
        .then((s) => !cancelled && setCheque(s?.next?.find((c) => c.direction === "Received") ?? null))
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [may.reports, may.cheques, today, refreshKey]);
  return { cashChange, cheque };
}
