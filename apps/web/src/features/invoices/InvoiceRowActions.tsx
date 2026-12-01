import { Ban, Copy, Download, Eye, Loader2, Pencil, Send, Trash2, Wallet } from "lucide-react";
import type { InvoiceSummary } from "../../api/invoices";
import { IconButton, RowMenu, type RowMenuItem } from "../../ui";
import { formatDate } from "./invoiceUi";
import { CANCEL_BLOCKED } from "./InvoiceView";
import { rightsFor, type InvoiceRights } from "./invoiceRights";

export type InvoiceAction = "preview" | "download" | "payment" | "issue" | "edit" | "duplicate" | "cancel" | "delete";

interface Props {
  row: InvoiceSummary;
  canWrite: boolean;
  /** Recording a payment is open to more people than writing invoices (the accountant). */
  canPay: boolean;
  /** Finer than canWrite, which it replaces when given. */
  rights?: InvoiceRights;
  downloading: boolean;
  onAction: (action: InvoiceAction, row: InvoiceSummary) => void;
}

/**
 * What can be done to one invoice, from its row: preview and download for everyone, record payment while money is still owed,
 * and the rest behind "..." so cancelling and deleting sit a deliberate click away. Only what the invoice's status allows is offered.
 */
export function InvoiceRowActions({ row, canWrite, canPay, rights, downloading, onAction }: Props) {
  const may = rights ?? rightsFor(canWrite);
  const name = row.number ?? `the draft for ${row.clientName}`;
  const draft = row.status === "Draft";
  const issued = row.status === "Issued";
  const owed = issued && row.balanceDue > 0;
  const pick = (action: InvoiceAction) => () => onAction(action, row);

  const more: RowMenuItem[] = [
    ...(draft && may.issue ? [{ label: "Issue invoice", icon: Send, onSelect: pick("issue") }] : []),
    ...(draft && may.edit ? [{ label: "Edit draft", icon: Pencil, onSelect: pick("edit") }] : []),
    ...(may.create ? [{ label: "Duplicate", icon: Copy, onSelect: pick("duplicate") }] : []),
    ...(issued && may.cancel ? [{ label: "Cancel invoice", icon: Ban, danger: true, onSelect: pick("cancel"), disabled: row.amountPaid > 0, disabledReason: CANCEL_BLOCKED }] : []),
    ...(draft && may.remove ? [{ label: "Delete draft", icon: Trash2, danger: true, onSelect: pick("delete") }] : []),
  ];

  return (
    <span className="flex items-center justify-end gap-0.5">
      <IconButton icon={Eye} label={`Preview ${name}`} onClick={pick("preview")} />
      {may.download !== false && <IconButton icon={downloading ? Loader2 : Download} label={`Download ${name} as PDF`} disabled={downloading} aria-busy={downloading} onClick={pick("download")} />}
      {/* The slot is kept when there is nothing to pay, so the icons line up down the column. */}
      {canPay && (owed
        ? <IconButton icon={Wallet} label={`Record payment on ${name}`} onClick={pick("payment")} />
        : <span aria-hidden="true" className="inline-block size-11 md:size-9" />)}
      {more.length > 0 && <RowMenu label={`More actions for the invoice to ${row.clientName} dated ${formatDate(row.invoiceDate)}`} items={more} />}
    </span>
  );
}
