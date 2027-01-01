import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, ChevronDown, Copy, Lock, LockOpen, Minus, Pencil, Plus, Search, Trash2 } from "lucide-react";
import {
  ALIGNMENT_OPTIONS,
  COMPLETION_OPTIONS,
  WIR_OPTIONS,
  alignmentLabel,
  completionLabel,
  wirLabel,
  type SiteApartment,
  type SiteFloor,
} from "../../api/siteProgress";
import { Button, Card, IconButton, RowMenu, cx } from "../../ui";
import { ALIGNMENT_TONE, COMPLETION_TONE, StatusSelect, WIR_TONE } from "./FloorList";
import { AlignmentBadge, CompletionBadge, WirBadge } from "./FloorStatus";

interface BalustradeBoardProps {
  floors: SiteFloor[];
  apartments: SiteApartment[];
  /** May update statuses, site notes and the glass installed, and add floors. */
  canEdit: boolean;
  /** May set apartments up: add, remove, change glass count and metres (the "Set up apartments" right). */
  canSetup: boolean;
  /** Managers and the Administrator may lock and unlock floors. */
  canLock: boolean;
  onFloorChange: (index: number, patch: Partial<SiteFloor>) => void;
  onAddFloor: (name: string) => void;
  /** Opens the dialog to rename the floor. */
  onRenameFloor: (index: number) => void;
  onDeleteFloor: (index: number) => void;
  onApartmentsChange: (apartments: SiteApartment[]) => void;
  /** Told when the site note gains or loses focus, so the page can keep its save bar out of the way of the keyboard. */
  onNoteFocus?: (active: boolean) => void;
}

const sameFloor = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** A floor is shown as its Site Progress name; only a bare number or code ("25", "3A") gets the word "Floor" in front. */
const floorLabel = (floor: string) => (/^\d+[a-z]?$/i.test(floor.trim()) ? `Floor ${floor.trim()}` : floor);
const metresText = (m: number) => m.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 3 });
const done = (a: SiteApartment) => a.glassInstalled >= a.glassTotal;
const round3 = (n: number) => Math.round(n * 1000) / 1000;
/** The client's sheet gives the length of one panel; an apartment is stored with the total of its panels. */
const perGlass = (a: SiteApartment) => (a.glassTotal > 0 ? Math.round((a.metres / a.glassTotal) * 1e6) / 1e6 : 0);
const flatMetres = (each: number, glass: number) => round3(Math.max(0, each) * glass);
/** The apartment's metres for the glass that is in, shared evenly by panel: the same sum a progress claim bills. */
const installedMetres = (a: SiteApartment) => Math.round(a.metres * (a.glassTotal > 0 ? Math.min(1, a.glassInstalled / a.glassTotal) : 1) * 1000) / 1000;
const sum = (items: SiteApartment[], of: (a: SiteApartment) => number) => items.reduce((s, a) => s + of(a), 0);
/** More panels than this and the tiles give way to a progress bar: a row of 80 squares says nothing. */
const MAX_TILES = 40;
/** Beyond this many floors a search box earns its place. */
const SEARCH_FROM = 6;

const FIELD =
  "h-11 w-full rounded-lg border border-line bg-white px-2.5 text-sm tabular-nums outline-none transition-colors focus-visible:border-brand-500 focus-visible:ring-2 focus-visible:ring-brand-200 disabled:bg-ink-50 disabled:text-ink-500 md:h-10";

function Stat({ label, value, of }: { label: string; value: string; of?: string }) {
  return (
    <div className="min-w-0 bg-white px-4 py-3">
      <dt className="text-xs font-semibold text-ink-600">{label}</dt>
      <dd className="text-2xl font-semibold leading-tight tabular-nums text-ink-900">
        {value}
        {of !== undefined && <span className="text-sm font-medium text-ink-500"> of {of}</span>}
      </dd>
    </div>
  );
}

/**
 * A balustrade project in one place: a block per floor holding its alignment, completion and WIR status, its apartments
 * with a square for every glass panel, and its site note. Everything joins the report's changes and is saved with "Save report".
 */
export function BalustradeBoard({
  floors, apartments, canEdit, canSetup, canLock, onFloorChange, onAddFloor, onRenameFloor, onDeleteFloor, onApartmentsChange, onNoteFocus,
}: BalustradeBoardProps) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const toggle = (floor: string) => setOpen((o) => { const n = new Set(o); if (n.has(floor)) n.delete(floor); else n.add(floor); return n; });

  const approved = floors.filter((f) => f.wirStatus === "Approved" || f.wirStatus === "ApprovedWithComments").length;
  const term = search.trim().toLowerCase();
  const rows = floors
    .map((floor, index) => ({ floor, index }))
    .filter(({ floor: f }) => !term || f.floor.toLowerCase().includes(term) || apartments.some((a) => sameFloor(a.floor, f.floor) && a.apartment.toLowerCase().includes(term)));

  const replace = (target: SiteApartment, patch: Partial<SiteApartment>) => onApartmentsChange(apartments.map((a) => (a === target ? { ...a, ...patch } : a)));
  const remove = (target: SiteApartment) => onApartmentsChange(apartments.filter((a) => a !== target));

  return (
    <Card className="overflow-hidden p-0">
      <dl aria-label="Project totals" className="grid grid-cols-2 gap-px border-b border-line bg-line lg:grid-cols-4">
        <Stat label="Glass installed" value={String(sum(apartments, (a) => a.glassInstalled))} of={String(sum(apartments, (a) => a.glassTotal))} />
        <Stat label="Installed metres (LM)" value={metresText(sum(apartments, installedMetres))} of={metresText(sum(apartments, (a) => a.metres))} />
        <Stat label="Floors completed" value={String(floors.filter((f) => f.completion === "Completed").length)} of={String(floors.length)} />
        <Stat label="WIR approved" value={String(approved)} of={String(floors.length)} />
      </dl>

      {(canEdit || floors.length >= SEARCH_FROM) && (
        <div className="payroll-controls flex flex-wrap items-start justify-between gap-3 border-b border-line p-3 sm:p-4">
          {floors.length >= SEARCH_FROM ? (
            <div className="relative w-full sm:w-64">
              <Search aria-hidden="true" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
              <input type="search" aria-label="Search floor or apartment" placeholder="Search floor or apartment" value={search} onChange={(e) => setSearch(e.target.value)} className={cx(FIELD, "pl-9")} />
            </div>
          ) : <span />}
          {canEdit && <AddFloor taken={floors.map((f) => f.floor)} onAdd={(name) => { onAddFloor(name); setSearch(""); setOpen((o) => new Set(o).add(name)); }} />}
        </div>
      )}

      {rows.length === 0 && (
        <p className="px-4 py-10 text-center text-sm text-ink-600">
          {floors.length > 0 ? "No floor or apartment matches the search." : canEdit ? "No floors yet. Type a floor name above and press Add floor." : "Nothing has been recorded yet."}
        </p>
      )}

      <ul className="divide-y divide-line">
        {rows.map(({ floor: f, index }) => {
          const items = apartments.filter((a) => sameFloor(a.floor, f.floor));
          const glass = sum(items, (a) => a.glassTotal);
          const inGlass = sum(items, (a) => a.glassInstalled);
          const complete = items.length > 0 && items.every(done);
          const editable = canEdit && !f.isLocked;
          const isOpen = open.has(f.floor) || (term !== "" && !f.floor.toLowerCase().includes(term));
          const panelId = `balustrade-floor-${index}`;
          const label = floorLabel(f.floor);
          const menu = [
            ...(editable ? [{ label: "Rename floor", icon: Pencil, onSelect: () => onRenameFloor(index) }] : []),
            ...(canLock ? [{ label: f.isLocked ? "Unlock floor" : "Lock floor", icon: f.isLocked ? LockOpen : Lock, onSelect: () => onFloorChange(index, { isLocked: !f.isLocked }) }] : []),
            ...(editable ? [{ label: "Delete floor", icon: Trash2, danger: true, onSelect: () => onDeleteFloor(index) }] : []),
          ];
          return (
            <li key={f.floor} role="region" aria-label={label} className="scroll-mt-20">
              <div className="flex items-start gap-1 pr-2">
                <button type="button" onClick={() => toggle(f.floor)} aria-expanded={isOpen} aria-controls={panelId}
                  className="flex min-h-14 min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left hover:bg-ink-50/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500">
                  <ChevronDown aria-hidden="true" size={18} className={cx("shrink-0 text-ink-500 transition-transform", !isOpen && "-rotate-90")} />
                  <span className="flex min-w-24 items-center gap-1.5 break-words font-display font-semibold text-ink-900">
                    {label}
                    {f.isLocked && <><Lock aria-hidden="true" size={14} className="text-ink-600" /><span className="sr-only">(locked)</span></>}
                  </span>
                  {items.length === 0 ? (
                    <span className="text-sm text-ink-500">No apartments yet</span>
                  ) : (
                    <>
                      <span className="h-1.5 min-w-20 max-w-48 flex-1 overflow-hidden rounded-full bg-ink-100" role="img" aria-label={`${label}: ${inGlass} of ${glass} glass installed`}>
                        <span className={cx("block h-full rounded-full", complete ? "bg-emerald-500" : "bg-brand-500")} style={{ width: `${glass > 0 ? (inGlass * 100) / glass : 0}%` }} />
                      </span>
                      <span className={cx("inline-flex items-center gap-1 text-sm", complete ? "font-semibold text-emerald-700" : "text-ink-700")}>
                        {complete && <Check aria-hidden="true" size={14} />}
                        {complete ? "All glass in" : `${items.filter(done).length} of ${items.length} apartments done`}
                      </span>
                      <span className="text-sm tabular-nums text-ink-600 md:ml-auto">{inGlass} of {glass} glass · {metresText(sum(items, installedMetres))} of {metresText(sum(items, (a) => a.metres))} LM</span>
                    </>
                  )}
                  {!isOpen && <span className="w-full pl-8 text-xs text-ink-600 md:hidden">{completionLabel(f.completion)} · {alignmentLabel(f.alignment)} · {wirLabel(f.wirStatus)}</span>}
                </button>
                {menu.length > 0 && <div className="payroll-controls pt-2"><RowMenu label={`More actions for ${label}`} items={menu} /></div>}
              </div>

              {/* The floor's statuses sit on the floor itself; on a phone they appear when it is opened, to keep the list short. */}
              <div className={cx("gap-2 px-4 pb-3 sm:grid-cols-3 md:grid md:pl-12", isOpen ? "grid" : "hidden")}>
                {editable ? (
                  <>
                    <StatusField title="Alignment"><StatusSelect label={`${label} alignment`} value={f.alignment} options={ALIGNMENT_OPTIONS} tone={ALIGNMENT_TONE[f.alignment]} onChange={(v) => onFloorChange(index, { alignment: v })} /></StatusField>
                    <StatusField title="Completion"><StatusSelect label={`${label} completion`} value={f.completion} options={COMPLETION_OPTIONS} tone={COMPLETION_TONE[f.completion]} onChange={(v) => onFloorChange(index, { completion: v })} /></StatusField>
                    <StatusField title="WIR status"><StatusSelect label={`${label} WIR status`} value={f.wirStatus} options={WIR_OPTIONS} tone={WIR_TONE[f.wirStatus]} onChange={(v) => onFloorChange(index, { wirStatus: v })} /></StatusField>
                  </>
                ) : (
                  <div className="col-span-full flex flex-wrap gap-2">
                    <AlignmentBadge status={f.alignment} />
                    <CompletionBadge status={f.completion} />
                    <WirBadge status={f.wirStatus} />
                  </div>
                )}
              </div>

              {isOpen && (
                <div id={panelId} className="space-y-3 border-t border-line bg-ink-50/40 px-4 pb-4 pt-3 md:pl-12">
                  {f.isLocked && <p className="text-sm text-ink-700">{canLock ? "This floor is locked. Unlock it from the floor's menu to make changes." : "A manager locked this floor. Ask them to unlock it to make changes."}</p>}
                  {items.length > 0 ? (
                    <ul aria-label={`${label}, apartments`} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {items.map((a) => <ApartmentCard key={a.apartment} floor={label} apartment={a} editable={editable} canSetup={editable && canSetup} onChange={(patch) => replace(a, patch)} onRemove={() => remove(a)} />)}
                    </ul>
                  ) : (
                    !(editable && canSetup) && <p className="text-sm text-ink-600">No apartments on this floor yet.</p>
                  )}
                  {editable && canSetup && (
                    <AddApartment floor={f.floor} apartments={apartments} count={items.length}
                      sources={floors.map((x) => x.floor).filter((x) => !sameFloor(x, f.floor) && apartments.some((a) => sameFloor(a.floor, x)))} onChange={onApartmentsChange} />
                  )}
                  {editable ? (
                    <label className="block text-xs font-medium text-ink-700">Site note
                      <SiteNote label={`${label} site note`} value={f.remarks} onChange={(remarks) => onFloorChange(index, { remarks })} onFocusChange={onNoteFocus} />
                    </label>
                  ) : (
                    f.remarks && <p className="break-words rounded-xl bg-white px-3 py-2 text-sm text-ink-800">{f.remarks}</p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function StatusField({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p aria-hidden="true" className="mb-1 text-xs font-medium text-ink-600">{title}</p>
      {children}
    </div>
  );
}

/** If the note disappears while focused (the floor closes or is removed) the page is told it lost focus. */
function SiteNote({ label, value, onChange, onFocusChange }: { label: string; value: string; onChange: (value: string) => void; onFocusChange?: (active: boolean) => void }) {
  useEffect(() => () => onFocusChange?.(false), [onFocusChange]);
  return (
    <textarea aria-label={label} rows={2} maxLength={500} value={value} placeholder="What changed, or what is holding this floor up"
      onChange={(e) => onChange(e.target.value)} onFocus={() => onFocusChange?.(true)} onBlur={() => onFocusChange?.(false)}
      className="mt-1 block w-full rounded-lg border border-line bg-white px-2.5 py-2 text-base font-normal text-ink-900 outline-none placeholder:text-ink-500 focus-visible:border-brand-500 focus-visible:ring-2 focus-visible:ring-brand-200 md:text-sm" />
  );
}

/** A floor needs only its name; its statuses are set on the floor afterwards. */
function AddFloor({ taken, onAdd }: { taken: string[]; onAdd: (name: string) => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  function add(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === "") return setError("Enter the floor name.");
    if (trimmed.length > 60) return setError("Floor name must be 60 characters or fewer.");
    if (taken.some((t) => sameFloor(t, trimmed))) return setError("This floor is already in the report.");
    setError(null);
    setName("");
    onAdd(trimmed);
  }

  return (
    <form onSubmit={add} className="w-full sm:w-auto">
      <div className="flex gap-2">
        <input aria-label="New floor name" placeholder="New floor, e.g. 25" maxLength={60} value={name} onChange={(e) => { setName(e.target.value); setError(null); }} className={cx(FIELD, "sm:w-52")} />
        <Button type="submit" icon={Plus} className="shrink-0">Add floor</Button>
      </div>
      {error && <p role="alert" className="mt-1 text-sm text-danger">{error}</p>}
    </form>
  );
}

/**
 * One apartment: a square for every glass panel. Tap a square to fill up to it (tap the last filled one again to take it back),
 * or use the buttons underneath, which are also the keyboard route and the comfortable target on a phone. The pencil opens its
 * glass count and LM per glass for those who set apartments up.
 */
function ApartmentCard({ floor, apartment: a, editable, canSetup, onChange, onRemove }: {
  floor: string; apartment: SiteApartment; editable: boolean; canSetup: boolean; onChange: (patch: Partial<SiteApartment>) => void; onRemove: () => void;
}) {
  const [setup, setSetup] = useState(false);
  const label = `${floor}, apartment ${a.apartment}`;
  const full = done(a);
  const install = (glassInstalled: number) => onChange({ glassInstalled: Math.max(0, Math.min(a.glassTotal, glassInstalled)) });
  return (
    <li className={cx("rounded-2xl border p-3 transition-colors", full ? "border-emerald-200 bg-emerald-50/60" : "border-line bg-white")}>
      <div className="flex items-center justify-between gap-2">
        <h4 className="flex min-w-0 items-center gap-1.5 break-words font-display font-semibold text-ink-900">
          {full && <Check aria-label="Done" size={15} className="shrink-0 text-emerald-600" />}
          Apt {a.apartment}
        </h4>
        <div className="flex shrink-0 items-center gap-1">
          <p className="text-sm tabular-nums text-ink-600" aria-live="polite">
            <span className={cx("text-lg font-semibold", full ? "text-emerald-700" : "text-ink-900")}>{a.glassInstalled}</span> of {a.glassTotal}
          </p>
          {canSetup && <IconButton icon={Pencil} label={`Edit ${label}`} aria-expanded={setup} onClick={() => setSetup((v) => !v)} />}
        </div>
      </div>

      {setup && canSetup ? (
        <div className="mt-2 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs font-medium text-ink-700">Glass Nos
              <input type="number" min={1} max={99999} inputMode="numeric" aria-label={`${label}, glass total`} value={a.glassTotal} onFocus={(e) => e.target.select()}
                onChange={(e) => { const n = Math.max(1, Math.min(99999, Math.trunc(Number(e.target.value) || 1))); onChange({ glassTotal: n, glassInstalled: Math.min(a.glassInstalled, n), metres: flatMetres(perGlass(a), n) }); }}
                className={cx(FIELD, "mt-1")} />
            </label>
            <label className="block text-xs font-medium text-ink-700">LM per glass
              <input type="text" inputMode="decimal" aria-label={`${label}, LM per glass`} key={a.metres} defaultValue={a.metres === 0 ? "" : perGlass(a)} placeholder="0"
                onBlur={(e) => { const next = flatMetres(Number(e.target.value) || 0, a.glassTotal); if (next !== a.metres) onChange({ metres: next }); }}
                className={cx(FIELD, "mt-1")} />
            </label>
          </div>
          <p className="text-xs tabular-nums text-ink-600">{a.glassTotal} glass = {metresText(a.metres)} LM</p>
          <div className="flex justify-between gap-2">
            <Button variant="ghost" size="sm" icon={Trash2} className="text-danger!" aria-label={`Remove ${label}`} onClick={onRemove}>Remove</Button>
            <Button variant="secondary" size="sm" onClick={() => setSetup(false)}>Done</Button>
          </div>
        </div>
      ) : (
        <>
          {a.glassTotal <= MAX_TILES ? (
            <div role="group" aria-label={`${label}, glass panels`} className="mt-2.5 flex flex-wrap gap-1.5">
              {Array.from({ length: a.glassTotal }, (_, i) => {
                const filled = i < a.glassInstalled;
                return (
                  <button key={i} type="button" tabIndex={-1} disabled={!editable} aria-pressed={filled} aria-label={`${label}: glass ${i + 1} of ${a.glassTotal}`}
                    onClick={() => install(a.glassInstalled === i + 1 ? i : i + 1)}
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

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {editable && !full && (
              <>
                <button type="button" aria-label={`${label}: remove one glass`} disabled={a.glassInstalled === 0} onClick={() => install(a.glassInstalled - 1)}
                  className="grid size-11 place-items-center rounded-xl border border-line bg-white text-ink-700 hover:bg-ink-50 disabled:opacity-40 md:size-10"><Minus aria-hidden="true" size={18} /></button>
                <button type="button" aria-label={`${label}: add one glass`} onClick={() => install(a.glassInstalled + 1)}
                  className="grid size-11 place-items-center rounded-xl border border-line bg-white text-ink-700 hover:bg-ink-50 md:size-10"><Plus aria-hidden="true" size={18} /></button>
                <button type="button" aria-label={`${label}: all glass installed`} onClick={() => install(a.glassTotal)}
                  className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 md:h-10">
                  <Check aria-hidden="true" size={16} />All done
                </button>
              </>
            )}
            {editable && full && (
              <button type="button" aria-label={`${label}: undo, remove one glass`} onClick={() => install(a.glassInstalled - 1)}
                className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-sm text-ink-700 hover:bg-ink-50 md:h-10"><Minus aria-hidden="true" size={16} />Undo</button>
            )}
            <span className="ml-auto whitespace-nowrap text-xs tabular-nums text-ink-500">
              <span className="text-sm font-semibold text-ink-900">{metresText(installedMetres(a))}</span> of {metresText(a.metres)} LM
            </span>
          </div>
        </>
      )}
    </li>
  );
}

/** The last line of an open floor: type an apartment, press Enter, and the next one is ready. */
function AddApartment({ floor, apartments, sources, count, onChange }: {
  floor: string; apartments: SiteApartment[]; sources: string[]; count: number; onChange: (apartments: SiteApartment[]) => void;
}) {
  const [number, setNumber] = useState("");
  const [glass, setGlass] = useState("20");
  const [metres, setMetres] = useState("");
  const [from, setFrom] = useState("");
  const [error, setError] = useState<string | null>(null);
  const numberField = useRef<HTMLInputElement>(null);

  function add(event: FormEvent) {
    event.preventDefault();
    const name = number.trim();
    const n = Math.trunc(Number(glass));
    const each = Number(metres) || 0;
    if (name === "") return setError("Enter the apartment number.");
    if (name.length > 20) return setError("The apartment number can be 20 characters at most.");
    if (apartments.some((a) => sameFloor(a.floor, floor) && sameFloor(a.apartment, name))) return setError(`Apartment ${name} is already on this floor.`);
    if (!Number.isFinite(n) || n < 1) return setError("Enter how many glass panels the apartment has.");
    if (each < 0) return setError("Metres can't be negative.");
    setError(null);
    onChange([...apartments, { floor, apartment: name, glassTotal: n, glassInstalled: 0, metres: flatMetres(each, n) }]);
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
    <div className="scroll-mb-32">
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
      <form onSubmit={add} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[minmax(6rem,12rem)_6rem_8rem_auto]">
        <label className="block text-xs font-medium text-ink-700">{count === 0 ? "First apartment" : "Add an apartment"}
          <input ref={numberField} aria-label="Apartment no." value={number} onChange={(e) => setNumber(e.target.value)} placeholder="e.g. 4&5" maxLength={20} className={cx(FIELD, "mt-1")} />
        </label>
        <label className="block text-xs font-medium text-ink-700">Glass Nos
          <input aria-label="Glass Nos" type="number" min={1} value={glass} onChange={(e) => setGlass(e.target.value)} className={cx(FIELD, "mt-1")} />
        </label>
        <label className="block text-xs font-medium text-ink-700">LM per glass
          <input aria-label="LM per glass" type="text" inputMode="decimal" value={metres} onChange={(e) => setMetres(e.target.value)} placeholder="1.171" className={cx(FIELD, "mt-1")} />
        </label>
        <Button type="submit" variant="secondary" icon={Plus} className="col-span-2 sm:col-span-1 sm:justify-self-start">Add apartment</Button>
      </form>
      {Number(metres) > 0 && Number(glass) >= 1 && (
        <p className="mt-2 text-xs tabular-nums text-ink-600">{Math.trunc(Number(glass))} glass = {metresText(flatMetres(Number(metres), Math.trunc(Number(glass))))} LM</p>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}
