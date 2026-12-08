import { useEffect, useState, type FormEvent } from "react";
import { Link2 } from "lucide-react";
import { listInvoices, type InvoiceSummary } from "../../api/invoices";
import { linkClaimInvoice, type Claim, type Lpo } from "../../api/progressClaims";
import { Dialog } from "../../components/Dialog";
import { Button, cx, notify } from "../../ui";
import { VAT } from "./claimMath";
import { formatMoney, round2 } from "../invoices/invoiceMath";
import { errorMessage, formatDate } from "../invoices/invoiceUi";

interface LinkInvoiceDialogProps {
  claim: Claim;
  lpo: Lpo;
  onClose: () => void;
  onLinked: (claim: Claim) => void;
}

/**
 * Ties a certified claim to a tax invoice already raised for it, such as one made before claims were kept here. Only the
 * client's invoices are offered; those for the certified amount with VAT come first.
 */
export function LinkInvoiceDialog({ claim, lpo, onClose, onLinked }: LinkInvoiceDialogProps) {
  const certified = claim.certifiedAmount ?? 0;
  const expected = round2(certified + round2(certified * VAT));
  const [invoices, setInvoices] = useState<InvoiceSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    listInvoices({ clientId: lpo.clientId })
      .then((all) => {
        if (!live) return;
        const open = all.filter((i) => i.status !== "Cancelled");
        const matches = (i: InvoiceSummary) => Math.abs(i.total - expected) <= 0.01;
        open.sort((a, b) => Number(matches(b)) - Number(matches(a)));
        setInvoices(open);
        const match = open.filter(matches);
        if (match.length === 1) setChosen(match[0].id);
      })
      .catch((error) => live && setLoadError(errorMessage(error)));
    return () => {
      live = false;
    };
  }, [lpo.clientId, expected]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (chosen == null) return;
    setSaving(true);
    try {
      const c = await linkClaimInvoice(claim.id, chosen);
      notify.success(c.invoiceNumber ? `${c.number} is linked to tax invoice ${c.invoiceNumber}.` : `${c.number} is linked to the draft tax invoice.`);
      onLinked(c);
    } catch (error) {
      notify.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onClose={saving ? () => {} : onClose} title={`Link ${claim.number} to a tax invoice`} size="wide">
      <form onSubmit={save} noValidate className="space-y-4">
        <p className="text-sm text-ink-600">
          For a tax invoice already raised for this claim. {lpo.clientName}'s invoices are listed; the one for AED {formatMoney(expected)} with VAT
          (AED {formatMoney(certified)} certified) is the match.
        </p>
        {loadError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>}
        {!invoices && !loadError && <p className="text-sm text-ink-600">Loading invoices…</p>}
        {invoices && invoices.length === 0 && <p className="text-sm text-ink-600">{lpo.clientName} has no tax invoices yet. Create one from the claim instead.</p>}
        {invoices && invoices.length > 0 && (
          <fieldset className="max-h-80 space-y-2 overflow-y-auto">
            <legend className="sr-only">Tax invoice</legend>
            {invoices.map((inv) => {
              const match = Math.abs(inv.total - expected) <= 0.01;
              return (
                <label key={inv.id}
                  className={cx("flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm",
                    chosen === inv.id ? "border-brand-600 bg-brand-50" : "border-line hover:bg-ink-50")}>
                  <input type="radio" name="invoice" value={inv.id} checked={chosen === inv.id} onChange={() => setChosen(inv.id)} className="size-4" />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium text-ink-900">{inv.number ?? "Draft"}</span>
                    <span className="text-ink-600"> · {formatDate(inv.invoiceDate)}{inv.number ? ` · ${inv.displayStatus}` : ""}{inv.project ? ` · ${inv.project}` : ""}</span>
                  </span>
                  <span className="tabular-nums text-ink-900">AED {formatMoney(inv.total)}</span>
                  {match && <span className="rounded bg-mint-100 px-1.5 py-0.5 text-xs font-medium text-success">Matches</span>}
                </label>
              );
            })}
          </fieldset>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" icon={Link2} disabled={chosen == null || saving}>{saving ? "Linking…" : "Link invoice"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
