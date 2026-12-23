import { AlertTriangle, CheckCheck, Lock, Ruler } from "lucide-react";
import type { BalustradeApartment, BalustradeFloor } from "../../api/progressClaims";
import { Link } from "react-router-dom";
import { cx } from "../../ui";
import { metresText } from "./metreMath";

interface FloorPickerProps {
  /** The LPO's Site Progress project, named in the empty state. */
  projectName?: string;
  /** Floors with apartments in Site Progress, with what can be claimed on each now. */
  floors: BalustradeFloor[];
  /** The floors on this claim. */
  chosen: string[];
  editable: boolean;
  /** What a saved claim holds, shown when its floors are no longer listed (claimed since) or the claim is read-only. */
  claimedApartments: Record<string, BalustradeApartment[]>;
  onToggle: (floor: string) => void;
  onChooseReady: () => void;
}

const floorName = (floor: string) => (/^\d+[a-z]?$/i.test(floor.trim()) ? `Floor ${floor.trim()}` : floor);

/**
 * The floors of a balustrade LPO. Apartments, glass and metres come from Site Progress. A floor need not be finished to be
 * claimed: it bills the glass installed so far, less what earlier claims billed, and all four parts are claimed together.
 * A floor with nothing new to bill says why, so nobody has to guess why it can't be ticked.
 */
export function FloorPicker({ projectName, floors, chosen, editable, claimedApartments, onToggle, onChooseReady }: FloorPickerProps) {
  const on = new Set(chosen.map((f) => f.toLowerCase()));
  // A saved claim keeps its floors even when they have since been claimed or changed in Site Progress.
  const rows = [
    ...floors.map((f) => ({ ...f, apartments: on.has(f.floor.toLowerCase()) && claimedApartments[f.floor] ? claimedApartments[f.floor] : f.apartments })),
    ...chosen.filter((c) => !floors.some((f) => f.floor.toLowerCase() === c.toLowerCase())).map((c) => {
      const apartments = claimedApartments[c] ?? [];
      return { floor: c, complete: true, claimed: false, metres: apartments.reduce((s, a) => s + a.metres, 0), apartments, totalMetres: undefined, claimedMetres: undefined };
    }),
  ];
  const visible = editable ? rows : rows.filter((r) => on.has(r.floor.toLowerCase()));
  const ready = floors.filter((f) => !f.claimed && f.metres > 0 && !on.has(f.floor.toLowerCase()));

  if (visible.length === 0) {
    return (
      <div className="px-4 py-12 text-center text-sm text-ink-600">
        <Ruler aria-hidden="true" className="mx-auto mb-2 text-ink-400" size={24} />
        {editable ? (
          <>
            <p>{projectName ? `No floor of ${projectName} has apartments in Site Progress yet.` : "No floor has apartments in Site Progress yet."}</p>
            <p className="mt-1">Add the apartments there first, then come back to claim the floors.</p>
            <Link to="/progress" className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-line bg-white px-4 font-medium text-brand-700 hover:bg-ink-50">Open Site Progress</Link>
          </>
        ) : "No floors were chosen on this claim."}
      </div>
    );
  }

  return (
    <>
      {editable && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <p className="text-sm text-ink-600">
            {ready.length > 0
              ? `${ready.length} floor${ready.length === 1 ? " has" : "s have"} glass installed that is not claimed yet.`
              : chosen.length > 0 ? "Every floor with unclaimed glass is on this claim." : "No floor has unclaimed glass right now."}
          </p>
          <button type="button" disabled={ready.length === 0} onClick={onChooseReady}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-sm font-medium text-ink-800 hover:bg-ink-50 disabled:opacity-50">
            <CheckCheck aria-hidden="true" size={16} /> Choose all {ready.length || ""} ready
          </button>
        </div>
      )}
      <ul className="divide-y divide-line">
        {visible.map((f) => {
          const checked = on.has(f.floor.toLowerCase());
          const open = f.apartments.filter((a) => a.glassInstalled < a.glassTotal).length;
          const blocked = !checked && (f.claimed || f.metres <= 0);
          const part = !f.complete && f.metres > 0;
          const id = `claim-floor-${f.floor}`.replace(/\s+/g, "-");
          const why = f.claimed
            ? "Claimed before"
            : f.metres <= 0
              ? (f.totalMetres ?? 1) <= 0 ? "No metres entered" : "No new glass installed to claim"
              : part
                ? `Part claim: ${open} of ${f.apartments.length} apartment${f.apartments.length === 1 ? "" : "s"} still to finish`
                : null;
          return (
            <li key={f.floor} className={cx(blocked && "bg-ink-50/50")}>
              <label htmlFor={id} className={cx("flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3", editable && !blocked && "cursor-pointer hover:bg-ink-50/60")}>
                <input id={id} type="checkbox" checked={checked} disabled={!editable || blocked} onChange={() => onToggle(f.floor)}
                  className="size-5 shrink-0 accent-brand-600 disabled:opacity-40" />
                <span className={cx("min-w-24 font-display font-semibold", blocked ? "text-ink-500" : "text-ink-900")}>{floorName(f.floor)}</span>
                {why ? (
                  <span className={cx("inline-flex items-center gap-1 text-xs font-medium", f.claimed ? "text-ink-600" : "text-amber-800")}>
                    {f.claimed ? <Lock aria-hidden="true" size={12} /> : <AlertTriangle aria-hidden="true" size={12} />}{why}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800"><CheckCheck aria-hidden="true" size={12} /> Complete</span>
                )}
                <span className="ml-auto text-sm tabular-nums text-ink-700">
                  {f.apartments.length} apartment{f.apartments.length === 1 ? "" : "s"} · <span className="font-semibold text-ink-900">{metresText(f.metres)} LM</span>
                  {f.totalMetres != null && f.totalMetres > f.metres && <span className="text-ink-500"> of {metresText(f.totalMetres)}</span>}
                </span>
              </label>
              <details className="px-4 pb-3 pl-[3.25rem]">
                <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-brand-700 hover:underline">See the apartments</summary>
                <table className="mt-2 w-full max-w-lg text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-ink-500">
                      <th className="py-1 pr-3 font-semibold">Apt</th><th className="py-1 pr-3 text-right font-semibold">Glass</th><th className="py-1 text-right font-semibold">To claim (LM)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {f.apartments.map((a) => (
                      <tr key={a.apartment} className="border-t border-line tabular-nums">
                        <td className="py-1 pr-3 font-medium text-ink-900">{a.apartment}</td>
                        <td className={cx("py-1 pr-3 text-right", a.glassInstalled >= a.glassTotal ? "text-emerald-700" : "text-amber-700")}>{a.glassTotal > 0 ? `${a.glassInstalled} of ${a.glassTotal}` : "—"}</td>
                        <td className="py-1 text-right text-ink-800">{metresText(a.metres)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </li>
          );
        })}
      </ul>
    </>
  );
}
