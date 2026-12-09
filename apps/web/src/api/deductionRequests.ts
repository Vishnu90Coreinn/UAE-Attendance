import { apiGet, apiPost } from "./client";

/** A deduction or salary advance added by someone without the approve key, waiting for a manager (or decided). */
export interface DeductionRequest {
  id: number;
  kind: "Deduction" | "Advance";
  workerId: number;
  workerCode: string;
  workerName: string;
  typeName: string;
  amount: number;
  note: string;
  /** An advance's date and the account it is paid from. */
  date: string | null;
  accountName: string | null;
  status: "Pending" | "Approved" | "Rejected" | "Withdrawn";
  requestedBy: string;
  requestedUtc: string;
  decidedBy: string | null;
  decidedUtc: string | null;
  decisionNote: string | null;
  entryId: number | null;
  /** The signed-in user asked for it. */
  mine: boolean;
  /** The signed-in user may approve or reject it. */
  canDecide: boolean;
}

export function getDeductionRequests(month: string): Promise<DeductionRequest[]> {
  return apiGet(`/api/deduction-requests?month=${encodeURIComponent(month)}`);
}
export function approveDeductionRequest(id: number): Promise<unknown> {
  return apiPost(`/api/deduction-requests/${id}/approve`, {});
}
export function rejectDeductionRequest(id: number, reason: string): Promise<unknown> {
  return apiPost(`/api/deduction-requests/${id}/reject`, { reason });
}
export function withdrawDeductionRequest(id: number): Promise<unknown> {
  return apiPost(`/api/deduction-requests/${id}/withdraw`, {});
}
