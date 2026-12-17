import { useState, type FormEvent } from "react";
import { BadgeCheck } from "lucide-react";
import { certifyClaim, type Claim, type Lpo } from "../../api/progressClaims";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { Button, Input, notify } from "../../ui";
import { VAT } from "./claimMath";
import { isMetres, stagesOf, unitLabel } from "./metreMath";
import { formatMoney, round2 } from "../invoices/invoiceMath";
import { errorMessage, fieldErrors, todayInDubai } from "../invoices/invoiceUi";

interface CertifyDialogProps {
  claim: Claim;
  lpo: Lpo;
  onClose: () => void;
  onCertified: (claim: Claim) => void;
}

/** Records what the client's payment certificate approved. It starts at the full claim; lower it if they certified less. */
export function CertifyDialog({ claim, lpo, onClose, onCertified }: CertifyDialogProps) {
  const f = claim.figures;
  const [pcRef, setPcRef] = useState("");
  const [date, setDate] = useState(todayInDubai());
  const unit = unitLabel(lpo.unit);
  const stages = stagesOf(f);
  const lm = isMetres(lpo);
  // Shutters are certified a stage; a running-metre claim in one quantity that all its parts follow.
  const tracks = lm
    ? [{ label: "Certified running metres (all parts)", s: stages[0], done: lpo.certifiedQty1 }]
    : stages.map((s, i) => ({ label: s.label, s, done: i === 0 ? lpo.certifiedQty1 : lpo.certifiedQty2 }));
  const places = lm ? 3 : 2;
  const roundTo = (n: number) => Math.round(n * 10 ** places) / 10 ** places;
  // What the LPO still has room for; the client cannot certify past it.
  const left = tracks.map((t) => Math.max(0, roundTo(lpo.lpoQty - t.done)));
  const [typed, setTyped] = useState(() => tracks.map((t, i) => String(Math.min(t.s.currentQty, left[i]))));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const certified = typed.map((t) => Number(t) || 0);
  const subTotal = round2(stages.reduce((sum, s, i) => sum + round2(certified[lm ? 0 : i] * s.rate), 0));
  const short = subTotal < f.subTotal;
  const capped = tracks.some((t, i) => t.s.currentQty > left[i]);
  const over = certified.map((q, i) => q > left[i]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      const c = await certifyClaim(claim.id, { pcRef: pcRef.trim(), certifiedDate: date, certifiedQty1: certified[0], certifiedQty2: lm ? undefined : certified[1] });
      notify.success(`${c.number} certified for AED ${formatMoney(c.certifiedAmount ?? subTotal)} excl. VAT.`);
      onCertified(c);
    } catch (error) {
      const fields = fieldErrors(error);
      setErrors(fields);
      if (Object.keys(fields).length === 0) notify.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onClose={saving ? () => {} : onClose} title={`Record certification of ${claim.number}`}>
      <form onSubmit={save} noValidate className="space-y-4">
        <p className="text-sm text-ink-600">
          Enter the quantities {lpo.clientName} certified. The tax invoice is made for these; anything not certified stays pending for a later claim.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Payment certificate ref." value={pcRef} onChange={(e) => setPcRef(e.target.value)} error={errors.pcRef} placeholder="PC-03" />
          <TextField label="Certified on" type="date" value={date} onChange={(e) => setDate(e.target.value)} error={errors.certifiedDate} />
          {tracks.map(({ label, s }, i) => (
            <Input key={i} label={`${label} (${unit})`} type="number" inputMode="decimal" step={lm ? "0.001" : "0.01"} min={0} value={typed[i]}
              onChange={(e) => setTyped((t) => t.map((v, j) => (j === i ? e.target.value : v)))}
              error={errors[`certifiedQty${i + 1}`] ?? (over[i] ? `Only ${left[i].toFixed(places)} ${unit} is left on the LPO.` : undefined)}
              hint={lm ? `Claimed ${s.currentQty.toFixed(places)} · ${left[i].toFixed(places)} left on the LPO · AED ${formatMoney(stages.reduce((sum, p) => sum + p.rate, 0))} per LM over ${stages.length} parts`
                : `Claimed ${s.currentQty.toFixed(places)} at ${formatMoney(s.rate)} · ${left[i].toFixed(places)} left on the LPO`} />
          ))}
        </div>
        {capped && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            This claim is for more than the LPO quantity of {lpo.lpoQty.toFixed(2)} {unit}, so the quantities start at what is left on the LPO.
            If the client agreed a variation, raise the LPO quantity in Edit LPO first.
          </p>
        )}
        <div className="rounded-lg bg-ink-50 p-3 text-sm tabular-nums">
          <div className="flex justify-between"><span className="text-ink-600">Certified, excl. VAT</span><span className="font-semibold text-ink-900">AED {formatMoney(subTotal)}</span></div>
          <div className="flex justify-between"><span className="text-ink-600">With VAT</span><span className="text-ink-900">AED {formatMoney(round2(subTotal + round2(subTotal * VAT)))}</span></div>
          {short && <p className="mt-1 text-warning">AED {formatMoney(round2(f.subTotal - subTotal))} less than claimed.</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" icon={BadgeCheck} disabled={saving || over.some(Boolean)}>{saving ? "Saving…" : "Record certification"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
