import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight, ClipboardList, FilePlus2, Pencil, Plus, Trash2 } from "lucide-react";
import { useInnerView } from "../../utils/useInnerView";
import { useInnerCrumb } from "../../components/InnerCrumb";
import { createClaim, deleteLpo, listClaims, listLpos, monthLabel, type ClaimSummary, type Lpo } from "../../api/progressClaims";
import { useAuth } from "../../contexts/AuthContext";
import { can } from "../../permissions";
import { Button, Card, EmptyState, IconButton, LoadingState, PageHeader, Select, StatusBadge, Table, TableScroll, THead, Th, TRow, Td, cx, notify } from "../../ui";
import { formatMoney } from "../invoices/invoiceMath";
import { errorMessage } from "../invoices/invoiceUi";
import { LoadError } from "../workers/WorkersFeedback";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { ClaimWorkspace } from "./ClaimWorkspace";
import { claimTone } from "./claimMath";
import { LpoDialog } from "./LpoDialog";
import { isMetres, lpoParts, unitLabel } from "./metreMath";

const LPO_KEY = "progressClaims.lpo";
const qty = (n: number) => n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 3 });

/** Progress claims against an LPO: mark the BOQ, send the progress invoice, record what the client certified, raise the tax invoice. */
export function ProgressClaimsPage() {
  const { user } = useAuth();
  const rights = {
    edit: can(user, "claims.edit"), submit: can(user, "claims.submit"), reopen: can(user, "claims.reopen"), delete: can(user, "claims.delete"),
    certify: can(user, "claims.certify"), invoice: can(user, "claims.invoice"), download: can(user, "claims.export"),
    lpoAdd: can(user, "claims.lpos.add"), lpos: can(user, "claims.lpos"), lpoDelete: can(user, "claims.lpos.delete"),
  };
  const [lpos, setLpos] = useState<Lpo[] | null>(null);
  // Chosen once the LPOs are loaded, so a remembered LPO that no longer exists is never asked for.
  const [lpoId, setLpoId] = useState<number | null>(null);
  const [claims, setClaims] = useState<ClaimSummary[] | null>(null);
  // The open claim lives in the address, so a refresh, the back button or a layout change keeps it open.
  const [claimParam, openClaim, closeClaim, discardClaim] = useInnerView("claim");
  const openId = Number(claimParam) || null;
  const setOpenId = useCallback((id: number | null) => {
    if (id) openClaim(String(id)); else if (claimParam) closeClaim();
  }, [claimParam, openClaim, closeClaim]);
  const shownLpo = useRef<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lpoDialog, setLpoDialog] = useState<"new" | "edit" | null>(null);
  const [starting, setStarting] = useState(false);
  const [deletingLpo, setDeletingLpo] = useState(false);
  const [deletePending, setDeletePending] = useState(false);

  const loadLpos = useCallback(() => {
    setLoadError(null);
    listLpos(true)
      .then((list) => {
        setLpos(list);
        setLpoId((id) => {
          const wanted = id ?? (Number(localStorage.getItem(LPO_KEY)) || null);
          return wanted && list.some((l) => l.id === wanted) ? wanted : (list.find((l) => l.isActive) ?? list[0])?.id ?? null;
        });
      })
      .catch((e) => setLoadError(errorMessage(e)));
  }, []);

  const loadClaims = useCallback(() => {
    if (!lpoId) { setClaims([]); return; }
    listClaims(lpoId).then(setClaims).catch((e) => notify.error(errorMessage(e)));
  }, [lpoId]);

  useEffect(loadLpos, [loadLpos]);
  useEffect(() => {
    setClaims(null);
    // Switching LPO closes the claim; the first LPO shown keeps a claim opened from the address.
    if (shownLpo.current != null && shownLpo.current !== lpoId) setOpenId(null);
    shownLpo.current = lpoId;
    if (lpoId) localStorage.setItem(LPO_KEY, String(lpoId));
    loadClaims();
  }, [lpoId, loadClaims, setOpenId]);

  const lpo = lpos?.find((l) => l.id === lpoId) ?? null;
  const closeOpen = useCallback(() => setOpenId(null), [setOpenId]);
  useInnerCrumb(openId ? claims?.find((c) => c.id === openId)?.number ?? "Claim" : null, closeOpen);
  const refresh = () => { loadLpos(); loadClaims(); };

  async function start() {
    if (!lpo) return;
    setStarting(true);
    try {
      const c = await createClaim(lpo.id);
      notify.success(`${c.number} started.`);
      refresh();
      setOpenId(c.id);
    } catch (error) {
      notify.error(errorMessage(error));
    } finally {
      setStarting(false);
    }
  }

  if (loadError) return <LoadError message={loadError} onRetry={loadLpos} />;
  if (!lpos) return <LoadingState label="Loading progress claims" withCards />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Progress Claims"
        description={lpo && isMetres(lpo)
          ? "Claim each floor once it is complete, send the progress invoice, then raise the tax invoice for what the client certifies."
          : "Mark the BOQ each month, send the progress invoice, then raise the tax invoice for what the client certifies."}
        actions={
          <>
            {rights.lpoAdd && <Button variant="secondary" icon={Plus} onClick={() => setLpoDialog("new")}>Add LPO</Button>}
            {rights.edit && lpo && (
              <Button icon={FilePlus2} disabled={starting || !lpo.isActive || lpo.openClaimId != null || (!isMetres(lpo) && lpo.itemTypes.length === 0)}
                title={lpo.openClaimId != null ? "Finish the open claim first: one claim is open at a time." : undefined}
                onClick={start}>{starting ? "Starting…" : "Start claim"}</Button>
            )}
          </>
        }
      />

      {!lpo ? (
        <Card>
          <EmptyState icon={ClipboardList} title="No LPOs yet"
            description={rights.lpoAdd ? "Add the client's LPO with its quantity and rates to start claiming." : "Ask a manager to add the client's LPO."}
            action={rights.lpoAdd ? <Button icon={Plus} onClick={() => setLpoDialog("new")}>Add LPO</Button> : undefined} />
        </Card>
      ) : (
        <>
          <ContractStrip lpo={lpo} lpos={lpos} onPick={setLpoId} onEdit={rights.lpos ? () => setLpoDialog("edit") : undefined} onDelete={rights.lpoDelete ? () => setDeletingLpo(true) : undefined} />
          {openId ? (
            <ClaimWorkspace key={openId} claimId={openId} lpo={lpo} rights={rights} onClose={() => setOpenId(null)} onDeleted={discardClaim} onChanged={refresh}
              onOtherLpo={(id) => { shownLpo.current = id; setLpoId(id); }} />
          ) : (
            <ClaimsTable claims={claims} lpo={lpo} onOpen={setOpenId} />
          )}
        </>
      )}

      {lpo && (
        <ConfirmDialog
          open={deletingLpo} title={`Delete LPO ${lpo.lpoNumber}?`} confirmLabel="Delete LPO" pending={deletePending}
          message={lpo && isMetres(lpo) ? "The LPO is removed. This cannot be undone." : "The LPO and its shutter types are removed. This cannot be undone."}
          onConfirm={() => {
            setDeletePending(true);
            deleteLpo(lpo.id)
              .then(() => { notify.success(`LPO ${lpo.lpoNumber} deleted.`); setDeletingLpo(false); setLpoId(null); loadLpos(); })
              .catch((e) => { setDeletingLpo(false); notify.error(errorMessage(e)); })
              .finally(() => setDeletePending(false));
          }}
          onCancel={() => setDeletingLpo(false)}
        />
      )}

      <LpoDialog
        open={lpoDialog !== null}
        lpo={lpoDialog === "edit" ? lpo : null}
        onClose={() => setLpoDialog(null)}
        onSaved={(saved) => { setLpoDialog(null); setLpoId(saved.id); loadLpos(); }}
      />
    </div>
  );
}

/**
 * The contract the page is about: which LPO (and the switch to another), then how far each stage and the money has been
 * certified against it.
 */
function ContractStrip({ lpo, lpos, onPick, onEdit, onDelete }: { lpo: Lpo; lpos: Lpo[]; onPick: (id: number) => void; onEdit?: () => void; onDelete?: () => void }) {
  const value = lpo.lpoQty * lpo.rate;
  const lm = isMetres(lpo);
  const unit = unitLabel(lpo.unit);
  // The share each meter is labelled with: the stage's percent, or on running metres the part's AED rate.
  // A running-metre LPO is claimed in one quantity that every part follows, so it gets one meter; its parts and rates are listed below.
  const stages = lm
    ? [{ label: "Certified running metres", share: null as string | null, done: lpo.certifiedQty1, of: lpo.lpoQty, money: false }]
    : [
      { label: lpo.stage1Label, share: `${lpo.stage1Percent}%`, done: lpo.certifiedQty1, of: lpo.lpoQty, money: false },
      { label: lpo.stage2Label, share: `${100 - lpo.stage1Percent}%`, done: lpo.certifiedQty2, of: lpo.lpoQty, money: false },
    ];
  const meters = [...stages, { label: "Certified value, excl. VAT", share: null, done: lpo.certifiedAmount, of: value, money: true }];
  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line p-4">
        <div className="min-w-0 flex-1 sm:w-auto sm:min-w-72 sm:flex-none">
          <Select label="LPO" hideLabel value={lpo.id} onChange={(e) => onPick(Number(e.target.value))}>
            {lpos.map((l) => <option key={l.id} value={l.id}>{l.lpoNumber} · {l.projectName}{l.isActive ? "" : " (closed)"}</option>)}
          </Select>
        </div>
        <p className="order-last w-full text-sm text-ink-600 sm:order-none sm:w-auto sm:min-w-0 sm:flex-1">
          <span className="block font-medium text-ink-900 sm:inline">{lpo.clientName}</span>
          <span className="whitespace-nowrap tabular-nums"><span className="hidden sm:inline"> · </span>{qty(lpo.lpoQty)} {unit} at AED {formatMoney(lpo.rate)}</span>{" "}
          <span className="whitespace-nowrap">· {lm ? `${lpoParts(lpo).length} parts` : `${lpo.itemTypes.length} shutter types`}</span>
          {!lpo.isActive && <span className="ml-2 rounded-full bg-ink-100 px-2 py-0.5 text-xs font-medium text-ink-700">Closed</span>}
        </p>
        {onEdit && (
          <>
            <span className="hidden sm:contents"><Button variant="secondary" size="sm" icon={Pencil} onClick={onEdit}>Edit LPO</Button></span>
            <span className="sm:hidden"><IconButton icon={Pencil} label="Edit LPO" onClick={onEdit} /></span>
          </>
        )}
        {onDelete && (
          <>
            <span className="hidden sm:contents">
              <Button variant="secondary" size="sm" icon={Trash2} onClick={onDelete} disabled={lpo.claimCount > 0}
                title={lpo.claimCount > 0 ? "This LPO has claims. Delete its draft claims first, or close it in Edit LPO." : undefined}>Delete LPO</Button>
            </span>
            <span className="sm:hidden"><IconButton icon={Trash2} label="Delete LPO" onClick={onDelete} disabled={lpo.claimCount > 0} /></span>
          </>
        )}
      </div>
      {lm && (
        <ul className="flex flex-wrap gap-x-5 gap-y-1 border-b border-line bg-ink-50/50 px-4 py-2.5 text-sm text-ink-700" aria-label="Parts and rates per running metre">
          {lpoParts(lpo).map((p) => (
            <li key={p.label} className="tabular-nums"><span className="text-ink-600">{p.label}</span> <span className="font-semibold text-ink-900">AED {formatMoney(p.rate)}</span></li>
          ))}
          <li className="tabular-nums text-ink-600">= <span className="font-semibold text-ink-900">AED {formatMoney(lpo.rate)}</span> per LM</li>
        </ul>
      )}
      <div className={cx("grid divide-y divide-line sm:divide-x sm:divide-y-0", meters.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3")}>
        {meters.map((m) => {
          const pct = m.of > 0 ? Math.min(100, (m.done / m.of) * 100) : 0;
          const fmt = m.money ? formatMoney : qty;
          return (
            <div key={m.label} className="px-4 py-2.5 sm:py-3">
              <div className="flex items-start justify-between gap-2 text-xs leading-4 sm:min-h-8">
                <p className="line-clamp-2 min-w-0 text-ink-600" title={m.label}>
                  {m.share != null && <span className="mr-1 font-semibold text-ink-800">{m.share}</span>}{m.label}
                </p>
                <p className="shrink-0 tabular-nums font-medium text-ink-700">{Math.round(pct)}%</p>
              </div>
              <p className="mt-1 tabular-nums">
                <span className="font-display text-base font-semibold text-ink-900 sm:text-lg">{fmt(m.done)}</span>
                <span className="text-sm text-ink-500"> / {fmt(m.of)}{m.money ? "" : ` ${unit}`}</span>
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-100" role="img" aria-label={`${Math.round(pct)}% certified`}>
                <div className="h-full rounded-full bg-brand-500" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function ClaimsTable({ claims, lpo, onOpen }: { claims: ClaimSummary[] | null; lpo: Lpo; onOpen: (id: number) => void }) {
  if (!claims) return <LoadingState label="Loading claims" rows={4} />;
  if (claims.length === 0) {
    return <Card><EmptyState icon={ClipboardList} title="No claims on this LPO yet" description={isMetres(lpo) ? "Start a claim to choose the floors that are complete." : "Start a claim to mark the shutters done this month."} /></Card>;
  }
  const rows = [...claims].reverse();
  const quantities = isMetres(lpo) ? ["Claimed LM"] : ["Aligned m²", "Installed m²"];
  const invoiceText = (c: ClaimSummary) =>
    c.invoiceId ? `${c.invoiceNumber ?? "Tax invoice"} · ${c.invoiceStatus}` : c.status === "Certified" ? "Tax invoice not raised" : null;
  return (
    <Card className="p-0">
      {/* Phones: one row per claim, the figures that matter on the right. */}
      <ul className="divide-y divide-line md:hidden">
        {rows.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => onOpen(c.id)}
              className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-ink-50 focus-visible:outline-2 focus-visible:outline-brand-500">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2">
                  <span className="font-semibold text-brand-700">{c.number}</span>
                  <StatusBadge tone={claimTone(c.status)}>{c.status}</StatusBadge>
                </p>
                <p className="mt-0.5 truncate text-sm text-ink-600">
                  {monthLabel(c.claimMonth)}{invoiceText(c) && <> · <span className={c.invoiceId ? "" : "text-warning"}>{invoiceText(c)}</span></>}
                </p>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <p className="font-semibold text-ink-900">{formatMoney(c.certifiedAmount ?? c.subTotal)}</p>
                <p className="text-xs text-ink-500">{c.certifiedAmount != null ? "certified" : "claimed"}, excl. VAT</p>
              </div>
              <ChevronRight aria-hidden="true" size={18} className="shrink-0 text-ink-400" />
            </button>
          </li>
        ))}
      </ul>
      <TableScroll className="hidden md:block">
        <Table>
          <THead>
            <tr>
              <Th>Claim</Th><Th>Work done in</Th><Th>Status</Th>{quantities.map((h) => <Th key={h} align="right">{h}</Th>)}
              <Th align="right">Claimed, excl. VAT</Th><Th align="right">Certified</Th><Th>Tax invoice</Th>
            </tr>
          </THead>
          <tbody>
            {rows.map((c) => (
              <TRow key={c.id} className="cursor-pointer" onClick={() => onOpen(c.id)}>
                <Td>
                  <button type="button" className="font-semibold text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-brand-500" onClick={(e) => { e.stopPropagation(); onOpen(c.id); }}>
                    {c.number}
                  </button>
                </Td>
                <Td>{monthLabel(c.claimMonth)}</Td>
                <Td><StatusBadge tone={claimTone(c.status)}>{c.status}</StatusBadge></Td>
                {[c.currentQty1, c.currentQty2].slice(0, quantities.length).map((n, i) => <Td key={i} numeric>{qty(n)}</Td>)}
                <Td numeric>{formatMoney(c.subTotal)}</Td>
                <Td numeric>{c.certifiedAmount != null ? formatMoney(c.certifiedAmount) : "—"}</Td>
                <Td>{c.invoiceId ? `${c.invoiceNumber ?? "Tax invoice"} · ${c.invoiceStatus}` : c.status === "Certified" ? <span className="text-warning">Not raised</span> : "—"}</Td>
              </TRow>
            ))}
          </tbody>
        </Table>
      </TableScroll>
    </Card>
  );
}
