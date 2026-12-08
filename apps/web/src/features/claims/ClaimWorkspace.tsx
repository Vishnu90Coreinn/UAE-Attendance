import { useCallback, useEffect, useMemo, useState } from "react";
import { BadgeCheck, FileDown, FileText, Lock, Plus, RotateCcw, Save, Send, Trash2, X } from "lucide-react";
import { Link } from "react-router-dom";
import {
  createClaimTaxInvoice, deleteClaim, getClaim, getClaimBoqPdf, getClaimPdf, getLpoFloors, monthLabel, reopenClaim, submitClaim, updateClaim,
  type Claim, type ClaimFigures, type FloorsInfo, type Lpo,
} from "../../api/progressClaims";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { UnsavedChangesGuard } from "../../components/UnsavedChangesGuard";
import { Button, Card, IconButton, Input, LoadingState, Select, StatusBadge, cx, notify, segmentClass, segmentGroupClass } from "../../ui";
import { downloadFile } from "../invoices/download";
import { formatMoney } from "../invoices/invoiceMath";
import { errorMessage, fieldErrors, formatDate } from "../invoices/invoiceUi";
import { LoadError } from "../workers/WorkersFeedback";
import { CertifyDialog } from "./CertifyDialog";
import { areaOf, claimTone, liveFigures, type Cell, type Grid } from "./claimMath";

interface Rights {
  edit: boolean;
  certify: boolean;
  download: boolean;
}

interface ClaimWorkspaceProps {
  claimId: number;
  lpo: Lpo;
  rights: Rights;
  onClose: () => void;
  /** After anything that changes the claim list or the LPO totals. */
  onChanged: () => void;
}

type Stage = "aligned" | "installed";

const qty = (n: number) => n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function toGrid(claim: Claim): { floors: string[]; grid: Grid } {
  const floors: string[] = [];
  const grid: Grid = {};
  for (const l of claim.lines) {
    if (!grid[l.floor]) { grid[l.floor] = {}; floors.push(l.floor); }
    grid[l.floor][l.itemCode] = { aligned: l.alignedQty, installed: l.installedQty };
  }
  return { floors, grid };
}

/** One claim: the BOQ marks by floor and shutter type, the progress invoice they make, and its next step. */
export function ClaimWorkspace({ claimId, lpo, rights, onClose, onChanged }: ClaimWorkspaceProps) {
  const [claim, setClaim] = useState<Claim | null>(null);
  const [floorsInfo, setFloorsInfo] = useState<FloorsInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [floors, setFloors] = useState<string[]>([]);
  const [grid, setGrid] = useState<Grid>({});
  const [claimDate, setClaimDate] = useState("");
  const [claimMonth, setClaimMonth] = useState("");
  const [dirty, setDirty] = useState(false);
  const [stage, setStage] = useState<Stage>("aligned");
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState<"delete" | "submit" | "reopen" | null>(null);
  const [certifying, setCertifying] = useState(false);

  const adopt = useCallback((c: Claim) => {
    const g = toGrid(c);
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
      .then(([c, f]) => { adopt(c); setFloorsInfo(f); })
      .catch((e) => setLoadError(errorMessage(e)));
  }, [adopt, claimId, lpo.id]);

  useEffect(load, [load]);

  const editable = claim?.status === "Draft" && rights.edit;
  const types = lpo.itemTypes;
  const figures: ClaimFigures | null = useMemo(
    () => (claim ? (editable ? liveFigures(claim.figures, grid, types) : claim.figures) : null),
    [claim, editable, grid, types],
  );
  const approved = useMemo(() => new Set(floorsInfo?.approved.map((f) => f.floor.toLowerCase()) ?? []), [floorsInfo]);
  const addable = (floorsInfo?.approved ?? []).filter((f) => !floors.some((x) => x.toLowerCase() === f.floor.toLowerCase()));

  if (loadError) return <LoadError message={loadError} onRetry={load} />;
  if (!claim || !figures) return <LoadingState label="Loading the claim" rows={8} />;

  const setCell = (floor: string, code: string, value: number) => {
    setGrid((g) => ({ ...g, [floor]: { ...g[floor], [code]: { ...(g[floor]?.[code] ?? { aligned: 0, installed: 0 }), [stage]: value } } }));
    setDirty(true);
  };
  const addFloor = (floor: string) => {
    if (!floor) return;
    setFloors((f) => [...f, floor]);
    setGrid((g) => ({ ...g, [floor]: Object.fromEntries(types.map((t) => [t.code, { aligned: 0, installed: 0 }])) }));
    setDirty(true);
  };
  const removeFloor = (floor: string) => {
    setFloors((f) => f.filter((x) => x !== floor));
    setGrid((g) => Object.fromEntries(Object.entries(g).filter(([k]) => k !== floor)));
    setDirty(true);
  };
  const fillFloor = (floor: string) => {
    // Everything aligned on the floor is now installed: the usual second-stage mark.
    setGrid((g) => ({ ...g, [floor]: Object.fromEntries(types.map((t) => {
      const c = g[floor]?.[t.code] ?? { aligned: 0, installed: 0 };
      return [t.code, stage === "installed" ? { ...c, installed: Math.max(c.installed, c.aligned) } : c];
    })) }));
    setDirty(true);
  };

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
      lines: floors.flatMap((floor) => types.map((t) => ({ floor, itemCode: t.code, alignedQty: grid[floor]?.[t.code]?.aligned ?? 0, installedQty: grid[floor]?.[t.code]?.installed ?? 0 }))),
    }), (c) => { adopt(c); notify.success(`${c.number} saved.`); });

  const download = (kind: "invoice" | "boq") =>
    run(kind, () => (kind === "invoice" ? getClaimPdf(claim.id) : getClaimBoqPdf(claim.id)),
      (blob) => downloadFile(blob, `${claim.number}${kind === "boq" ? "-BOQ" : ""}.pdf`));

  const status = claim.status;
  const isPending = (label: string) => busy === label;

  return (
    <div className="space-y-4">
      <UnsavedChangesGuard dirty={dirty} pending={busy === "save"} subject={`changes to ${claim.number}`} />

      {/* Claim bar: identity, status and the next step */}
      <Card className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-lg font-semibold text-ink-900">{claim.number}</h2>
            <StatusBadge tone={claimTone(status)}>{status}</StatusBadge>
          </div>
          <p className="text-sm text-ink-600">
            {monthLabel(claim.claimMonth)} · {lpo.lpoNumber}
            {claim.submittedUtc && ` · submitted ${formatDate(claim.submittedUtc.slice(0, 10))}`}
            {claim.certifiedDate && ` · certified ${formatDate(claim.certifiedDate)}${claim.pcRef ? ` (${claim.pcRef})` : ""}`}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {rights.download && status !== "Draft" && (
            <>
              <Button variant="secondary" size="sm" icon={FileDown} disabled={!!busy} onClick={() => download("invoice")}>{isPending("invoice") ? "Preparing…" : "Progress invoice"}</Button>
              <Button variant="secondary" size="sm" icon={FileDown} disabled={!!busy} onClick={() => download("boq")}>{isPending("boq") ? "Preparing…" : "BOQ annex"}</Button>
            </>
          )}
          {editable && (
            <>
              <Button variant="ghost" size="sm" icon={Trash2} disabled={!!busy} onClick={() => setConfirm("delete")}>Delete</Button>
              <Button variant="secondary" size="sm" icon={Save} disabled={!dirty || !!busy} onClick={save}>{isPending("save") ? "Saving…" : "Save"}</Button>
              <Button size="sm" icon={Send} disabled={dirty || !!busy || figures.subTotal <= 0} onClick={() => setConfirm("submit")}
                title={dirty ? "Save the marks first" : undefined}>Submit to client</Button>
            </>
          )}
          {status === "Submitted" && rights.edit && <Button variant="secondary" size="sm" icon={RotateCcw} disabled={!!busy} onClick={() => setConfirm("reopen")}>Reopen</Button>}
          {status === "Submitted" && rights.certify && <Button size="sm" icon={BadgeCheck} disabled={!!busy} onClick={() => setCertifying(true)}>Record certification</Button>}
          {status === "Certified" && (claim.invoiceId ? (
            <Link to="/invoices" className="inline-flex items-center gap-1.5 rounded-lg bg-mint-100 px-3 py-1.5 text-sm font-medium text-success hover:underline">
              <FileText aria-hidden="true" size={16} /> {claim.invoiceNumber ?? "Tax invoice"} · {claim.invoiceStatus}
            </Link>
          ) : rights.certify && (
            <Button size="sm" icon={FileText} disabled={!!busy} onClick={() => run("invoice-create", () => createClaimTaxInvoice(claim.id), (inv) => { notify.success(`Draft tax invoice created for AED ${formatMoney(inv.total)}.`); load(); })}>
              {isPending("invoice-create") ? "Creating…" : "Create tax invoice"}
            </Button>
          ))}
          <IconButton icon={X} label="Close the claim" onClick={onClose} />
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        {/* BOQ marking grid */}
        <Card className="min-w-0 p-0">
          <div className="flex flex-wrap items-end gap-3 border-b border-line p-4">
            <div>
              <h3 className="font-display text-base font-semibold text-ink-900">BOQ marks</h3>
              <p className="text-sm text-ink-600">
                {editable ? "Count the shutters done this month on each floor." : "The counts claimed, by floor and shutter type."}
              </p>
            </div>
            <div className={cx(segmentGroupClass, "ml-auto")} role="group" aria-label="Stage shown">
              {(["aligned", "installed"] as const).map((s) => (
                <button key={s} type="button" aria-pressed={stage === s} className={segmentClass(stage === s)} onClick={() => setStage(s)}>
                  {s === "aligned" ? `${lpo.stage1Percent}% ${lpo.stage1Label}` : `${100 - lpo.stage1Percent}% ${lpo.stage2Label}`}
                </button>
              ))}
            </div>
          </div>

          {editable && (
            <div className="grid gap-3 border-b border-line bg-ink-50/60 p-4 sm:grid-cols-3">
              <Input label="Claim date" type="date" value={claimDate} onChange={(e) => { setClaimDate(e.target.value); setDirty(true); }} error={errors.claimDate} />
              <Input label="Work done in" type="month" value={claimMonth} onChange={(e) => { setClaimMonth(e.target.value); setDirty(true); }} error={errors.claimMonth} />
              <Select label="Add a floor" value="" onChange={(e) => addFloor(e.target.value)} disabled={addable.length === 0}
                hint={floorsInfo?.reportDate ? `WIR approved, Site Progress of ${formatDate(floorsInfo.reportDate)}` : "No Site Progress report for this project yet"}>
                <option value="">{addable.length ? `${addable.length} approved floor${addable.length === 1 ? "" : "s"}` : "No more approved floors"}</option>
                {addable.map((f) => <option key={f.floor} value={f.floor}>{f.floor}</option>)}
              </Select>
            </div>
          )}

          {floors.length === 0 ? (
            <div className="px-4 py-12 text-center text-sm text-ink-600">
              <Plus aria-hidden="true" className="mx-auto mb-2 text-ink-400" size={24} />
              {editable ? "Add a floor whose WIR is approved, then mark its shutters." : "Nothing was marked on this claim."}
            </div>
          ) : (
            <BoqGrid floors={floors} grid={grid} lpo={lpo} stage={stage} editable={editable} approved={approved}
              onCell={setCell} onRemoveFloor={removeFloor} onFillFloor={fillFloor} />
          )}
        </Card>

        <FiguresPanel figures={figures} lpo={lpo} live={editable && dirty} certified={claim.certifiedAmount} />
      </div>

      <ConfirmDialog
        open={confirm === "delete"} title={`Delete ${claim.number}?`} confirmLabel="Delete claim" pending={isPending("delete")}
        message="The draft and its marks are removed. The claim number is given to the next claim."
        onConfirm={() => run("delete", () => deleteClaim(claim.id), () => { notify.success(`${claim.number} deleted.`); onClose(); })}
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
    </div>
  );
}

interface BoqGridProps {
  floors: string[];
  grid: Grid;
  lpo: Lpo;
  stage: Stage;
  editable: boolean;
  approved: Set<string>;
  onCell: (floor: string, code: string, value: number) => void;
  onRemoveFloor: (floor: string) => void;
  onFillFloor: (floor: string) => void;
}

/** Floors down, shutter types across, like the client's BOQ sheet; one stage at a time keeps the cells readable. */
function BoqGrid({ floors, grid, lpo, stage, editable, approved, onCell, onRemoveFloor, onFillFloor }: BoqGridProps) {
  const types = lpo.itemTypes;
  const count = (c: Cell | undefined) => (c ? c[stage] : 0);
  const colTotals = types.map((t) => floors.reduce((sum, f) => sum + count(grid[f]?.[t.code]), 0));
  const area = (floor: string) => types.reduce((sum, t) => sum + count(grid[floor]?.[t.code]) * areaOf(t.width, t.height), 0);
  const total = colTotals.reduce((a, b) => a + b, 0);

  return (
    <div className="max-h-[38rem] overflow-auto">
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr className="text-xs text-ink-600">
            <th scope="col" className="sticky left-0 top-0 z-20 border-b border-line bg-white px-3 py-2 text-left font-semibold">Floor</th>
            {types.map((t) => (
              <th key={t.code} scope="col" className="sticky top-0 z-10 border-b border-line bg-white px-1 py-2 text-center font-semibold" title={`${t.width} × ${t.height} mm`}>
                {t.code}
                {(t.width !== lpo.defaultWidth || t.height !== lpo.defaultHeight) && <span className="block text-[10px] font-normal text-warning">{areaOf(t.width, t.height)} m²</span>}
              </th>
            ))}
            <th scope="col" className="sticky right-0 top-0 z-20 border-b border-l border-line bg-white whitespace-nowrap px-3 py-2 text-right font-semibold">Units</th>
          </tr>
        </thead>
        <tbody>
          {floors.map((floor) => {
            const units = types.reduce((sum, t) => sum + count(grid[floor]?.[t.code]), 0);
            const ok = approved.has(floor.toLowerCase());
            return (
              <tr key={floor} className="group">
                <th scope="row" className="sticky left-0 z-10 whitespace-nowrap border-b border-line bg-white px-3 py-1 text-left font-medium text-ink-900 group-hover:bg-ink-50">
                  <div className="flex items-center gap-1">
                    <span>{floor}</span>
                    {!ok && <Lock aria-label="WIR not approved" size={12} className="text-danger" />}
                    {editable && (
                      <span className="ml-auto flex opacity-60 group-hover:opacity-100">
                        {stage === "installed" && <button type="button" className="rounded px-1 text-[11px] text-brand-700 hover:underline" onClick={() => onFillFloor(floor)} title="Mark everything aligned on this floor as installed">= aligned</button>}
                        <button type="button" aria-label={`Remove ${floor}`} className="rounded p-0.5 text-ink-500 hover:text-danger" onClick={() => onRemoveFloor(floor)}><X size={14} aria-hidden="true" /></button>
                      </span>
                    )}
                  </div>
                </th>
                {types.map((t) => {
                  const value = count(grid[floor]?.[t.code]);
                  return (
                    <td key={t.code} className="border-b border-line px-0.5 py-1 text-center group-hover:bg-ink-50">
                      {editable ? (
                        <input
                          type="number" min={0} max={999} inputMode="numeric" aria-label={`${floor} ${t.code} ${stage}`}
                          value={value === 0 ? "" : value} placeholder="0"
                          onChange={(e) => onCell(floor, t.code, Math.max(0, Math.min(999, Math.trunc(Number(e.target.value) || 0))))}
                          onFocus={(e) => e.target.select()}
                          className={cx(
                            "h-9 w-11 rounded-md border text-center tabular-nums outline-none transition-colors focus-visible:border-brand-500 focus-visible:ring-2 focus-visible:ring-brand-200",
                            "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
                            value > 0 ? "border-brand-300 bg-brand-50 font-semibold text-brand-800" : "border-line bg-white text-ink-700 placeholder:text-ink-300",
                          )}
                        />
                      ) : (
                        <span className={cx("inline-block min-w-8 rounded py-1 tabular-nums", value > 0 ? "bg-brand-50 font-semibold text-brand-800" : "text-ink-300")}>{value}</span>
                      )}
                    </td>
                  );
                })}
                <td className="sticky right-0 whitespace-nowrap border-b border-l border-line bg-white px-3 py-1 text-right tabular-nums group-hover:bg-ink-50">
                  <span className="block font-semibold text-ink-900">{units}</span><span className="block text-xs text-ink-500">{qty(area(floor))} m²</span>
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="font-semibold text-ink-900">
            <th scope="row" className="sticky bottom-0 left-0 z-20 border-t-2 border-ink-300 bg-ink-50 px-3 py-2 text-left">Total</th>
            {colTotals.map((n, i) => <td key={types[i].code} className="sticky bottom-0 border-t-2 border-ink-300 bg-ink-50 px-1 py-2 text-center tabular-nums">{n || ""}</td>)}
            <td className="sticky bottom-0 right-0 z-20 whitespace-nowrap border-l border-t-2 border-ink-300 bg-ink-50 px-3 py-2 text-right tabular-nums">
              <span className="block">{total}</span><span className="block text-xs font-medium text-ink-600">{qty(floors.reduce((s, f) => s + area(f), 0))} m²</span>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** The progress invoice as the client will read it: this claim against the LPO, both stages. */
function FiguresPanel({ figures, lpo, live, certified }: { figures: ClaimFigures; lpo: Lpo; live: boolean; certified: number | null }) {
  const rows = [figures.stage1, figures.stage2];
  return (
    <Card className="h-fit p-0 xl:sticky xl:top-4">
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

      {rows.map((s, i) => {
        const done = s.lpoQty > 0 ? Math.min(100, ((s.previousQty) / s.lpoQty) * 100) : 0;
        const now = s.lpoQty > 0 ? Math.min(100 - done, (s.currentQty / s.lpoQty) * 100) : 0;
        return (
          <div key={i} className="border-b border-line p-4">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-sm font-semibold text-ink-900">{s.label}</p>
              <p className="text-xs tabular-nums text-ink-500">{formatMoney(s.rate)} / m²</p>
            </div>
            <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-ink-100" role="img"
              aria-label={`${qty(s.previousQty)} m² claimed before, ${qty(s.currentQty)} m² now, of ${qty(s.lpoQty)} m²`}>
              <div className="bg-ink-400" style={{ width: `${done}%` }} />
              <div className="bg-brand-500" style={{ width: `${now}%` }} />
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
              <div><dt className="text-ink-500">Before</dt><dd className="tabular-nums text-ink-800">{qty(s.previousQty)}</dd></div>
              <div><dt className="text-brand-700">This claim</dt><dd className="font-semibold tabular-nums text-ink-900">{qty(s.currentQty)}</dd></div>
              <div><dt className="text-ink-500">Pending</dt><dd className={cx("tabular-nums", s.pendingQty < 0 ? "font-semibold text-danger" : "text-ink-800")}>{qty(s.pendingQty)}</dd></div>
            </dl>
            <p className="mt-2 flex justify-between text-sm tabular-nums"><span className="text-ink-600">Amount</span><span className="font-semibold text-ink-900">{formatMoney(s.currentAmount)}</span></p>
            {s.pendingQty < 0 && <p className="mt-1 text-xs text-danger">More than the LPO quantity of {qty(s.lpoQty)} m².</p>}
          </div>
        );
      })}

      <dl className="space-y-1.5 p-4 text-sm tabular-nums">
        <div className="flex justify-between"><dt className="text-ink-600">LPO value</dt><dd className="text-ink-900">{formatMoney(figures.lpoAmount)}</dd></div>
        <div className="flex justify-between"><dt className="text-ink-600">Certified before</dt><dd className="text-ink-900">{formatMoney(figures.paidAmount)}</dd></div>
        <div className="flex justify-between"><dt className="text-ink-600">Units this claim</dt><dd className="text-ink-900">{figures.alignedUnits} aligned · {figures.installedUnits} installed</dd></div>
        <div className="flex justify-between"><dt className="text-ink-600">LPO quantity</dt><dd className="text-ink-900">{qty(lpo.lpoQty)} m²</dd></div>
      </dl>
    </Card>
  );
}
