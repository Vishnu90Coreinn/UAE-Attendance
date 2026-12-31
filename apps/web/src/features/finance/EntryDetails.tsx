import { useState } from "react";
import { attachSalaryPaymentProof } from "../../api/finance";
import { ApiError } from "../../api/client";
import { notify } from "../../ui";
import { ArrowUpRight, CalendarDays, Check, Clock3, FileText, Paperclip, Printer } from "lucide-react";
import { Link } from "react-router-dom";
import { Dialog } from "../../components/Dialog";
import { Button, buttonClass, cx, StatusBadge } from "../../ui";
import type { FinEntry } from "../../api/finance";
import { formatDay, formatMoney } from "./financeFormat";
import { formatBytes } from "./receiptFile";

interface Props {
  entry: FinEntry;
  onClose: () => void;
  onReceipt: () => void;
  compact: boolean;
  onUpdated?: (entry: FinEntry) => void;
}

function localTime(iso: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
}

const sectionTitle = "text-sm font-semibold text-ink-900";
const fieldGrid = "grid grid-cols-1 gap-x-6 gap-y-4 min-[380px]:grid-cols-2 [&_dt]:text-xs [&_dt]:text-ink-500 [&_dd]:mt-1 [&_dd]:text-sm [&_dd]:font-medium [&_dd]:text-ink-800";

/** Payment details with fixed document actions, a readable overview and an explicit record history. */
export function EntryDetails({ entry, onClose, onReceipt, compact, onUpdated }: Props) {
  const [uploadVersion, setUploadVersion] = useState(0);
  const [proofFiles, setProofFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const income = entry.kind === "Income";
  const pending = entry.status === "Pending";
  const voided = entry.status === "Voided";
  const rejected = voided && entry.voidReason?.startsWith("Rejected");
  const type = income ? entry.invoiceId != null ? "Invoice collection" : "Direct receipt" : entry.advanceWorkerId != null ? "Salary advance" : entry.isSalary ? "Salary payment" : entry.billId != null ? "Supplier bill payment" : "Direct payment";
  const documentCount = entry.attachments.length;
  const split = (entry.lines?.length ?? 0) > 1;

  return (
    <Dialog
      open title={`${income ? "Income" : "Expense"} ${entry.entryNo}`} variant={compact ? "sheet" : "drawer"} onClose={onClose} framed
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          {!pending
            ? <Link to={`/finance/vouchers?entryId=${entry.id}`} className={buttonClass("secondary", "md")}><Printer aria-hidden="true" size={16} />Voucher</Link>
            : <span className="text-xs text-ink-500">Approval required</span>}
          {documentCount > 0
            ? <Button icon={Paperclip} onClick={onReceipt}>{documentCount === 1 ? income ? "Open attachment" : "Open receipt" : `Open documents (${documentCount})`}</Button>
            : <Button variant="secondary" onClick={onClose}>Done</Button>}
        </div>
      }
    >
      <div className="space-y-6 break-words">
        <section aria-label="Payment overview" className="rounded-xl bg-brand-50/70 p-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-brand-800">{type}</span>
            <StatusBadge tone={pending ? "warning" : voided ? "danger" : "success"} variant="soft">
              {pending ? "Waiting for approval" : rejected ? "Rejected" : voided ? "Voided" : "Recorded"}
            </StatusBadge>
          </div>
          <p className="text-xs text-ink-500">{income ? "Received from" : "Paid to"}</p>
          <p className="mt-1 text-xl font-semibold leading-snug text-ink-900">{entry.party}</p>
          <div className="mt-4 border-t border-brand-100 pt-3">
            <p className="text-xs text-ink-500">{income ? "Amount received" : "Payment amount"}</p>
            <p className={cx("mt-1 font-display text-3xl font-semibold tracking-tight tabular-nums", voided ? "text-ink-500 line-through" : "text-ink-900")}>
              <span className="me-1.5 text-sm font-medium text-ink-500">AED</span>{formatMoney(entry.amount)}
            </p>
            <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-600"><CalendarDays aria-hidden="true" size={14} />{formatDay(entry.entryDate)}</p>
          </div>
        </section>

        {pending && <p className="flex items-start gap-2 text-sm text-amber-900"><Clock3 aria-hidden="true" size={16} className="mt-0.5 shrink-0" />Awaiting review. This payment is excluded from recorded totals.</p>}
        {voided && <div className="rounded-lg border border-red-100 bg-red-50 px-3 py-3 text-sm text-red-800">
          <p className="font-medium">{rejected ? "Rejected submission" : income ? "Voided receipt" : "Voided payment"}</p>
          <p className="mt-1">Excluded from recorded totals.{entry.voidReason ? ` ${entry.voidReason}` : ""}</p>
        </div>}

        <section aria-label="Payment details">
          <h3 className={sectionTitle}>Payment details</h3>
          <dl className={cx(fieldGrid, "mt-4")}>
            <div><dt>{income ? "Received into" : "Paid from"}</dt><dd>{entry.accountName}</dd></div>
            <div><dt>Category</dt><dd>{split ? `Split across ${entry.lines!.length} categories` : entry.categoryName}</dd></div>
            <div><dt>Reference</dt><dd>{entry.reference || <span className="font-normal text-ink-500">Not provided</span>}</dd></div>
            <div><dt>{income ? "Income number" : "Expense number"}</dt><dd className="font-mono text-xs!">{entry.entryNo}</dd></div>
          </dl>
          {entry.advanceWorkerId != null && <Link to="/deductions" className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-700">Manage in Deductions<ArrowUpRight aria-hidden="true" size={14} /></Link>}
          {entry.billId != null && <Link to="/finance/bills" className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-700">Manage in Bills<ArrowUpRight aria-hidden="true" size={14} /></Link>}
          {income && entry.invoiceId != null && <Link to="/invoices" className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-700">Manage in Tax Invoices<ArrowUpRight aria-hidden="true" size={14} /></Link>}
          {split && <ul aria-label="Category breakdown" className="mt-4 divide-y divide-line border-t border-line">
            {entry.lines!.map((line, index) => <li key={index} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
              <div className="min-w-0 flex-1"><p>{line.categoryName}</p>{line.note && <p className="mt-1 text-xs text-ink-500">{line.note}</p>}</div>
              <span className="whitespace-nowrap font-medium tabular-nums">AED {formatMoney(line.amount)}</span>
            </li>)}
          </ul>}
        </section>

        <section aria-label="Supporting documents" className="border-t border-line pt-5">
          <div className="flex items-center justify-between gap-2"><h3 className={sectionTitle}>Supporting documents</h3><span className="text-xs tabular-nums text-ink-500">{documentCount} {documentCount === 1 ? "file" : "files"}</span></div>
          {entry.isSalary && entry.status === "Active" && onUpdated && <div className="mt-3 rounded-md border border-line p-3">
            <label className="block text-sm font-medium">Attach payment proof<input key={uploadVersion} type="file" multiple accept="application/pdf,image/jpeg,image/png" disabled={uploading} className="mt-2 block w-full cursor-pointer text-sm font-normal text-ink-600 file:me-3 file:min-h-11 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-ink-200 file:bg-white file:px-4 file:text-sm file:font-semibold file:text-ink-800 hover:file:bg-ink-50 disabled:cursor-not-allowed" onChange={e => setProofFiles(Array.from(e.target.files ?? []))} /></label>
            <p className="mt-2 text-xs text-ink-600">Bank statement or WPS report · PDF, JPEG or PNG · Up to 10 MB per file. Added to this expense without changing the payment.</p>
            {uploadError && <p role="alert" className="mt-2 text-sm text-red-700">{uploadError}</p>}
            {proofFiles.length > 0 && <Button size="sm" className="mt-3" disabled={uploading} onClick={async () => { setUploading(true); setUploadError(null); try { const updated = await attachSalaryPaymentProof(entry.id, proofFiles); onUpdated(updated); setProofFiles([]); setUploadVersion(v => v + 1); notify.success("Payment proof attached to " + entry.entryNo); } catch(e) { setUploadError(e instanceof ApiError ? e.message : "Upload failed. Please try again."); } finally { setUploading(false); } }}>{uploading ? "Uploading..." : "Attach proof"}</Button>}
          </div>}
          {documentCount > 0 ? <ul className="mt-3 space-y-2">
            {entry.attachments.map(file => <li key={file.id} className="flex min-w-0 items-center gap-3 rounded-lg bg-ink-50 px-3 py-3">
              <FileText aria-hidden="true" size={20} className="shrink-0 text-brand-700" />
              <div className="min-w-0"><p title={file.fileName} className="truncate text-sm font-medium text-ink-800">{file.fileName}</p><p className="mt-0.5 text-xs text-ink-500">{file.contentType === "application/pdf" ? "PDF" : "Image"} · {formatBytes(file.sizeBytes)}</p></div>
            </li>)}
          </ul> : <div className="mt-3 flex items-start gap-3 rounded-lg border border-dashed border-ink-200 px-3 py-4">
            <Paperclip aria-hidden="true" size={18} className="mt-0.5 shrink-0 text-ink-400" />
            <div><p className="text-sm font-medium text-ink-700">{entry.advanceWorkerId != null ? "No signed copy attached" : income ? "No attachment" : entry.noReceiptReason ? `No receipt: ${entry.noReceiptReason}` : "No supporting document"}</p><p className="mt-1 text-xs text-ink-500">{income ? "Supporting documents are optional for income records." : entry.advanceWorkerId != null ? "The signed voucher is the supporting record for this advance." : "No receipt or supplier invoice was attached to this record."}</p></div>
          </div>}
        </section>

        <section aria-label="Tax details" className="border-t border-line pt-5">
          <h3 className={sectionTitle}>Tax details</h3>
          <dl className={cx(fieldGrid, "mt-4")}>
            <div><dt>VAT amount</dt><dd className="tabular-nums">AED {formatMoney(entry.taxAmount ?? 0)}</dd></div>
            {!income && (entry.taxAmount ?? 0) > 0 && <div><dt>Recoverable VAT</dt><dd>{entry.recoverableTaxPercent ?? 100}%</dd></div>}
          </dl>
        </section>

        {entry.notes && <section className="border-t border-line pt-5"><h3 className={sectionTitle}>Notes</h3><p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink-600">{entry.notes}</p></section>}

        <section aria-label="Record history" className="border-t border-line pt-5">
          <h3 className={sectionTitle}>Record history</h3>
          <div className="mt-4 flex items-start gap-3">
            <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"><Check aria-hidden="true" size={13} /></span>
            <div className="min-w-0 text-sm"><p className="text-ink-700">Entered by <span className="font-medium text-ink-900">{entry.createdBy}</span></p><p className="mt-1 text-xs text-ink-500">{localTime(entry.createdUtc)} · Your time</p></div>
          </div>
          {entry.replacesEntryNo && <p className="mt-3 text-sm text-ink-600">Corrects <span className="font-mono text-xs text-ink-800">{entry.replacesEntryNo}</span></p>}
          {entry.replacedByEntryNo && <p className="mt-3 text-sm text-ink-600">Replaced by <span className="font-mono text-xs text-ink-800">{entry.replacedByEntryNo}</span></p>}
          {voided && entry.voidedBy && <p className="mt-3 text-sm text-ink-600">{rejected ? "Rejected" : "Voided"} by <span className="font-medium text-ink-800">{entry.voidedBy}</span>{entry.voidedUtc && <span className="mt-1 block text-xs text-ink-500">{localTime(entry.voidedUtc)} · Your time</span>}</p>}
        </section>
      </div>
    </Dialog>
  );
}
