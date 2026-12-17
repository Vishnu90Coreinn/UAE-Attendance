import { useState } from "react";
import { ArrowUpRight, CalendarDays, FileText, Pencil, Printer } from "lucide-react";
import { Link } from "react-router-dom";
import { getFinChequeFile, type FinCheque, type FinChequeStatus } from "../../api/finance";
import { Dialog } from "../../components/Dialog";
import { Button, buttonClass, cx, StatusBadge } from "../../ui";
import { STATUS_ACTIONS } from "./ChequeStatusDialog";
import { CHEQUE_TONES } from "./chequePresentation";
import { formatDay, formatMoney } from "./financeFormat";
import { ReceiptDialog } from "./ReceiptDialog";
import { formatBytes } from "./receiptFile";

interface Props {
  cheque: FinCheque;
  compact: boolean;
  canEdit: boolean;
  canMove: boolean;
  onClose: () => void;
  onEdit: () => void;
  onStatus: (status: FinChequeStatus) => void;
}

export function ChequeDetails({ cheque: c, compact, canEdit, canMove, onClose, onEdit, onStatus }: Props) {
  const issued = c.direction === "Issued";
  const [viewing, setViewing] = useState<number | null>(null);
  const files = c.files ?? [];
  const fields = "mt-4 grid grid-cols-1 gap-x-6 gap-y-4 min-[380px]:grid-cols-2 [&_dt]:text-xs [&_dt]:text-ink-500 [&_dd]:mt-1 [&_dd]:text-sm [&_dd]:font-medium [&_dd]:text-ink-800";
  return (
    <Dialog open framed title={`Cheque ${c.serial}`} variant={compact ? "sheet" : "drawer"} onClose={onClose}
      footer={<div className="flex flex-wrap items-center justify-between gap-2"><Link to={`/finance/vouchers?chequeId=${c.id}`} className={buttonClass("secondary", "md")}><Printer aria-hidden="true" size={16} />Voucher</Link>{canEdit && c.isOpen ? <Button icon={Pencil} onClick={onEdit} aria-label={`Edit cheque ${c.serial}`}>Edit cheque</Button> : <Button variant="secondary" onClick={onClose}>Done</Button>}</div>}>
      <div className="space-y-6 break-words">
        <section aria-label="Cheque overview" className="rounded-xl bg-brand-50/70 p-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-medium text-brand-800">{issued ? "Issued cheque" : "Received cheque"}</span><StatusBadge tone={CHEQUE_TONES[c.status]} variant="soft">{c.status}</StatusBadge></div>
          <p className="text-xs text-ink-500">{issued ? "Payable to" : "Received from"}</p><p className="mt-1 text-xl font-semibold leading-snug text-ink-900">{c.partyName}</p>
          <p className={cx("mt-4 border-t border-brand-100 pt-3 font-display text-3xl font-semibold tabular-nums", c.status === "Cancelled" ? "text-ink-500 line-through" : "text-ink-900")}><span className="me-1.5 text-sm font-medium text-ink-500">AED</span>{formatMoney(c.amount)}</p>
          <p className={cx("mt-2 flex items-center gap-1.5 text-xs", c.isOverdue ? "font-semibold text-danger" : "text-ink-600")}><CalendarDays aria-hidden="true" size={14} />{c.isOverdue ? "Overdue since " : "Due "}{formatDay(c.dueDate)}</p>
          {c.isPostDated && c.isOpen && !c.isOverdue && <p className="mt-2 text-xs font-medium text-sky-800">Post-dated</p>}
        </section>
        {canMove && c.isOpen && c.nextStatuses.length > 0 && <section aria-label="Status actions"><h3 className="text-sm font-semibold text-ink-900">Update status</h3><p className="mt-1 text-xs text-ink-500">Choose an action, then confirm its date and reason.</p><div className="mt-3 flex flex-wrap gap-2">{c.nextStatuses.map(status => <Button key={status} size="sm" variant="secondary" className={STATUS_ACTIONS[status].danger ? "border-red-200 text-red-700 hover:bg-red-50" : "text-brand-700"} onClick={() => onStatus(status)} aria-label={`${STATUS_ACTIONS[status].label}: cheque ${c.serial}`}>{STATUS_ACTIONS[status].label}</Button>)}</div></section>}
        <section className="border-t border-line pt-5"><h3 className="text-sm font-semibold text-ink-900">Cheque details</h3><dl className={fields}>
          <div><dt>Cheque number</dt><dd className="font-mono">{c.serial}</dd></div><div><dt>{issued ? "Drawn on account" : "Deposit account"}</dt><dd>{c.accountName}</dd></div>
          <div><dt>Issued on</dt><dd>{formatDay(c.issueDate)}</dd></div><div><dt>Cheque date</dt><dd>{formatDay(c.dueDate)}</dd></div>
          {!issued && c.drawerBank && <div><dt>Drawer bank</dt><dd>{c.drawerBank}</dd></div>}
        </dl></section>
        <section className="border-t border-line pt-5"><h3 className="text-sm font-semibold text-ink-900">Linked payment</h3>{c.entryNo ? <Link to={`/finance/${issued ? "expenses" : "income"}?q=${encodeURIComponent(c.entryNo)}`} className="mt-2 inline-flex min-h-11 items-center gap-2 font-mono text-sm font-medium text-brand-700">{c.entryNo}<ArrowUpRight aria-hidden="true" size={14} /></Link> : <p className="mt-2 text-sm text-ink-500">No expense or income linked.</p>}<p className="mt-1 text-xs leading-relaxed text-ink-500">The register tracks the cheque. Linked entries determine its treatment in the books.</p></section>
        <section aria-label="Cheque copy" className="border-t border-line pt-5">
          <h3 className="text-sm font-semibold text-ink-900">Photo or PDF of the cheque</h3>
          {files.length === 0 ? (
            <p className="mt-2 text-sm text-ink-500">{canEdit && c.isOpen ? "Nothing attached. Use Edit cheque to add a photo or PDF." : "Nothing attached."}</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {files.map((f, i) => (
                <li key={f.id}>
                  <button type="button" onClick={() => setViewing(i)} aria-label={`View ${f.fileName}`}
                    className="flex min-h-11 w-full items-center gap-2 rounded-lg bg-ink-50 px-3 py-2 text-start text-sm hover:bg-ink-100 focus-visible:outline-2 focus-visible:outline-brand-500">
                    <FileText aria-hidden="true" size={16} className="shrink-0 text-ink-500" />
                    <span className="min-w-0 flex-1 truncate font-medium text-brand-700">{f.fileName}</span>
                    <span className="shrink-0 text-xs text-ink-500">{formatBytes(f.sizeBytes)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        {viewing !== null && <ReceiptDialog title={`Cheque ${c.serial}`} files={files} startIndex={viewing} variant={compact ? "sheet" : "center"} onClose={() => setViewing(null)} fetchFile={getFinChequeFile} noun="File" />}
        {c.notes && <section className="border-t border-line pt-5"><h3 className="text-sm font-semibold text-ink-900">Notes</h3><p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink-600">{c.notes}</p></section>}
        <section className="border-t border-line pt-5"><h3 className="text-sm font-semibold text-ink-900">Record history</h3><dl className={fields}><div><dt>Entered by</dt><dd>{c.createdBy}</dd></div><div><dt>Created · your time</dt><dd>{new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(c.createdUtc))}</dd></div>{c.statusDate && <div><dt>Latest status date</dt><dd>{formatDay(c.statusDate)}</dd></div>}</dl>{c.statusNote && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-ink-50 p-3 text-sm leading-relaxed text-ink-600">{c.statusNote}</p>}</section>
      </div>
    </Dialog>
  );
}
