import { useState, type FormEvent } from "react";
import { BadgeCheck } from "lucide-react";
import { certifyClaim, type Claim, type Lpo } from "../../api/progressClaims";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { Button, Input, notify } from "../../ui";
import { VAT } from "./claimMath";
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
  const [qty1, setQty1] = useState(String(f.stage1.currentQty));
  const [qty2, setQty2] = useState(String(f.stage2.currentQty));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const q1 = Number(qty1) || 0;
  const q2 = Number(qty2) || 0;
  const subTotal = round2(round2(q1 * f.stage1.rate) + round2(q2 * f.stage2.rate));
  const short = subTotal < f.subTotal;

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      const c = await certifyClaim(claim.id, { pcRef: pcRef.trim(), certifiedDate: date, certifiedQty1: q1, certifiedQty2: q2 });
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
          <Input label={`${f.stage1.label} (m²)`} type="number" inputMode="decimal" step="0.01" min={0} value={qty1} onChange={(e) => setQty1(e.target.value)}
            error={errors.certifiedQty1} hint={`Claimed ${f.stage1.currentQty.toFixed(2)} at ${formatMoney(f.stage1.rate)}`} />
          <Input label={`${f.stage2.label} (m²)`} type="number" inputMode="decimal" step="0.01" min={0} value={qty2} onChange={(e) => setQty2(e.target.value)}
            error={errors.certifiedQty2} hint={`Claimed ${f.stage2.currentQty.toFixed(2)} at ${formatMoney(f.stage2.rate)}`} />
        </div>
        <div className="rounded-lg bg-ink-50 p-3 text-sm tabular-nums">
          <div className="flex justify-between"><span className="text-ink-600">Certified, excl. VAT</span><span className="font-semibold text-ink-900">AED {formatMoney(subTotal)}</span></div>
          <div className="flex justify-between"><span className="text-ink-600">With VAT</span><span className="text-ink-900">AED {formatMoney(round2(subTotal + round2(subTotal * VAT)))}</span></div>
          {short && <p className="mt-1 text-warning">AED {formatMoney(round2(f.subTotal - subTotal))} less than claimed.</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" icon={BadgeCheck} disabled={saving}>{saving ? "Saving…" : "Record certification"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
