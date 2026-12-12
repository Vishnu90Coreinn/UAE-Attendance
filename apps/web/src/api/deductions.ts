import { apiGet, apiPost, apiPut } from "./client";

export interface DeductionType {
  id: number;
  name: string;
  isActive: boolean;
}
export interface DeductionEntry {
  deductionTypeId: number;
  amount: number;
  note: string;
}
export interface MonthDeductionWorker {
  workerId: number;
  workerCode: string;
  fullName: string;
  isActive: boolean;
  entries: DeductionEntry[];
  /** "Worker" (site) or "Employee" (office). */
  category?: string;
  /** True when this row is the signed-in HR user's own record: only a manager or administrator may change it. */
  isSelf?: boolean;
  /** True when Advance / Loan for this month is filled from salary advances and cannot be typed. */
  fromAdvances?: boolean;
  /** True for an office employee whose payroll for the month is finalised. */
  locked?: boolean;
}
export interface MonthDeductions {
  month: string;
  isFinalised: boolean;
  types: DeductionType[];
  workers: MonthDeductionWorker[];
}

export function listDeductionTypes(): Promise<DeductionType[]> {
  return apiGet("/api/deduction-types");
}
export function createDeductionType(name: string): Promise<DeductionType> {
  return apiPost<DeductionType>("/api/deduction-types", { name });
}
export function updateDeductionType(
  id: number,
  name: string,
  isActive: boolean,
): Promise<DeductionType> {
  return apiPut<DeductionType>(`/api/deduction-types/${id}`, { name, isActive });
}
export function getDeductions(month: string): Promise<MonthDeductions> {
  return apiGet(`/api/deductions?month=${encodeURIComponent(month)}`);
}
/** Replaces each listed worker's deductions for the month. Workers not listed are left unchanged. */
export function saveDeductions(
  month: string,
  workers: { workerId: number; entries: DeductionEntry[] }[],
): Promise<MonthDeductions> {
  return apiPut<MonthDeductions>(`/api/deductions/${encodeURIComponent(month)}`, { workers });
}

export interface DeductionAddResult {
  /** Rows counted at once. */
  applied: number;
  /** Rows waiting for a manager's approval. */
  pending: number;
  month: MonthDeductions;
}
/** Adds an amount of one type to each person's month. Without the approve key, each row waits for a manager. */
export function addDeductions(
  month: string,
  deductionTypeId: number,
  rows: { workerId: number; amount: number; note: string }[],
): Promise<DeductionAddResult> {
  return apiPost<DeductionAddResult>(`/api/deductions/${encodeURIComponent(month)}/additions`, { deductionTypeId, rows });
}
