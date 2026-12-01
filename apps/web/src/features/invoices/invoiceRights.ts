/** What the signed-in user may do with invoices. Recording a payment is separate: more people may do it. */
export interface InvoiceRights {
  create: boolean;
  edit: boolean;
  issue: boolean;
  remove: boolean;
  cancel: boolean;
  removePayment: boolean;
  /** Downloading the PDF; allowed when not said. */
  download?: boolean;
}

/** All or nothing, for a caller that only says whether the user writes invoices. */
export const rightsFor = (write: boolean): InvoiceRights => ({ create: write, edit: write, issue: write, remove: write, cancel: write, removePayment: write });
