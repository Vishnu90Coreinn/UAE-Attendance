import { apiGet, apiPost, apiPostForm } from "./client";
import type { FinAttachment } from "./finance";

export interface SalaryAdvance {
  entryId: number;
  entryNo: string;
  workerId: number;
  workerCode: string;
  workerName: string;
  date: string;
  amount: number;
  accountName: string;
  purpose: string | null;
  status: "Active" | "Voided" | "Pending";
  voidReason: string | null;
  voucherCode: string | null;
  voucherId: number | null;
  attachments: FinAttachment[];
  /** True for the signed-in HR user's own advance: only a manager or administrator may change it. */
  isSelf: boolean;
}
export interface SalaryAdvanceWorker {
  workerId: number;
  workerCode: string;
  fullName: string;
  /** "Worker" (site) or "Employee" (office). */
  category: string;
  monthlySalary: number;
  isSelf: boolean;
}
export interface SalaryAdvanceMonth {
  month: string;
  isFinalised: boolean;
  advances: SalaryAdvance[];
  workers: SalaryAdvanceWorker[];
}
export interface SalaryAdvanceBatchInput {
  date: string;
  note: string;
  rows: { workerId: number; amount: number; accountId: number }[];
}

export function getAdvances(month: string): Promise<SalaryAdvanceMonth> {
  return apiGet(`/api/advances?month=${encodeURIComponent(month)}`);
}
/** Saves every row as its own advance, or none of them. Without the approve key nothing is given: `pending` rows wait for a manager. */
export function giveAdvances(input: SalaryAdvanceBatchInput): Promise<{ entries: { entryId: number; entryNo: string; workerId: number }[]; pending?: number }> {
  return apiPost("/api/advances", input);
}
export function voidAdvance(entryId: number, reason: string): Promise<unknown> {
  return apiPost(`/api/advances/${entryId}/void`, { reason });
}
export function attachAdvanceFiles(entryId: number, files: File[]): Promise<unknown> {
  const form = new FormData();
  for (const file of files) form.append("files", file);
  return apiPostForm(`/api/advances/${entryId}/files`, form);
}
