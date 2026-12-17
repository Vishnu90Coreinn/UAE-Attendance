import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, BadgeCheck, Check, CheckCheck, ChevronDown, ChevronsDownUp, ChevronsUpDown, Eraser, FileDown, FileText, Layers, Link2, Lock, Plus, RotateCcw, Save, Send, Trash2, X } from "lucide-react";
import { Link } from "react-router-dom";
import {
  createClaimTaxInvoice, deleteClaim, getClaim, getClaimPdf, getLpoFloors, monthLabel, reopenClaim, submitClaim, updateClaim,
  type Claim, type ClaimFigures, type FloorsInfo, type Lpo,
} from "../../api/progressClaims";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { UnsavedChangesGuard } from "../../components/UnsavedChangesGuard";
import { Button, Card, IconButton, Input, LoadingState, Select, StatusBadge, cx, notify } from "../../ui";
import { downloadFile } from "../invoices/download";
import { formatMoney } from "../invoices/invoiceMath";
import { errorMessage, fieldErrors, formatDate } from "../invoices/invoiceUi";
import { LoadError } from "../workers/WorkersFeedback";
import { CertifyDialog } from "./CertifyDialog";
import { LinkInvoiceDialog } from "./LinkInvoiceDialog";
import { FloorPicker } from "./FloorPicker";
import { isMetres, liveBalustradeFigures, selectedMetres, stagesOf, unitLabel } from "./metreMath";
import {
  areaOf, claimTone, claimWhole, claimedBefore, earlierMap, earlierOf, floorCodes, floorLeft, gridAreas, hasWorkLeft, liveFigures, restOfFloor, siteCap,
  type SiteCount,
  type Cell, type Grid, type Stage,
} from "./claimMath";

interface Rights {
  edit: boolean;
  submit: boolean;
  reopen: boolean;
  delete: boolean;
  certify: boolean;
  /** Create or link the tax invoice of a certified claim. */
  invoice: boolean;
  download: boolean;
}

interface ClaimWorkspaceProps {
  claimId: number;
  lpo: Lpo;
  rights: Rights;
  onClose: () => void;
  /** The claim itself is gone: unlike onClose, never goes "back" to its own now-stale address. */
  onDeleted: () => void;
  /** After anything that changes the claim list or the LPO totals. */
  onChanged: () => void;
  /** The claim opened belongs to another LPO (opened from an address): show that LPO. */
  onOtherLpo?: (lpoId: number) => void;
}


const qty = (n: number) => n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 3 });

function toGrid(claim: Claim): { floors: string[]; grid: Grid } {
  const floors: string[] = [];
  const grid: Grid = {};
  for (const l of claim.lines) {
    if (!grid[l.floor]) { grid[l.floor] = {}; floors.push(l.floor); }
    grid[l.floor][l.itemCode] = { aligned: l.alignedQty, installed: l.installedQty };
  }
  return { floors, grid };
}

/** One claim: the BOQ marks (shutters by floor and type, or running metres by floor), the progress invoice they make, and its next step. */
export function ClaimWorkspace({ claimId, lpo, rights, onClose, onDeleted, onChanged, onOtherLpo }: ClaimWorkspaceProps) {
  const [claim, setClaim] = useState<Claim | null>(null);
  const [floorsInfo, setFloorsInfo] = useState<FloorsInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [floors, setFloors] = useState<string[]>([]);
  const [grid, setGrid] = useState<Grid>({});
  const [claimDate, setClaimDate] = useState("");
  const [claimMonth, setClaimMonth] = useState("");
  const [dirty, setDirty] = useState(false);
  // A shutter is claimed whole: one count a type, kept as installed, with aligned following it (see claimWhole).
  const stage: Stage = "installed";
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState<"delete" | "submit" | "reopen" | null>(null);
  const [certifying, setCertifying] = useState(false);
  const [linking, setLinking] = useState(false);
  // Floors shown open with their shutter boxes; the rest show one summary line each.
  const [open, setOpen] = useState<Set<string>>(new Set());

  const adopt = useCallback((c: Claim) => {
    const g = toGrid(c);
    setOpen((o) => (o.size > 0 ? o : new Set(g.floors.length <= 2 ? g.floors : [])));
    setClaim(c);
    setFloors(g.floors);
    setGrid(g.grid);
    setClaimDate(c.claimDate);
    setClaimMonth(c.claimMonth);
    setDirty(false);
    setErrors({});
  }, []);

  const load = useCallback(() => {
    setLoadError(null);
    setClaim(null);
    Promise.all([getClaim(claimId), getLpoFloors(lpo.id)])
      .then(([c, f]) => {
        if (c.lpoId !== lpo.id) { onOtherLpo?.(c.lpoId); return; }
        adopt(c);
        setFloorsInfo(f);
      })
      .catch((e) => setLoadError(errorMessage(e)));
  }, [adopt, claimId, lpo.id, onOtherLpo]);

  useEffect(load, [load]);

  const editable = claim?.status === "Draft" && rights.edit;
  const types = lpo.itemTypes;
  const lm = isMetres(lpo);
  // The floors on a running-metre claim, with the apartments the saved claim holds for them.
  const claimedApartments = useMemo(() => {
    const byFloor: Record<string, { apartment: string; glassTotal: number; glassInstalled: number; metres: number }[]> = {};
    for (const l of claim?.lines ?? []) (byFloor[l.floor] ??= []).push({ apartment: l.itemCode, glassTotal: 0, glassInstalled: 0, metres: l.metres });
    return byFloor;
  }, [claim]);
  const chosenMetres = useMemo(() => {
    const listed = floorsInfo?.balustrade ?? [];
    const known = selectedMetres(floors, listed);
    const unlisted = floors.filter((f) => !listed.some((l) => l.floor.toLowerCase() === f.toLowerCase()));
    return Math.round((known + unlisted.reduce((s, f) => s + (claimedApartments[f] ?? []).reduce((m, a) => m + a.metres, 0), 0)) * 1000) / 1000;
  }, [floors, floorsInfo, claimedApartments]);
  const figures: ClaimFigures | null = useMemo(
    () => (claim ? (editable ? (lm ? liveBalustradeFigures(claim.figures, chosenMetres) : liveFigures(claim.figures, grid, types)) : claim.figures) : null),
    [claim, editable, lm, chosenMetres, grid, types],
  );
  const approved = useMemo(() => new Set(floorsInfo?.approved.map((f) => f.floor.toLowerCase()) ?? []), [floorsInfo]);
  const sites = useMemo(() => new Map<string, SiteCount>((floorsInfo?.approved ?? []).map((f) => [f.floor.toLowerCase(), { frames: f.frames, shutters: f.shutters }])), [floorsInfo]);
  const siteOf = (floor: string) => sites.get(floor.toLowerCase());
  const marked = gridAreas(grid, types);
  const earlier = useMemo(() => earlierMap(claim?.earlier ?? []), [claim]);
  const addable = (floorsInfo?.approved ?? []).filter((f) => !floors.some((x) => x.toLowerCase() === f.floor.toLowerCase()));
  const withWork = addable.filter((f) => hasWorkLeft(lpo, earlier, f.floor, siteOf(f.floor))).map((f) => f.floor);

  if (loadError) return <LoadError message={loadError} onRetry={load} />;
  if (!claim || !figures) return <LoadingState label="Loading the claim" rows={8} />;

  const setCell = (floor: string, code: string, value: number) => {
    setGrid((g) => ({ ...g, [floor]: claimWhole(earlier, floor, { ...g[floor], [code]: { aligned: 0, installed: value } }) }));
    setDirty(true);
  };
  const toggleFloor = (floor: string) => {
    if (floors.some((f) => f.toLowerCase() === floor.toLowerCase())) removeFloor(floor);
    else addFloors([floor]);
  };
  const chooseReady = () => {
    const ready = (floorsInfo?.balustrade ?? []).filter((f) => !f.claimed && f.metres > 0).map((f) => f.floor);
    addFloors(ready.filter((f) => !floors.some((x) => x.toLowerCase() === f.toLowerCase())));
  };
  const addFloors = (names: string[]) => {
    if (names.length === 0) return;
    setFloors((f) => [...f, ...names]);
    // One floor added by hand opens for marking; a batch stays folded so the list stays short.
    if (names.length === 1) setOpen((o) => new Set(o).add(names[0]));
    setGrid((g) => ({ ...g, ...Object.fromEntries(names.map((floor) => [floor, Object.fromEntries(floorCodes(lpo).map((c) => [c, { aligned: 0, installed: 0 }]))])) }));
    setDirty(true);
  };
  const removeFloor = (floor: string) => {
    setFloors((f) => f.filter((x) => x !== floor));
    setGrid((g) => Object.fromEntries(Object.entries(g).filter(([k]) => k !== floor)));
    setDirty(true);
  };
  const change = (names: string[], next: (floor: string, marks: Record<string, Cell> | undefined) => Record<string, Cell>) => {
    setGrid((g) => ({ ...g, ...Object.fromEntries(names.map((floor) => [floor, next(floor, g[floor])])) }));
    setDirty(true);
  };
  const toggle = (floor: string) => setOpen((o) => { const n = new Set(o); if (n.has(floor)) n.delete(floor); else n.add(floor); return n; });
  const allOpen = floors.length > 0 && floors.every((f) => open.has(f));
  const fillRest = (names: string[]) => change(names, (floor, marks) =>
    claimWhole(earlier, floor, restOfFloor(lpo, earlier, floor, marks, "installed", siteOf(floor))));
  const clearFloor = (floor: string) => change([floor], () => ({}));

  async function run<T>(label: string, action: () => Promise<T>, after: (value: T) => void) {
    setBusy(label);
    try {
      after(await action());
      onChanged();
    } catch (error) {
      const fields = fieldErrors(error);
      setErrors(fields);
      notify.error(Object.values(fields)[0] ?? errorMessage(error));
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  }

  const save = () =>
    run("save", () => updateClaim(claim.id, {
      claimDate, claimMonth,
      lines: lm
        ? floors.map((floor) => ({ floor }))
        : floors.flatMap((floor) => floorCodes(lpo).map((code) => ({ floor, itemCode: code, alignedQty: grid[floor]?.[code]?.aligned ?? 0, installedQty: grid[floor]?.[code]?.installed ?? 0 }))),
    }), (c) => { adopt(c); notify.success(`${c.number} saved.`); });

  // The progress invoice and its BOQ annex come as one PDF.
  const download = () => run("invoice", () => getClaimPdf(claim.id), (blob) => downloadFile(blob, `${claim.number}.pdf`));

  const status = claim.status;
  const isPending = (label: string) => busy === label;

  return (
    <div className="space-y-4">
      <UnsavedChangesGuard dirty={dirty} pending={busy === "save"} subject={`changes to ${claim.number}`} />

      {/* Claim bar: identity, the next step, and where the claim is on its way to a tax invoice */}
      <Card className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-semibold text-ink-900">{claim.number}</h2>
              <StatusBadge tone={claimTone(status)}>{status}</StatusBadge>
            </div>
            <p className="text-sm text-ink-600">{monthLabel(claim.claimMonth)} · {lpo.lpoNumber}</p>
          </div>
          <div className="order-last flex w-full flex-wrap items-center gap-2 lg:order-none lg:w-auto">
            {rights.download && status !== "Draft" && (
              <>
                <Button variant="secondary" size="sm" icon={FileDown} disabled={!!busy} onClick={download}
                  title="The progress invoice, payment application and BOQ annex, as one PDF">{isPending("invoice") ? "Preparing…" : "Progress invoice + BOQ"}</Button>
              </>
            )}
            {editable && (
              <>
                {rights.delete && <Button variant="ghost" size="sm" icon={Trash2} disabled={!!busy} onClick={() => setConfirm("delete")}>Delete</Button>}
                {/* Below xl the sticky total bar carries Save. */}
                <span className="hidden xl:contents">
                  <Button variant="secondary" size="sm" icon={Save} disabled={!dirty || !!busy} onClick={save}>{isPending("save") ? "Saving…" : "Save"}</Button>
                </span>
                {rights.submit && (
                  <Button size="sm" icon={Send} disabled={dirty || !!busy || figures.subTotal <= 0} onClick={() => setConfirm("submit")}
                    title={dirty ? "Save the marks first" : undefined}>Submit to client</Button>
                )}
              </>
            )}
            {status === "Submitted" && rights.reopen && <Button variant="secondary" size="sm" icon={RotateCcw} disabled={!!busy} onClick={() => setConfirm("reopen")}>Reopen</Button>}
            {status === "Submitted" && rights.certify && <Button size="sm" icon={BadgeCheck} disabled={!!busy} onClick={() => setCertifying(true)}>Record certification</Button>}
            {status === "Certified" && (claim.invoiceId ? (
              <Link to="/invoices" className="inline-flex items-center gap-1.5 rounded-lg bg-mint-100 px-3 py-1.5 text-sm font-medium text-success hover:underline">
                <FileText aria-hidden="true" size={16} /> {claim.invoiceNumber ?? "Tax invoice"} · {claim.invoiceStatus}
              </Link>
            ) : rights.invoice && (
              <>
                <Button variant="secondary" size="sm" icon={Link2} disabled={!!busy} onClick={() => setLinking(true)}
                  title="For a tax invoice already raised for this claim">Link existing invoice</Button>
                <Button size="sm" icon={FileText} disabled={!!busy} onClick={() => run("invoice-create", () => createClaimTaxInvoice(claim.id), (inv) => { notify.success(`Draft tax invoice created for AED ${formatMoney(inv.total)}.`); load(); })}>
                  {isPending("invoice-create") ? "Creating…" : "Create tax invoice"}
                </Button>
              </>
            ))}
          </div>
          <IconButton icon={X} label="Close the claim" onClick={onClose} />
        </div>
        <ClaimSteps claim={claim} />
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        {/* BOQ marking grid */}
        <Card className="min-w-0 p-0">
          <div className="flex flex-wrap items-end gap-3 border-b border-line p-4">
            <div className="min-w-0">
              <h3 className="font-display text-base font-semibold text-ink-900">{lm ? "Floors to claim" : "BOQ marks"}</h3>
              <p className="text-sm text-ink-600">
                {lm
                  ? editable ? "Tick the floors to claim. A floor that is not finished bills only the glass installed so far. All four parts are claimed together." : "The floors claimed, with their apartments and metres."
                  : editable ? "Count the shutters done this month on each floor." : "The counts claimed, by floor and shutter type."}
              </p>
            </div>
          </div>

          {editable && (
            <div className="grid gap-3 border-b border-line bg-ink-50/60 p-4 sm:grid-cols-3">
              <Input label="Claim date" type="date" value={claimDate} onChange={(e) => { setClaimDate(e.target.value); setDirty(true); }} error={errors.claimDate} />
              <Input label="Work done in" type="month" value={claimMonth} onChange={(e) => { setClaimMonth(e.target.value); setDirty(true); }} error={errors.claimMonth} />
              {!lm && (
                <Select label="Add a floor" value="" onChange={(e) => addFloors(e.target.value ? [e.target.value] : [])} disabled={addable.length === 0}
                  hint={floorsInfo?.reportDate ? `WIR approved, Site Progress of ${formatDate(floorsInfo.reportDate)}` : "No Site Progress report for this project yet"}>
                  <option value="">{addable.length ? `${addable.length} approved floor${addable.length === 1 ? "" : "s"}` : "No more approved floors"}</option>
                  {addable.map((f) => <option key={f.floor} value={f.floor}>{f.floor}{hasWorkLeft(lpo, earlier, f.floor, siteOf(f.floor)) ? "" : " (all claimed)"}</option>)}
                </Select>
              )}
            </div>
          )}

          {lm && (
            <FloorPicker projectName={lpo.projectName} floors={floorsInfo?.balustrade ?? []} chosen={floors} editable={editable} claimedApartments={claimedApartments}
              onToggle={toggleFloor} onChooseReady={chooseReady} />
          )}

          {!lm && editable && (
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3" role="group" aria-label="Mark several floors">
              <span className="mr-1 hidden text-xs font-semibold uppercase tracking-wide text-ink-500 sm:inline">All floors</span>
              <Button variant="secondary" size="sm" icon={Layers} disabled={withWork.length === 0} onClick={() => addFloors(withWork)}
                title="Adds every WIR-approved floor that still has shutters to claim">
                Add {withWork.length || ""} approved floor{withWork.length === 1 ? "" : "s"}
              </Button>
              <Button variant="secondary" size="sm" icon={CheckCheck} disabled={floors.length === 0} onClick={() => fillRest(floors)}
                title="Claims every shutter still open on each floor, up to what Site Progress counts">
                Fill the rest
              </Button>
            </div>
          )}

          {!lm && floors.length > 0 && (
            <div className="flex items-center justify-between gap-2 border-b border-line bg-ink-50/60 px-4 py-2 text-xs text-ink-600">
              <span>{floors.length} floor{floors.length === 1 ? "" : "s"}<span className="hidden sm:inline"> · open a floor to count each shutter type</span></span>
              <Button variant="ghost" size="sm" icon={allOpen ? ChevronsDownUp : ChevronsUpDown}
                onClick={() => setOpen(allOpen ? new Set() : new Set(floors))}>{allOpen ? "Fold all" : "Open all"}</Button>
            </div>
          )}

          {lm ? null : floors.length === 0 ? (
            <div className="px-4 py-12 text-center text-sm text-ink-600">
              <Plus aria-hidden="true" className="mx-auto mb-2 text-ink-400" size={24} />
              {editable ? "Add a floor whose WIR is approved, then mark its shutters." : "Nothing was marked on this claim."}
            </div>
          ) : (
            <FloorList floors={floors} grid={grid} lpo={lpo} stage={stage} editable={editable} approved={approved} sites={sites} earlier={earlier}
              open={open} onToggle={toggle} onCell={setCell} onRemove={removeFloor} onFillRest={(f) => fillRest([f])} onClear={clearFloor} />
          )}
        </Card>

        <FiguresPanel figures={figures} lpo={lpo} live={editable && dirty} certified={claim.certifiedAmount} />
      </div>

      {/* Below the two-column layout the figures sit under a long list: keep the total, and Save, in reach. */}
      <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 flex items-center gap-3 rounded-2xl border border-line bg-white/95 p-2 pl-4 shadow-pop backdrop-blur md:bottom-3 xl:hidden">
        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => document.getElementById("claim-figures")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
          <span className="block text-xs text-ink-600">This claim, excl. VAT{editable && dirty ? " · not saved" : ""}</span>
          <span className="block truncate font-display text-lg font-semibold tabular-nums text-ink-900">AED {formatMoney(figures.subTotal)}</span>
        </button>
        {editable && <Button size="sm" icon={Save} disabled={!dirty || !!busy} onClick={save}>{isPending("save") ? "Saving…" : "Save"}</Button>}
      </div>

      <ConfirmDialog
        open={confirm === "delete"} title={`Delete ${claim.number}?`} confirmLabel="Delete claim" pending={isPending("delete")}
        message="The draft and its marks are removed. The claim number is given to the next claim."
        onConfirm={() => run("delete", () => deleteClaim(claim.id), () => { notify.success(`${claim.number} deleted.`); onDeleted(); })}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === "submit"} title={`Submit ${claim.number} to ${lpo.clientName}?`} confirmLabel="Submit" confirmIcon={Send} pending={isPending("submit")}
        message={`The figures are frozen at AED ${formatMoney(figures.total)} including VAT, with the signatory from Document Settings. You can reopen it if the client asks for changes.`}
        onConfirm={() => run("submit", () => submitClaim(claim.id), (c) => { adopt(c); notify.success(`${c.number} submitted.`); })}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === "reopen"} title={`Reopen ${claim.number}?`} confirmLabel="Reopen" confirmIcon={RotateCcw} pending={isPending("reopen")}
        message="It goes back to draft so the marks can change. Submit it again before the client certifies it."
        onConfirm={() => run("reopen", () => reopenClaim(claim.id), (c) => { adopt(c); notify.success(`${c.number} is a draft again.`); })}
        onCancel={() => setConfirm(null)}
      />
      {certifying && (
        <CertifyDialog claim={claim} lpo={lpo} onClose={() => setCertifying(false)}
          onCertified={(c) => { setCertifying(false); adopt(c); onChanged(); }} />
      )}
      {linking && (
        <LinkInvoiceDialog claim={claim} lpo={lpo} onClose={() => setLinking(false)}
          onLinked={(c) => { setLinking(false); adopt(c); onChanged(); }} />
      )}
    </div>
  );
}

interface FloorListProps {
  floors: string[];
  grid: Grid;
  lpo: Lpo;
  stage: Stage;
  editable: boolean;
  approved: Set<string>;
  sites: Map<string, SiteCount>;
  earlier: Map<string, Cell>;
  open: Set<string>;
  onToggle: (floor: string) => void;
  onCell: (floor: string, code: string, value: number) => void;
  onRemove: (floor: string) => void;
  onFillRest: (floor: string) => void;
  onClear: (floor: string) => void;
}

/**
 * One row per floor: a strip with a tick for each shutter type (marked, partly marked, open, or claimed before), how many
 * are marked of what is left, and the floor's quick actions. Opening a floor shows a box per type to count by hand.
 */
function FloorList({ floors, grid, lpo, stage, editable, approved, sites, earlier, open, onToggle, onCell, onRemove, onFillRest, onClear }: FloorListProps) {
  const sizes = new Map(lpo.itemTypes.map((t) => [t.code, t]));
  const codes = floorCodes(lpo);
  let totalUnits = 0, totalArea = 0;

  const rows = floors.map((floor) => {
    const marks = grid[floor];
    const units = codes.reduce((sum, c) => sum + (marks?.[c]?.[stage] ?? 0), 0);
    const m2 = codes.reduce((sum, c) => {
      const t = sizes.get(c);
      return sum + (marks?.[c]?.[stage] ?? 0) * (t ? areaOf(t.width, t.height) : 0);
    }, 0);
    totalUnits += units;
    totalArea += m2;
    const site = sites.get(floor.toLowerCase());
    const leftTotal = floorLeft(lpo, earlier, floor, stage, site);
    const cap = siteCap(site, stage);
    const over = units > 0 ? claimedBefore(lpo, earlier, floor, stage) + units - cap : 0;
    const what = stage === "aligned" ? "frames" : "shutters";
    const ok = approved.has(floor.toLowerCase());
    const isOpen = open.has(floor);
    const panelId = `floor-${floor}`.replace(/\s+/g, "-");
    return (
      <section key={floor} aria-label={/^floor/i.test(floor) ? floor : `Floor ${floor}`} className="border-b border-line last:border-b-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
          <button type="button" onClick={() => onToggle(floor)} aria-expanded={isOpen} aria-controls={panelId}
            className="group flex min-w-0 flex-1 basis-64 items-center gap-3 rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
            <ChevronDown aria-hidden="true" size={18} className={cx("shrink-0 text-ink-400 transition-transform group-hover:text-ink-700", isOpen ? "" : "-rotate-90")} />
            <span className="w-20 shrink-0 truncate font-display font-semibold text-ink-900" title={floor}>{floor}</span>
            <ShutterStrip codes={codes} lpo={lpo} earlier={earlier} floor={floor} marks={marks} stage={stage} />
            <span className="w-28 shrink-0 text-right text-sm tabular-nums text-ink-600">
              {leftTotal === 0 && units === 0
                ? <span className="text-ink-500">All claimed</span>
                : <><span className="font-semibold text-ink-900">{units}</span> of {leftTotal}<span className="block text-xs text-ink-500">{qty(m2)} m²</span></>}
            </span>
          </button>
          {!ok && <span className="inline-flex items-center gap-1 text-xs text-danger"><Lock aria-hidden="true" size={12} /> WIR not approved</span>}
          {site && (over > 0
            ? <span className="inline-flex items-center gap-1 text-xs font-medium text-danger"><AlertTriangle aria-hidden="true" size={12} /> {over} over the {cap} {what} on site</span>
            : <span className="text-xs tabular-nums text-ink-500" title="From the latest Site Progress report">Site: {cap} {what}</span>)}
          {editable && (
            <span className={cx("ml-auto items-center gap-0.5", isOpen ? "flex" : "hidden sm:flex")}>
              <Button variant="ghost" size="sm" icon={CheckCheck} disabled={!hasWorkLeft(lpo, earlier, floor, site)} onClick={() => onFillRest(floor)}
                title="Claims every shutter still open on this floor, up to what Site Progress counts">Fill rest</Button>
              <IconButton icon={Eraser} label={`Clear ${floor}`} disabled={units === 0} onClick={() => onClear(floor)} />
              <IconButton icon={X} label={`Remove ${floor}`} onClick={() => onRemove(floor)} />
            </span>
          )}
        </div>
        {isOpen && (
          <div id={panelId} className="grid grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))] gap-2 px-4 pb-4">
            {codes.map((code) => {
              const value = marks?.[code]?.[stage] ?? 0;
              const claimed = earlierOf(earlier, floor, code)[stage];
              const t = sizes.get(code);
              const odd = t && (t.width !== lpo.defaultWidth || t.height !== lpo.defaultHeight);
              const id = `cell-${floor}-${code}`.replace(/\s+/g, "-");
              return (
                <div key={code}>
                  <label htmlFor={id} className="block text-center text-xs font-semibold text-ink-700" title={t ? `${t.width} × ${t.height} mm` : undefined}>
                    {code}{odd && <span className="text-warning">*</span>}
                  </label>
                  {editable ? (
                    <input id={id} type="number" min={0} max={999} inputMode="numeric"
                      aria-label={`${floor} ${code}`}
                      value={value === 0 ? "" : value} placeholder="0" onFocus={(e) => e.target.select()}
                      onChange={(e) => onCell(floor, code, Math.max(0, Math.min(999, Math.trunc(Number(e.target.value) || 0))))}
                      className={cx(
                        "mt-0.5 h-11 w-full rounded-md border text-center tabular-nums outline-none transition-colors focus-visible:border-brand-500 focus-visible:ring-2 focus-visible:ring-brand-200 md:h-10",
                        "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
                        value > 0 ? "border-brand-300 bg-brand-50 font-semibold text-brand-800" : "border-line bg-white text-ink-700 placeholder:text-ink-300",
                      )} />
                  ) : (
                    <span className={cx("mt-0.5 block rounded-md py-2 text-center tabular-nums", value > 0 ? "bg-brand-50 font-semibold text-brand-800" : "text-ink-300")}>{value}</span>
                  )}
                  <p className="mt-0.5 text-center text-[11px] tabular-nums text-ink-500">{claimed > 0 ? `${claimed} before` : " "}</p>
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  });

  return (
    <div>
      {rows}
      <div className="flex justify-between border-t-2 border-ink-300 bg-ink-50 px-4 py-2 text-sm font-semibold tabular-nums text-ink-900">
        <span>Total this claim</span>
        <span>{totalUnits} units · {qty(totalArea)} m²</span>
      </div>
    </div>
  );
}

/**
 * A tick per shutter type on one floor, for the stage shown: full for what is marked, half for part of it, grey for
 * what was claimed before, outline for what is still open. Reads as a floor's progress at a glance.
 */
function ShutterStrip({ codes, lpo, earlier, floor, marks, stage }: {
  codes: string[]; lpo: Lpo; earlier: Map<string, Cell>; floor: string; marks: Record<string, Cell> | undefined; stage: Stage;
}) {
  let done = 0, before = 0;
  const ticks = codes.map((code) => {
    const value = marks?.[code]?.[stage] ?? 0;
    const claimed = earlierOf(earlier, floor, code)[stage];
    const kind = value > 0 ? "full" : claimed > 0 ? "before" : "open";
    if (kind === "full") done++;
    if (kind === "before") before++;
    return { code, kind, value, claimed };
  });
  return (
    <span className="flex h-6 min-w-0 flex-1 items-center gap-[2px]" role="img"
      aria-label={`${done} of ${codes.length} types marked${before ? `, ${before} claimed before` : ""}`}>
      {ticks.map((t) => (
        <span key={t.code} title={`${t.code}: ${t.value} now${t.claimed > 0 ? `, ${t.claimed} claimed before` : ""}`}
          className={cx("h-full min-w-[3px] max-w-3 flex-1 rounded-[2px]",
            t.kind === "full" && "bg-brand-500",
            t.kind === "before" && "bg-ink-300",
            t.kind === "open" && "border border-ink-200 bg-white")} />
      ))}
    </span>
  );
}

/**
 * Where the claim is on its way from marks to a tax invoice. Done steps carry their date or reference; the current
 * one says what to do next.
 */
function ClaimSteps({ claim }: { claim: Claim }) {
  const s = claim.status;
  const invoiced = claim.invoiceId != null;
  const current = s === "Draft" ? 0 : s === "Submitted" ? 2 : invoiced ? 4 : 3;
  const steps = [
    { label: "Marked", done: "BOQ marked", next: "Mark the floors, save, then submit" },
    { label: "Sent", done: claim.submittedUtc ? `Sent ${formatDate(claim.submittedUtc.slice(0, 10))}` : "Sent to the client", next: "Submit to the client" },
    { label: "Certified", done: claim.certifiedDate ? `${formatDate(claim.certifiedDate)}${claim.pcRef ? ` · ${claim.pcRef}` : ""}` : "Certified", next: "Record the client's certificate" },
    { label: "Invoiced", done: claim.invoiceNumber ?? (invoiced ? `Draft · ${claim.invoiceStatus ?? ""}` : ""), next: "Create the tax invoice" },
  ];
  return (
    <ol className="grid grid-cols-4 border-t border-line bg-ink-50/60" aria-label="Claim progress">
      {steps.map((step, i) => {
        const isDone = i < current;
        const isNow = i === current;
        return (
          <li key={step.label} aria-current={isNow ? "step" : undefined}
            className={cx("relative min-w-0 px-2.5 py-2.5 sm:px-4", i > 0 && "border-l border-line", isNow && "bg-white")}>
            {isNow && <span aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 bg-brand-500" />}
            <p className="flex flex-col items-start gap-1 text-xs font-semibold sm:flex-row sm:items-center sm:gap-1.5">
              <span aria-hidden="true" className={cx("grid size-4 shrink-0 place-items-center rounded-full",
                isDone ? "bg-brand-600 text-white" : isNow ? "border-2 border-brand-500" : "border border-ink-300")}>
                {isDone && <Check size={10} strokeWidth={3} />}
              </span>
              <span className={cx("truncate", isDone || isNow ? "text-ink-900" : "text-ink-500")}>{step.label}</span>
            </p>
            <p className={cx("mt-0.5 hidden truncate text-xs sm:block", isNow ? "text-brand-700" : "text-ink-500")}>
              {isDone ? step.done || "\u00a0" : isNow ? step.next : "\u00a0"}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

function FiguresPanel({ figures, lpo, live, certified }: { figures: ClaimFigures; lpo: Lpo; live: boolean; certified: number | null }) {
  const rows = stagesOf(figures);
  const unit = unitLabel(lpo.unit);
  return (
    <Card id="claim-figures" className="h-fit scroll-mt-4 p-0 xl:sticky xl:top-4">
      <div className="border-b border-line p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">This claim, excl. VAT</p>
        <p className="mt-1 font-display text-3xl font-semibold tabular-nums text-ink-900">
          <span className="mr-1 text-base font-medium text-ink-500">AED</span>{formatMoney(figures.subTotal)}
        </p>
        <p className="mt-1 text-sm text-ink-600 tabular-nums">
          + VAT {formatMoney(figures.vat)} = <span className="font-semibold text-ink-900">AED {formatMoney(figures.total)}</span>
        </p>
        {certified != null && (
          <p className="mt-2 rounded-md bg-mint-100 px-2 py-1 text-sm tabular-nums text-ink-900">
            Certified <span className="font-semibold">AED {formatMoney(certified)}</span>
            {certified < figures.subTotal && <span className="text-ink-600"> · {formatMoney(figures.subTotal - certified)} stays pending</span>}
          </p>
        )}
        {live && <p className="mt-2 text-xs text-warning">Worked out from the marks on screen. Save to keep them.</p>}
      </div>

      {isMetres(lpo) && rows.length > 0 && (() => {
        // Every part follows the same metres, so the quantity is shown once and the parts only add their rate and amount.
        const s = rows[0];
        const done = s.lpoQty > 0 ? Math.min(100, (s.previousQty / s.lpoQty) * 100) : 0;
        const now = s.lpoQty > 0 ? Math.min(100 - done, (s.currentQty / s.lpoQty) * 100) : 0;
        return (
          <>
            <div className="border-b border-line p-4">
              <p className="text-sm font-semibold text-ink-900">Running metres</p>
              <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-ink-100" role="img"
                aria-label={`${qty(s.previousQty)} LM claimed before, ${qty(s.currentQty)} LM now, of ${qty(s.lpoQty)} LM`}>
                <div className="bg-ink-400" style={{ width: `${done}%` }} />
                <div className="bg-brand-500" style={{ width: `${now}%` }} />
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <div><dt className="text-ink-500">Before</dt><dd className="tabular-nums text-ink-800">{qty(s.previousQty)}</dd></div>
                <div><dt className="text-brand-700">This claim</dt><dd className="font-semibold tabular-nums text-ink-900">{qty(s.currentQty)}</dd></div>
                <div><dt className="text-ink-500">Pending</dt><dd className={cx("tabular-nums", s.pendingQty < 0 ? "font-semibold text-danger" : "text-ink-800")}>{qty(s.pendingQty)}</dd></div>
              </dl>
              {s.pendingQty < 0 && (
                <p className="mt-2 text-xs text-danger">
                  {qty(-s.pendingQty)} LM over the LPO quantity of {qty(s.lpoQty)} LM. You can still submit, but the client can certify only up to the LPO quantity.
                </p>
              )}
            </div>
            <table className="w-full border-b border-line text-sm tabular-nums">
              <caption className="sr-only">Amount of each part on this claim</caption>
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-ink-500">
                  <th scope="col" className="px-4 pb-1 pt-3 font-semibold">Part</th>
                  <th scope="col" className="px-2 pb-1 pt-3 text-right font-semibold">AED / LM</th>
                  <th scope="col" className="px-4 pb-1 pt-3 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.label} className="border-t border-line">
                    <th scope="row" className="px-4 py-2 text-left font-medium text-ink-800">{p.label}</th>
                    <td className="px-2 py-2 text-right text-ink-600">{formatMoney(p.rate)}</td>
                    <td className="px-4 py-2 text-right font-semibold text-ink-900">{formatMoney(p.currentAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        );
      })()}

      {!isMetres(lpo) && rows.map((s, i) => {
        const done = s.lpoQty > 0 ? Math.min(100, ((s.previousQty) / s.lpoQty) * 100) : 0;
        const now = s.lpoQty > 0 ? Math.min(100 - done, (s.currentQty / s.lpoQty) * 100) : 0;
        return (
          <div key={i} className="border-b border-line p-4">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-sm font-semibold text-ink-900">{s.label}</p>
              <p className="shrink-0 text-xs tabular-nums text-ink-500">{formatMoney(s.rate)} / {unit}</p>
            </div>
            <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-ink-100" role="img"
              aria-label={`${qty(s.previousQty)} ${unit} claimed before, ${qty(s.currentQty)} ${unit} now, of ${qty(s.lpoQty)} ${unit}`}>
              <div className="bg-ink-400" style={{ width: `${done}%` }} />
              <div className="bg-brand-500" style={{ width: `${now}%` }} />
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
              <div><dt className="text-ink-500">Before</dt><dd className="tabular-nums text-ink-800">{qty(s.previousQty)}</dd></div>
              <div><dt className="text-brand-700">This claim</dt><dd className="font-semibold tabular-nums text-ink-900">{qty(s.currentQty)}</dd></div>
              <div><dt className="text-ink-500">Pending</dt><dd className={cx("tabular-nums", s.pendingQty < 0 ? "font-semibold text-danger" : "text-ink-800")}>{qty(s.pendingQty)}</dd></div>
            </dl>
            <p className="mt-2 flex justify-between text-sm tabular-nums"><span className="text-ink-600">Amount</span><span className="font-semibold text-ink-900">{formatMoney(s.currentAmount)}</span></p>
            {s.pendingQty < 0 && (
              <p className="mt-1 text-xs text-danger">
                {qty(-s.pendingQty)} {unit} over the LPO quantity of {qty(s.lpoQty)} {unit}. You can still submit, but the client can certify only up to the LPO quantity.
              </p>
            )}
          </div>
        );
      })}

      <dl className="space-y-1.5 p-4 text-sm tabular-nums">
        <div className="flex justify-between"><dt className="text-ink-600">LPO value</dt><dd className="text-ink-900">{formatMoney(figures.lpoAmount)}</dd></div>
        <div className="flex justify-between"><dt className="text-ink-600">Certified before</dt><dd className="text-ink-900">{formatMoney(figures.paidAmount)}</dd></div>
        {!isMetres(lpo) && <div className="flex justify-between"><dt className="text-ink-600">Units this claim</dt><dd className="text-ink-900">{figures.installedUnits} shutters</dd></div>}
        <div className="flex justify-between"><dt className="text-ink-600">LPO quantity</dt><dd className="text-ink-900">{qty(lpo.lpoQty)} {unit}</dd></div>
      </dl>
    </Card>
  );
}
