import { useCallback, useEffect, useState } from "react";
import { ClipboardList, FilePlus2, Pencil, Plus } from "lucide-react";
import { createClaim, listClaims, listLpos, monthLabel, type ClaimSummary, type Lpo } from "../../api/progressClaims";
import { useAuth } from "../../contexts/AuthContext";
import { can } from "../../permissions";
import { Button, Card, EmptyState, LoadingState, PageHeader, Select, StatusBadge, Table, TableScroll, THead, Th, TRow, Td, notify } from "../../ui";
import { formatMoney } from "../invoices/invoiceMath";
import { errorMessage } from "../invoices/invoiceUi";
import { LoadError } from "../workers/WorkersFeedback";
import { ClaimWorkspace } from "./ClaimWorkspace";
import { claimTone } from "./claimMath";
import { LpoDialog } from "./LpoDialog";

const LPO_KEY = "progressClaims.lpo";
const qty = (n: number) => n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Progress claims against an LPO: mark the BOQ, send the progress invoice, record what the client certified, raise the tax invoice. */
export function ProgressClaimsPage() {
  const { user } = useAuth();
  const rights = { edit: can(user, "claims.edit"), certify: can(user, "claims.certify"), download: can(user, "claims.export"), lpos: can(user, "claims.lpos") };
  const [lpos, setLpos] = useState<Lpo[] | null>(null);
  // Chosen once the LPOs are loaded, so a remembered LPO that no longer exists is never asked for.
  const [lpoId, setLpoId] = useState<number | null>(null);
  const [claims, setClaims] = useState<ClaimSummary[] | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lpoDialog, setLpoDialog] = useState<"new" | "edit" | null>(null);
  const [starting, setStarting] = useState(false);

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
    setOpenId(null);
    if (lpoId) localStorage.setItem(LPO_KEY, String(lpoId));
    loadClaims();
  }, [lpoId, loadClaims]);

  const lpo = lpos?.find((l) => l.id === lpoId) ?? null;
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
        description="Mark the BOQ each month, send the progress invoice, then raise the tax invoice for what the client certifies."
        actions={
          <div className="flex flex-wrap items-end gap-2">
            {lpos.length > 0 && (
              <div className="min-w-64"><Select label="LPO" hideLabel value={lpoId ?? ""} onChange={(e) => setLpoId(Number(e.target.value))}>
                {lpos.map((l) => <option key={l.id} value={l.id}>{l.lpoNumber} · {l.projectName}{l.isActive ? "" : " (closed)"}</option>)}
              </Select></div>
            )}
            {rights.lpos && lpo && <Button variant="secondary" icon={Pencil} onClick={() => setLpoDialog("edit")}>Edit LPO</Button>}
            {rights.lpos && <Button variant="secondary" icon={Plus} onClick={() => setLpoDialog("new")}>Add LPO</Button>}
            {rights.edit && lpo && (
              <Button icon={FilePlus2} disabled={starting || !lpo.isActive || lpo.openClaimId != null || lpo.itemTypes.length === 0}
                title={lpo.openClaimId != null ? "Finish the open claim first: one claim is open at a time." : undefined}
                onClick={start}>{starting ? "Starting…" : "Start claim"}</Button>
            )}
          </div>
        }
      />

      {!lpo ? (
        <Card>
          <EmptyState icon={ClipboardList} title="No LPOs yet"
            description={rights.lpos ? "Add the client's LPO with its quantity, rate and shutter types to start claiming." : "Ask a manager to add the client's LPO."}
            action={rights.lpos ? <Button icon={Plus} onClick={() => setLpoDialog("new")}>Add LPO</Button> : undefined} />
        </Card>
      ) : (
        <>
          <ContractStrip lpo={lpo} />
          {openId ? (
            <ClaimWorkspace key={openId} claimId={openId} lpo={lpo} rights={rights} onClose={() => setOpenId(null)} onChanged={refresh} />
          ) : (
            <ClaimsTable claims={claims} onOpen={setOpenId} />
          )}
        </>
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

/** How far the LPO has been certified: each stage's m² and the money against the order value. */
function ContractStrip({ lpo }: { lpo: Lpo }) {
  const value = lpo.lpoQty * lpo.rate;
  const meters = [
    { label: `${lpo.stage1Percent}% ${lpo.stage1Label}`, done: lpo.certifiedQty1, of: lpo.lpoQty, unit: "m²" },
    { label: `${100 - lpo.stage1Percent}% ${lpo.stage2Label}`, done: lpo.certifiedQty2, of: lpo.lpoQty, unit: "m²" },
    { label: "Certified value, excl. VAT", done: lpo.certifiedAmount, of: value, unit: "AED" },
  ];
  return (
    <Card className="grid gap-px overflow-hidden bg-line p-0 md:grid-cols-[1.1fr_1fr_1fr_1fr]">
      <div className="bg-white p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">{lpo.clientName}</p>
        <p className="mt-1 font-display font-semibold text-ink-900">{lpo.projectName}</p>
        <p className="mt-1 text-sm text-ink-600 tabular-nums">{qty(lpo.lpoQty)} m² at {formatMoney(lpo.rate)} · {lpo.itemTypes.length} shutter types</p>
      </div>
      {meters.map((m) => {
        const pct = m.of > 0 ? Math.min(100, (m.done / m.of) * 100) : 0;
        return (
          <div key={m.label} className="bg-white p-4">
            <p className="truncate text-xs text-ink-600" title={m.label}>{m.label}</p>
            <p className="mt-1 tabular-nums">
              <span className="font-display text-xl font-semibold text-ink-900">{m.unit === "AED" ? formatMoney(m.done) : qty(m.done)}</span>
              <span className="text-sm text-ink-500"> / {m.unit === "AED" ? formatMoney(m.of) : qty(m.of)} {m.unit === "m²" ? "m²" : ""}</span>
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-100" role="img" aria-label={`${Math.round(pct)}% certified`}>
              <div className="h-full rounded-full bg-brand-500" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-1 text-xs tabular-nums text-ink-500">{Math.round(pct)}% certified</p>
          </div>
        );
      })}
    </Card>
  );
}

function ClaimsTable({ claims, onOpen }: { claims: ClaimSummary[] | null; onOpen: (id: number) => void }) {
  if (!claims) return <LoadingState label="Loading claims" rows={4} />;
  if (claims.length === 0) {
    return <Card><EmptyState icon={ClipboardList} title="No claims on this LPO yet" description="Start a claim to mark the shutters done this month." /></Card>;
  }
  return (
    <Card className="p-0">
      <TableScroll>
        <Table>
          <THead>
            <tr>
              <Th>Claim</Th><Th>Work done in</Th><Th>Status</Th><Th align="right">Aligned m²</Th><Th align="right">Installed m²</Th>
              <Th align="right">Claimed, excl. VAT</Th><Th align="right">Certified</Th><Th>Tax invoice</Th>
            </tr>
          </THead>
          <tbody>
            {[...claims].reverse().map((c) => (
              <TRow key={c.id} className="cursor-pointer" onClick={() => onOpen(c.id)}>
                <Td>
                  <button type="button" className="font-semibold text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-brand-500" onClick={(e) => { e.stopPropagation(); onOpen(c.id); }}>
                    {c.number}
                  </button>
                </Td>
                <Td>{monthLabel(c.claimMonth)}</Td>
                <Td><StatusBadge tone={claimTone(c.status)}>{c.status}</StatusBadge></Td>
                <Td numeric>{qty(c.currentQty1)}</Td>
                <Td numeric>{qty(c.currentQty2)}</Td>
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
