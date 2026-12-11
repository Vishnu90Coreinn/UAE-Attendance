import { useState, type FormEvent } from "react";
import { CopyCheck, Layers, Plus, Ruler, X } from "lucide-react";
import type { EarlierCount, StageFigures } from "../../api/progressClaims";
import { TextField } from "../../components/TextField";
import { Button, IconButton, Select, cx } from "../../ui";
import { formatMoney } from "../invoices/invoiceMath";
import { metresOf, type MetreGrid } from "./metreMath";

interface MetreMarksProps {
  floors: string[];
  grid: MetreGrid;
  /** The parts with this claim's figures: one column each. */
  parts: StageFigures[];
  /** Floors of the project not on this claim yet. */
  addable: string[];
  earlier: readonly EarlierCount[];
  editable: boolean;
  onAdd: (floors: string[]) => void;
  onRemove: (floor: string) => void;
  onChange: (floor: string, part: number, value: string) => void;
  onSameAsFirst: (floor: string) => void;
}

const qty = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 2 });

/**
 * A floor ledger for running-metre claims: a row a floor, a column a priced part. Each column head carries the part's rate and
 * how its contract metres stand (certified before, this claim, left), so the LPO can be watched running down while typing.
 * On a phone each floor stacks into labelled fields.
 */
export function MetreMarks({ floors, grid, parts, addable, earlier, editable, onAdd, onRemove, onChange, onSameAsFirst }: MetreMarksProps) {
  const [other, setOther] = useState("");
  const columns = parts.length === 3 ? "md:grid-cols-[8rem_repeat(3,minmax(0,1fr))_5rem]" : "md:grid-cols-[8rem_repeat(2,minmax(0,1fr))_5rem]";
  const before = new Map(earlier.map((e) => [e.floor.toLowerCase(), [e.metres1 ?? 0, e.metres2 ?? 0, e.metres3 ?? 0]]));

  function addOther(event: FormEvent) {
    event.preventDefault();
    const name = other.trim();
    if (!name || floors.some((f) => f.toLowerCase() === name.toLowerCase())) return;
    onAdd([name]);
    setOther("");
  }

  return (
    <>
      {editable && (
        <div className="flex flex-wrap items-end gap-3 border-b border-line px-4 py-3">
          <div className="min-w-44 flex-1">
            <Select label="Add a floor" value="" onChange={(e) => e.target.value && onAdd([e.target.value])} disabled={addable.length === 0}>
              <option value="">{addable.length ? `${addable.length} project floor${addable.length === 1 ? "" : "s"}` : "No more project floors"}</option>
              {addable.map((f) => <option key={f} value={f}>{f}</option>)}
            </Select>
          </div>
          <form onSubmit={addOther} className="flex min-w-52 flex-1 items-end gap-2">
            <div className="min-w-0 flex-1">
              <TextField label="Or name another area" value={other} maxLength={60} placeholder="Roof, terrace, block B" onChange={(e) => setOther(e.target.value)} />
            </div>
            <Button type="submit" variant="secondary" icon={Plus} disabled={!other.trim()}>Add</Button>
          </form>
          {addable.length > 1 && <Button variant="secondary" icon={Layers} onClick={() => onAdd(addable)}>Add all {addable.length}</Button>}
        </div>
      )}

      {/* Column heads: what each part pays and where its contract metres stand. */}
      <div className={cx("hidden gap-3 border-b border-line bg-ink-50/60 px-4 py-3 md:grid", columns)}>
        <p className="self-end text-xs font-semibold uppercase tracking-wide text-ink-500">Floor</p>
        {parts.map((p, i) => {
          const done = p.lpoQty > 0 ? Math.min(100, (p.previousQty / p.lpoQty) * 100) : 0;
          const now = p.lpoQty > 0 ? Math.min(100 - done, (p.currentQty / p.lpoQty) * 100) : 0;
          return (
            <div key={i} className="flex min-w-0 flex-col justify-end">
              <p className="line-clamp-3 text-xs font-semibold leading-4 text-ink-900" title={p.label}>{p.label}</p>
              <p className="text-xs tabular-nums text-ink-500">AED {formatMoney(p.rate)} / LM</p>
              <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-ink-200" role="img"
                aria-label={`${p.label}: ${qty(p.previousQty)} LM certified before, ${qty(p.currentQty)} LM now, of ${qty(p.lpoQty)} LM`}>
                <div className="bg-ink-400" style={{ width: `${done}%` }} />
                <div className="bg-brand-500" style={{ width: `${now}%` }} />
              </div>
              <p className={cx("mt-1 text-xs tabular-nums", p.pendingQty < 0 ? "font-semibold text-danger" : "text-ink-600")}>
                {p.pendingQty < 0 ? `${qty(-p.pendingQty)} LM over` : `${qty(p.pendingQty)} LM left`}
              </p>
            </div>
          );
        })}
        <span />
      </div>

      {floors.length === 0 ? (
        <div className="px-4 py-12 text-center text-sm text-ink-600">
          <Ruler aria-hidden="true" className="mx-auto mb-2 text-ink-400" size={24} />
          {editable ? "Add a floor, then enter the metres done on it this month." : "No metres were entered on this claim."}
        </div>
      ) : (
        floors.map((floor) => {
          const row = grid[floor] ?? [];
          const claimed = before.get(floor.toLowerCase());
          const first = metresOf(row[0]);
          const differs = parts.some((_, i) => i > 0 && metresOf(row[i]) !== first);
          return (
            <section key={floor} aria-label={/^floor/i.test(floor) ? floor : `Floor ${floor}`}
              className={cx("grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-b border-line px-4 py-3 last:border-b-0", columns)}>
              <p className="truncate pt-2 font-display font-semibold text-ink-900" title={floor}>{floor}</p>
              {parts.map((p, i) => {
                const id = `metres-${floor}-${i}`.replace(/\s+/g, "-");
                const value = row[i] ?? "";
                return (
                  <div key={i} className="col-span-2 min-w-0 md:col-span-1">
                    <label htmlFor={id} className="mb-1 block text-xs font-medium text-ink-700 md:sr-only">{p.label}</label>
                    {editable ? (
                      <div className="relative">
                        <input id={id} type="number" min={0} step="0.01" inputMode="decimal" value={value} placeholder="0"
                          aria-label={`${floor}, ${p.label}, metres`} onFocus={(e) => e.target.select()} onChange={(e) => onChange(floor, i, e.target.value)}
                          className={cx(
                            "h-11 w-full rounded-md border pl-3 pr-10 text-right tabular-nums outline-none transition-colors focus-visible:border-brand-500 focus-visible:ring-2 focus-visible:ring-brand-200 md:h-10",
                            "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
                            metresOf(value) > 0 ? "border-brand-300 bg-brand-50 font-semibold text-brand-800" : "border-line bg-white text-ink-700 placeholder:text-ink-300",
                          )} />
                        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-ink-500">LM</span>
                      </div>
                    ) : (
                      <p className={cx("rounded-md py-2 pr-3 text-right tabular-nums", metresOf(value) > 0 ? "bg-brand-50 font-semibold text-brand-800" : "text-ink-300")}>
                        {qty(metresOf(value))} LM
                      </p>
                    )}
                    {claimed && claimed[i] > 0 && <p className="mt-0.5 text-right text-xs tabular-nums text-ink-500">{qty(claimed[i])} before</p>}
                  </div>
                );
              })}
              {editable && (
                <span className="col-start-2 row-start-1 flex items-center justify-end gap-0.5 md:col-start-auto md:row-start-auto">
                  <IconButton icon={CopyCheck} label={`Same as first on ${floor}`} disabled={first === 0 || !differs} onClick={() => onSameAsFirst(floor)} />
                  <IconButton icon={X} label={`Remove ${floor}`} onClick={() => onRemove(floor)} />
                </span>
              )}
            </section>
          );
        })
      )}

      {floors.length > 0 && (
        <dl className={cx("grid grid-cols-1 gap-x-3 gap-y-1 border-t-2 border-ink-300 bg-ink-50 px-4 py-2 text-sm tabular-nums", columns)}>
          <p className="font-semibold text-ink-900">Total this claim</p>
          {parts.map((p, i) => (
            <div key={i} className="flex justify-between gap-2 md:block md:text-right">
              <dt className="truncate text-ink-600 md:sr-only">{p.label}</dt>
              <dd className="shrink-0">
                <span className="font-semibold text-ink-900">{qty(p.currentQty)} LM</span>
                <span className="ml-2 text-xs text-ink-500 md:ml-0 md:block">AED {formatMoney(p.currentAmount)}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}
