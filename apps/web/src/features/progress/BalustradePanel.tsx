import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Check, ChevronDown, Copy, Plus, Ruler, Trash2 } from "lucide-react";
import type { SiteApartment } from "../../api/siteProgress";
import { Button, Card, IconButton, cx } from "../../ui";

interface BalustradePanelProps {
  /** The floors of the report, in order: apartments are created on these. */
  floors: string[];
  apartments: SiteApartment[];
  canEdit: boolean;
  /** Floors a supervisor may not change (a manager locked them). */
  lockedFloors: ReadonlySet<string>;
  onChange: (apartments: SiteApartment[]) => void;
}

const sameFloor = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** A floor is shown as its Site Progress name; only a bare number or code ("25", "3A") gets the word "Floor" in front. */
const floorLabel = (floor: string) => (/^\d+[a-z]?$/i.test(floor.trim()) ? `Floor ${floor.trim()}` : floor);
const metresText = (m: number) => m.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 3 });
const done = (a: SiteApartment) => a.glassInstalled >= a.glassTotal;

const FIELD =
  "h-10 w-full rounded-lg border border-line bg-white px-2.5 text-sm tabular-nums outline-none transition-colors focus-visible:border-brand-500 focus-visible:ring-2 focus-visible:ring-brand-200 disabled:bg-ink-50 disabled:text-ink-500";

/**
 * Balustrade by apartment, one line a floor. Open a floor to see its apartments, update the glass installed, or add more. A
 * floor reads as complete when every apartment has all its glass in, which is when it can be claimed in Progress Claims.
 * Edits join the report's other changes and are saved with "Save report".
 */
export function BalustradePanel({ floors, apartments, canEdit, lockedFloors, onChange }: BalustradePanelProps) {
  // Most projects have no balustrade: the panel stays one quiet line until apartments are wanted.
  const [started, setStarted] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());

  const withApartments = useMemo(() => floors.filter((f) => apartments.some((a) => sameFloor(a.floor, f))), [floors, apartments]);
  const toggle = (floor: string) => setOpen((o) => { const n = new Set(o); if (n.has(floor)) n.delete(floor); else n.add(floor); return n; });
  const show = (floor: string) => setOpen((o) => new Set(o).add(floor));

  const total = apartments.reduce((s, a) => s + a.glassTotal, 0);
  const installed = apartments.reduce((s, a) => s + a.glassInstalled, 0);
  const completeFloors = withApartments.filter((f) => apartments.filter((a) => sameFloor(a.floor, f)).every(done)).length;

  const replace = (target: SiteApartment, patch: Partial<SiteApartment>) => onChange(apartments.map((a) => (a === target ? { ...a, ...patch } : a)));
  const remove = (target: SiteApartment) => onChange(apartments.filter((a) => a !== target));

  if (apartments.length === 0 && (!canEdit || floors.length === 0)) return null;
  if (apartments.length === 0 && !started) {
    return (
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="text-sm text-ink-600">Balustrade? Track its glass and running metres apartment by apartment; a floor is claimed once all its apartments are done.</p>
        <Button variant="secondary" icon={Ruler} onClick={() => { setStarted(true); show(floors[0]); }}>Track balustrade apartments</Button>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1 border-b border-line p-4">
        <div className="min-w-0">
          <h2 className="font-display text-base font-semibold text-ink-900">Balustrade by apartment</h2>
          <p className="text-sm text-ink-600">Open a floor to update its glass or add apartments. A floor can be claimed once all its apartments are done.</p>
        </div>
        {apartments.length > 0 && (
          <p className="text-sm tabular-nums text-ink-600">
            <span className="font-semibold text-ink-900">{installed} of {total}</span> glass · <span className="font-semibold text-ink-900">{completeFloors} of {withApartments.length}</span> floors complete
          </p>
        )}
      </div>

      <ul className="divide-y divide-line">
        {floors.map((floor) => {
          const items = apartments.filter((a) => sameFloor(a.floor, floor));
          const glass = items.reduce((s, a) => s + a.glassTotal, 0);
          const inGlass = items.reduce((s, a) => s + a.glassInstalled, 0);
          const complete = items.length > 0 && items.every(done);
          const locked = lockedFloors.has(floor.toLowerCase());
          const editable = canEdit && !locked;
          const isOpen = open.has(floor);
          const panelId = `balustrade-${floor}`.replace(/\s+/g, "-");
          if (!canEdit && items.length === 0) return null;
          return (
            <li key={floor} aria-label={floorLabel(floor)} role="region">
              <button type="button" onClick={() => toggle(floor)} aria-expanded={isOpen} aria-controls={panelId}
                className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left hover:bg-ink-50/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-500">
                <ChevronDown aria-hidden="true" size={18} className={cx("shrink-0 text-ink-400 transition-transform", !isOpen && "-rotate-90")} />
                <span className="min-w-20 shrink-0 font-display font-semibold text-ink-900">{floorLabel(floor)}</span>
                {items.length === 0 ? (
                  <span className="text-sm text-ink-500">No apartments yet</span>
                ) : (
                  <>
                    <span className="flex min-w-24 flex-1 items-center gap-2">
                      <span className="h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-ink-100" role="img" aria-label={`${inGlass} of ${glass} glass installed`}>
                        <span className={cx("block h-full rounded-full", complete ? "bg-emerald-500" : "bg-brand-500")} style={{ width: `${glass > 0 ? (inGlass * 100) / glass : 0}%` }} />
                      </span>
                    </span>
                    <span className={cx("inline-flex items-center gap-1 text-sm", complete ? "font-semibold text-emerald-700" : "text-ink-700")}>
                      {complete && <Check aria-hidden="true" size={14} />}
                      {complete ? "Floor complete" : `${items.filter(done).length} of ${items.length} apartments done`}
                    </span>
                    <span className="ml-auto text-sm tabular-nums text-ink-600">{inGlass} of {glass} glass · {metresText(items.reduce((s, a) => s + a.metres, 0))} LM</span>
                  </>
                )}
                {locked && <span className="text-xs font-medium text-ink-600">Locked by a manager</span>}
              </button>

              {isOpen && (
                <div id={panelId} className="border-t border-line bg-ink-50/40 px-4 pb-4 pt-2">
                  {items.length > 0 && (
                    <>
                      <div className="hidden grid-cols-[4.5rem_minmax(0,1fr)_7.5rem_2.5rem] gap-3 px-1 pb-1 text-xs font-semibold uppercase tracking-wide text-ink-500 md:grid">
                        <span>Apartment</span><span>Glass installed</span><span className="text-right">Metres (LM)</span><span />
                      </div>
                      <ul className="divide-y divide-line rounded-xl border border-line bg-white">
                        {items.map((a) => {
                          const label = `${floorLabel(floor)}, apartment ${a.apartment}`;
                          return (
                            <li key={a.apartment} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 px-3 py-2.5 md:grid-cols-[4.5rem_minmax(0,1fr)_7.5rem_2.5rem]">
                              <span className="flex items-center gap-1.5 font-display font-semibold text-ink-900">
                                {done(a) && <Check aria-label="Done" size={14} className="text-emerald-600" />}
                                {a.apartment}
                              </span>
                              {editable ? <IconButton icon={Trash2} label={`Remove ${label}`} tone="danger" className="md:order-last" onClick={() => remove(a)} /> : <span className="md:order-last" />}
                              <div className="col-span-2 flex items-center gap-1.5 md:col-span-1">
                                <input type="number" min={0} max={a.glassTotal} inputMode="numeric" aria-label={`${label}, glass installed`} disabled={!editable}
                                  value={a.glassInstalled} onFocus={(e) => e.target.select()}
                                  onChange={(e) => replace(a, { glassInstalled: Math.max(0, Math.min(a.glassTotal, Math.trunc(Number(e.target.value) || 0))) })}
                                  className={cx(FIELD, "w-20! text-center font-semibold", done(a) ? "text-emerald-700" : "text-ink-900")} />
                                <span className="whitespace-nowrap text-sm text-ink-600">of {a.glassTotal}</span>
                                {editable && !done(a) && (
                                  <>
                                    <button type="button" aria-label={`${label}: add one glass`} onClick={() => replace(a, { glassInstalled: a.glassInstalled + 1 })}
                                      className="h-10 min-w-10 rounded-lg border border-line bg-white px-2 text-sm font-semibold text-ink-700 hover:bg-ink-50">+1</button>
                                    <button type="button" aria-label={`${label}: all glass installed`} onClick={() => replace(a, { glassInstalled: a.glassTotal })}
                                      className="h-10 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100">All</button>
                                  </>
                                )}
                              </div>
                              <div className="col-span-2 md:col-span-1">
                                <input type="text" inputMode="decimal" aria-label={`${label}, running metres`} disabled={!editable} key={`${a.apartment}-${a.metres}`}
                                  defaultValue={a.metres === 0 ? "" : a.metres} placeholder="0"
                                  onBlur={(e) => {
                                    const next = Math.max(0, Math.round((Number(e.target.value) || 0) * 1000) / 1000);
                                    if (next !== a.metres) replace(a, { metres: next });
                                  }}
                                  className={cx(FIELD, "text-right")} />
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </>
                  )}
                  {editable && <AddRow floor={floor} apartments={apartments} sources={withApartments.filter((f) => !sameFloor(f, floor))} count={items.length} onChange={onChange} />}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** The last line of an open floor: type an apartment, press Enter, and the next one is ready. */
function AddRow({ floor, apartments, sources, count, onChange }: {
  floor: string; apartments: SiteApartment[]; sources: string[]; count: number; onChange: (apartments: SiteApartment[]) => void;
}) {
  const [number, setNumber] = useState("");
  const [glass, setGlass] = useState("20");
  const [metres, setMetres] = useState("");
  const [from, setFrom] = useState("");
  const [error, setError] = useState<string | null>(null);
  const numberField = useRef<HTMLInputElement>(null);
  const row = useRef<HTMLFormElement>(null);

  // New rows push this line down: keep it in sight, clear of the "Unsaved changes" bar.
  const before = useRef(count);
  useEffect(() => {
    if (count > before.current) row.current?.scrollIntoView({ block: "nearest" });
    before.current = count;
  }, [count]);

  function add(event: FormEvent) {
    event.preventDefault();
    const name = number.trim();
    const n = Math.trunc(Number(glass));
    const m = Math.round((Number(metres) || 0) * 1000) / 1000;
    if (name === "") return setError("Enter the apartment number.");
    if (name.length > 20) return setError("The apartment number can be 20 characters at most.");
    if (apartments.some((a) => sameFloor(a.floor, floor) && sameFloor(a.apartment, name))) return setError(`Apartment ${name} is already on this floor.`);
    if (!Number.isFinite(n) || n < 1) return setError("Enter how many glass panels the apartment has.");
    if (m < 0) return setError("Metres can't be negative.");
    setError(null);
    onChange([...apartments, { floor, apartment: name, glassTotal: n, glassInstalled: 0, metres: m }]);
    setNumber("");
    setMetres("");
    numberField.current?.focus();
  }

  function copy() {
    const source = apartments.filter((a) => sameFloor(a.floor, from));
    if (source.length === 0) return;
    onChange([...apartments, ...source.map((a) => ({ ...a, floor, glassInstalled: 0 }))]);
  }

  return (
    <div className="mt-3 scroll-mb-32">
      {count === 0 && sources.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-ink-700">
          <label className="flex items-center gap-2">Same as another floor?
            <select value={from} onChange={(e) => setFrom(e.target.value)} className={cx(FIELD, "w-auto min-w-32")} aria-label="Copy apartments from">
              <option value="">Choose a floor</option>
              {sources.map((f) => <option key={f} value={f}>{floorLabel(f)}</option>)}
            </select>
          </label>
          <Button variant="secondary" size="sm" icon={Copy} onClick={copy} disabled={!from}>Copy its apartments</Button>
        </div>
      )}
      <form ref={row} onSubmit={add} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[minmax(6rem,1fr)_6rem_8rem_auto]">
        <label className="block text-xs font-medium text-ink-700">{count === 0 ? "First apartment" : "Add an apartment"}
          <input ref={numberField} aria-label="Apartment no." value={number} onChange={(e) => setNumber(e.target.value)} placeholder="e.g. 4&5" maxLength={20} className={cx(FIELD, "mt-1")} />
        </label>
        <label className="block text-xs font-medium text-ink-700">Glass Nos
          <input aria-label="Glass Nos" type="number" min={1} value={glass} onChange={(e) => setGlass(e.target.value)} className={cx(FIELD, "mt-1")} />
        </label>
        <label className="block text-xs font-medium text-ink-700">Metres (LM)
          <input aria-label="Metres (LM)" type="text" inputMode="decimal" value={metres} onChange={(e) => setMetres(e.target.value)} placeholder="23.882" className={cx(FIELD, "mt-1")} />
        </label>
        <Button type="submit" icon={Plus} className="col-span-2 sm:col-span-1">Add</Button>
      </form>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}
