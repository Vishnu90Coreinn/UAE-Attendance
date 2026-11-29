import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Download, Loader2, Pencil, Save, X } from "lucide-react";
import { FIN_VOUCHER_METHODS, getFinVoucher, updateFinVoucher, type FinVoucher, type FinVoucherDocument } from "../../api/finance";
import { ApiError } from "../../api/client";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { Button, LoadingState, Select, Textarea, notify } from "../../ui";
import { LoadError } from "../workers/WorkersFeedback";
import { downloadVoucher, voucherImage, voucherSummary } from "./voucherPdf";

function failure(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}

interface Props {
  id: number;
  canEdit: boolean;
  onClose: () => void;
  /** The details were changed, so the list behind is out of date. */
  onChanged: () => void;
}

/** One voucher over the list: the page exactly as the PDF will be, with download and the details that may be filled in. */
export function VoucherPreview({ id, canEdit, onClose, onChanged }: Props) {
  const desktop = useIsDesktop();
  const [doc, setDoc] = useState<FinVoucherDocument | null>(null);
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    setError(null);
    getFinVoucher(id).then(setDoc).catch((e) => setError(failure(e)));
  }, [id]);
  useEffect(() => load(), [load]);

  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    voucherImage(doc).then((url) => !cancelled && setImage(url)).catch(() => !cancelled && setError("The voucher could not be drawn in this browser."));
    return () => {
      cancelled = true;
    };
  }, [doc]);

  async function download() {
    setSaving(true);
    try {
      await downloadVoucher(id);
    } catch (e) {
      notify.error(failure(e));
    } finally {
      setSaving(false);
    }
  }

  const voucher = doc?.voucher;
  const title = voucher ? `${editing ? "Details on " : `${voucher.type} voucher `}${voucher.code}` : "Voucher";
  return (
    <Dialog open title={title} onClose={onClose} variant={desktop ? "center" : "sheet"} size={editing ? "default" : "wide"}>
      {editing && voucher ? (
        <DetailsForm voucher={voucher} onCancel={() => setEditing(false)} onSaved={(saved) => { setImage(null); setDoc(saved); setEditing(false); onChanged(); notify.success(`${saved.voucher.code} was updated.`); }} />
      ) : (
        <div className="mt-3 space-y-3">
          {voucher?.voidKind && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {voucher.voidKind === "Bounced" ? "Bounced" : "Void"}: {voucher.voidReason}. The number {voucher.code} is kept and will not be reused.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="ghost" size="sm" icon={X} onClick={onClose} className="mr-auto text-ink-700">Close</Button>
            {canEdit && voucher && !voucher.voidKind && <Button variant="secondary" size="sm" icon={Pencil} onClick={() => setEditing(true)}>Edit details</Button>}
            {voucher && <Button size="sm" icon={saving ? Loader2 : Download} disabled={saving} aria-busy={saving} onClick={() => void download()}>Download PDF</Button>}
          </div>
          {error && <LoadError message={error} onRetry={load} />}
          {!error && !image && <LoadingState label="Drawing the voucher..." />}
          {voucher && image && (
            <div className="max-h-[65dvh] overflow-y-auto rounded-lg border border-line bg-ink-100 p-3">
              <img src={image} alt={voucherSummary(voucher)} className="w-full bg-white shadow-card" />
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}

function DetailsForm({ voucher, onCancel, onSaved }: { voucher: FinVoucher; onCancel: () => void; onSaved: (doc: FinVoucherDocument) => void }) {
  const [purpose, setPurpose] = useState(voucher.purpose);
  const [method, setMethod] = useState(voucher.method);
  const [bankName, setBankName] = useState(voucher.bankName ?? "");
  const [chequeNo, setChequeNo] = useState(voucher.chequeNo ?? "");
  const [chequeDate, setChequeDate] = useState(voucher.chequeDate ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const fromRegister = voucher.chequeId !== null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!purpose.trim()) return setErrors({ purpose: "Enter what the money was for." });
    setPending(true);
    setErrors({});
    setGeneral(null);
    try {
      onSaved(await updateFinVoucher(voucher.id, { purpose: purpose.trim(), method, bankName: bankName.trim(), chequeNo: chequeNo.trim(), chequeDate }));
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors) setErrors(Object.fromEntries(Object.entries(error.fieldErrors).map(([key, messages]) => [key, messages.join(" ")])));
      else setGeneral(failure(error));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-3 space-y-4">
      <p className="text-sm text-ink-700">The number, name and amount come from the payment and cannot be changed here.</p>
      <Textarea label="Being for" rows={2} maxLength={300} value={purpose} onChange={(e) => setPurpose(e.target.value)} error={errors.purpose} />
      {fromRegister ? (
        <p className="text-sm text-ink-600">Paid by cheque {voucher.chequeNo}. Its number and date are changed on the Cheques page.</p>
      ) : (
        <Select label="Paid by" value={method} onChange={(e) => setMethod(e.target.value)} error={errors.method}>
          {FIN_VOUCHER_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
        </Select>
      )}
      <TextField label="On bank (optional)" value={bankName} onChange={(e) => setBankName(e.target.value)} error={errors.bankName} maxLength={80} autoComplete="off" />
      {!fromRegister && method === "Cheque" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Cheque number" value={chequeNo} onChange={(e) => setChequeNo(e.target.value)} error={errors.chequeNo} maxLength={60} autoComplete="off" />
          <TextField label="Date on the cheque" type="date" value={chequeDate} onChange={(e) => setChequeDate(e.target.value)} error={errors.chequeDate} />
        </div>
      )}
      {general && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{general}</p>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onCancel} disabled={pending}>Back to preview</Button>
        <Button type="submit" icon={pending ? Loader2 : Save} disabled={pending}>Save details</Button>
      </div>
    </form>
  );
}
