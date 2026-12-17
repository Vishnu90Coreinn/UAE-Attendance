import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Check, ChevronDown, Copy, Minus, Pencil, Plus, Ruler, Trash2 } from "lucide-react";
import type { SiteApartment } from "../../api/siteProgress";
import { Button, Card, IconButton, cx } from "../../ui";

interface BalustradePanelProps {
  /** The floors of the report, in order: apartments are created on these. */
  floors: string[];
  apartments: SiteApartment[];
  /** May update the glass installed (the Site Progress "Update floors" right). */
  canEdit: boolean;
  /** May set apartments up: add, remove, change glass count and metres (the "Set up apartments" right). */
  canSetup: boolean;
  /** Floors a supervisor may not change (a manager locked them). */
  lockedFloors: ReadonlySet<string>;
  onChange: (apartments: SiteApartment[]) => void;
}

type Mode = "update" | "edit";

const sameFloor = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** A floor is shown as its Site Progress name; only a bare number or code ("25", "3A") gets the word "Floor" in front. */
const floorLabel = (floor: string) => (/^\d+[a-z]?$/i.test(floor.trim()) ? `Floor ${floor.trim()}` : floor);
const metresText = (m: number) => m.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 3 });
const done = (a: SiteApartment) => a.glassInstalled >= a.glassTotal;
/** More panels than this and the tiles give way to a progress bar: a row of 80 squares says nothing. */
const MAX_TILES = 40;

const FIELD =
  "h-11 w-full rounded-lg border border-line bg-white px-2.5 text-sm tabular-nums outline-none transition-colors focus-visible:border-brand-500 focus-visible:ring-2 focus-visible:ring-brand-200 disabled:bg-ink-50 disabled:text-ink-500 md:h-10";

/**
 * Balustrade by apartment, one line a floor. Open a floor and each apartment is a card with a square for every glass panel:
 * tap a square to fill up to it. "Update glass" is the daily job; "Edit apartments" is setup (glass count, metres, add, remove).
 * A floor reads as complete when every apartment has all its glass in. Progress Claims bills the glass installed so far, so a floor need not be complete to be claimed.
 * Edits join the report's other changes and are saved with "Save report".
 */
export function BalustradePanel({ floors, apartments, canEdit, canSetup, lockedFloors, onChange }: BalustradePanelProps) {
  // Most projects have no balustrade: the panel stays one quiet line until apartments are wanted.
  const [started, setStarted] = useState(false);
  const [mode, setMode] = useState<Mode>("update");
  const [open, setOpen] = useState<Set<string>>(new Set());

  const withApartments = useMemo(() => floors.filter((f) => apartments.some((a) => sameFloor(a.floor, f))), [floors, apartments]);
  const toggle = (floor: string) => setOpen((o) => { const n = new Set(o); if (n.has(floor)) n.delete(floor); else n.add(floor); return n; });
  const show = (floor: string) => setOpen((o) => new Set(o).add(floor));

  const total = apartments.reduce((s, a) => s + a.glassTotal, 0);
  const installed = apartments.reduce((s, a) => s + a.glassInstalled, 0);
  const completeFloors = withApartments.filter((f) => apartments.filter((a) => sameFloor(a.floor, f)).every(done)).length;

  const replace = (target: SiteApartment, patch: Partial<SiteApartment>) => onChange(apartments.map((a) => (a === target ? { ...a, ...patch } : a)));
  const remove = (target: SiteApartment) => onChange(apartments.filter((a) => a !== target));

  if (apartments.length === 0 && (!canSetup || floors.length === 0)) return null;
  if (apartments.length === 0 && !started) {
    return (
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="text-sm text-ink-600">Balustrade? Track its glass and running metres apartment by apartment; a floor can be claimed for the glass installed so far.</p>
        <Button variant="secondary" icon={Ruler} onClick={() => { setStarted(true); setMode("edit"); show(floors[0]); }}>Track balustrade apartments</Button>
      </Card>
    );
  }
  // With nothing to update yet the only useful screen is the one that adds apartments.
  const current: Mode = apartments.length === 0 ? "edit" : canSetup ? mode : "update";

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-line p-4">
        <div className="min-w-0">
          <h2 className="font-display text-base font-semibold text-ink-900">Balustrade by apartment</h2>
          {apartments.length > 0 && (
            <p className="text-sm tabular-nums text-ink-600">
              <span className="font-semibold text-ink-900">{installed} of {total}</span> glass installed · <span className="font-semibold text-ink-900">{completeFloors} of {withApartments.length}</span> floors complete
            </p>
          )}
        </div>
        {canEdit && canSetup && apartments.length > 0 && (
          <div role="group" aria-label="What to do" className="inline-flex rounded-xl border border-line bg-ink-50 p-1">
            {([["update", "Update glass", Check], ["edit", "Edit apartments", Pencil]] as const).map(([value, label, Icon]) => (
              <button key={value} type="button" aria-pressed={current === value} onClick={() => setMode(value)}
                className={cx("inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500",
                  current === value ? "bg-white text-ink-900 shadow-sm" : "text-ink-600 hover:text-ink-900")}>
                <Icon aria-hidden="true" size={15} />{label}
              </button>
            ))}
          </div>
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
          if (!canSetup && items.length === 0) return null;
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
                      <span className="h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-ink-100" role="img" aria-label={`${floorLabel(floor)}: ${inGlass} of ${glass} glass installed`}>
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
                <div id={panelId} className="border-t border-line bg-ink-50/40 px-4 pb-4 pt-3">
                  {items.length > 0 && current === "update" && (
                    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {items.map((a) => <GlassCard key={a.apartment} floor={floor} apartment={a} editable={editable} onChange={(installed) => replace(a, { glassInstalled: installed })} />)}
                    </ul>
                  )}
                  {items.length > 0 && current === "edit" && (
                    <>
                      <div className="hidden grid-cols-[4.5rem_6rem_minmax(0,1fr)_2.5rem] items-end gap-3 px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-ink-500 md:grid">
                        <span>Apartment</span><span>Glass Nos</span><span>Metres (LM)</span><span />
                      </div>
                      <ul className="divide-y divide-line rounded-xl border border-line bg-white">
                        {items.map((a) => {
                          const label = `${floorLabel(floor)}, apartment ${a.apartment}`;
                          return (
                            <li key={a.apartment} className="grid grid-cols-2 items-center gap-x-3 gap-y-2 px-3 py-2.5 md:grid-cols-[4.5rem_6rem_minmax(0,1fr)_2.5rem]">
                              <span className="font-display font-semibold text-ink-900">{a.apartment}</span>
                              {editable ? <IconButton icon={Trash2} label={`Remove ${label}`} tone="danger" className="justify-self-end md:order-last" onClick={() => remove(a)} /> : <span className="md:order-last" />}
                              <label className="text-xs text-ink-600 md:text-[0px]">
                                <span className="md:sr-only">Glass Nos</span>
                                <input type="number" min={1} max={99999} inputMode="numeric" aria-label={`${label}, glass total`} disabled={!editable} value={a.glassTotal}
                                  onFocus={(e) => e.target.select()}
                                  onChange={(e) => { const n = Math.max(1, Math.min(99999, Math.trunc(Number(e.target.value) || 1))); replace(a, { glassTotal: n, glassInstalled: Math.min(a.glassInstalled, n) }); }}
                                  className={cx(FIELD, "mt-1 md:mt-0")} />
                              </label>
                              <label className="text-xs text-ink-600">
                                <span className="md:sr-only">Metres (LM)</span>
                                <input type="text" inputMode="decimal" aria-label={`${label}, running metres`} disabled={!editable} key={`${a.apartment}-${a.metres}`}
                                  defaultValue={a.metres === 0 ? "" : a.metres} placeholder="0"
                                  onBlur={(e) => {
                                    const next = Math.max(0, Math.round((Number(e.target.value) || 0) * 1000) / 1000);
                                    if (next !== a.metres) replace(a, { metres: next });
                                  }}
                                  className={cx(FIELD, "mt-1 md:mt-0 md:max-w-40")} />
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    </>
                  )}
                  {editable && canSetup && current === "edit" && <AddRow floor={floor} apartments={apartments} sources={withApartments.filter((f) => !sameFloor(f, floor))} count={items.length} onChange={onChange} />}
                  {items.length === 0 && current !== "edit" && <p className="text-sm text-ink-600">No apartments on this floor yet.</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/**
 * One apartment: a square for every glass panel. Tap a square to fill up to it (tap the last filled one again to take it back),
 * or use the buttons underneath, which are also the keyboard route and the comfortable target on a phone.
 */
function GlassCard({ floor, apartment: a, editable, onChange }: { floor: string; apartment: SiteApartment; editable: boolean; onChange: (installed: number) => void }) {
  const label = `${floorLabel(floor)}, apartment ${a.apartment}`;
  const full = done(a);
  const step = (by: number) => onChange(Math.max(0, Math.min(a.glassTotal, a.glassInstalled + by)));
  return (
    <li className={cx("rounded-2xl border p-3 transition-colors", full ? "border-emerald-200 bg-emerald-50/60" : "border-line bg-white")}>
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="flex items-center gap-1.5 font-display font-semibold text-ink-900">
          {full && <Check aria-label="Done" size={15} className="text-emerald-600" />}
          Apt {a.apartment}
        </h4>
        <p className="tabular-nums text-sm text-ink-600" aria-live="polite">
          <span className={cx("text-lg font-semibold", full ? "text-emerald-700" : "text-ink-900")}>{a.glassInstalled}</span> of {a.glassTotal}
        </p>
      </div>

      {a.glassTotal <= MAX_TILES ? (
        <div role="group" aria-label={`${label}, glass panels`} className="mt-2.5 flex flex-wrap gap-1.5">
          {Array.from({ length: a.glassTotal }, (_, i) => {
            const filled = i < a.glassInstalled;
            return (
              <button key={i} type="button" tabIndex={-1} disabled={!editable} aria-pressed={filled} aria-label={`${label}: glass ${i + 1} of ${a.glassTotal}`}
                onClick={() => onChange(a.glassInstalled === i + 1 ? i : i + 1)}
                className={cx("size-7 rounded-md border transition-colors disabled:cursor-default",
                  filled ? (full ? "border-emerald-600 bg-emerald-500" : "border-brand-600 bg-brand-500") : "border-line bg-white hover:border-brand-400 hover:bg-brand-50")} />
            );
          })}
        </div>
      ) : (
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink-100" role="img" aria-label={`${a.glassInstalled} of ${a.glassTotal} glass installed`}>
          <div className={cx("h-full rounded-full", full ? "bg-emerald-500" : "bg-brand-500")} style={{ width: `${(a.glassInstalled * 100) / a.glassTotal}%` }} />
        </div>
      )}

      <div className="mt-3 flex items-center gap-2">
        {editable && !full && (
          <>
            <button type="button" aria-label={`${label}: remove one glass`} disabled={a.glassInstalled === 0} onClick={() => step(-1)}
              className="grid size-11 place-items-center rounded-xl border border-line bg-white text-ink-700 hover:bg-ink-50 disabled:opacity-40 md:size-10"><Minus aria-hidden="true" size={18} /></button>
            <button type="button" aria-label={`${label}: add one glass`} onClick={() => step(1)}
              className="grid size-11 place-items-center rounded-xl border border-line bg-white text-ink-700 hover:bg-ink-50 md:size-10"><Plus aria-hidden="true" size={18} /></button>
            <button type="button" aria-label={`${label}: all glass installed`} onClick={() => onChange(a.glassTotal)}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 md:h-10">
              <Check aria-hidden="true" size={16} />All done
            </button>
          </>
        )}
        {editable && full && (
          <button type="button" aria-label={`${label}: undo, remove one glass`} onClick={() => step(-1)}
            className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-sm text-ink-700 hover:bg-ink-50 md:h-10"><Minus aria-hidden="true" size={16} />Undo</button>
        )}
        <span className="ml-auto text-xs tabular-nums text-ink-500">{metresText(a.metres)} LM</span>
      </div>
    </li>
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
