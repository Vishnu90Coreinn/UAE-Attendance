import { apiGet, apiPost, apiPostForm } from "./client";
import type { FinAttachment } from "./finance";

export type SalaryCategory = "Worker" | "Employee";
export type SalaryMethod = "Bank" | "Cash";

export interface SalaryPaid {
  paymentId: number;
  /** "None" when advances and deductions used up the whole salary. */
  method: SalaryMethod | "None";
  paidDate: string;
  amount: number;
  entryId: number | null;
  entryNo: string | null;
  voucherCode: string | null;
  voucherId: number | null;
  attachments: FinAttachment[];
}
export interface SalaryLine {
  workerId: number;
  workerCode: string;
  name: string;
  netPay: number;
  advanceRecovered: number;
  defaultMethod: SalaryMethod;
  paid: SalaryPaid | null;
}
export interface SalaryMonth {
  month: string;
  category: SalaryCategory;
  isFinalised: boolean;
  lines: SalaryLine[];
}
export interface SalaryPayInput {
  month: string;
  category: SalaryCategory;
  date: string;
  bankAccountId: number | null;
  cashAccountId: number | null;
  rows: { workerId: number; method: SalaryMethod }[];
}

export function getSalaries(month: string, category: SalaryCategory): Promise<SalaryMonth> {
  return apiGet(`/api/salaries?month=${encodeURIComponent(month)}&category=${category}`);
}
/** Pays every listed person, or no one. */
export function paySalaries(input: SalaryPayInput): Promise<{ people: number; total: number; entryIds: number[] }> {
  return apiPost("/api/salaries", input);
}
export function voidSalaryPayment(paymentId: number, reason: string): Promise<{ people: number }> {
  return apiPost(`/api/salaries/${paymentId}/void`, { reason });
}
export function attachSalaryFiles(paymentId: number, files: File[]): Promise<unknown> {
  const form = new FormData();
  for (const file of files) form.append("files", file);
  return apiPostForm(`/api/salaries/${paymentId}/files`, form);
}
