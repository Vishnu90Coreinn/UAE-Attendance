import type { FinChequeStatus } from "../../api/finance";
import type { StatusTone } from "../../ui";

export const CHEQUE_TONES: Record<FinChequeStatus, StatusTone> = {
  Issued: "warning", Delivered: "warning", Received: "info", Deposited: "info",
  Cleared: "success", Bounced: "danger", Cancelled: "neutral",
};
