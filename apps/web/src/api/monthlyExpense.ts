import { apiGet, apiGetBlob, apiPut } from "./client";

export interface MonthlyExpenseItem {
  name: string;
  /** For a SIM card, its mobile number. */
  reference: string;
  amount: number;
}

export interface MonthlyExpenseLine {
  name: string;
  note: string;
  amount: number;
  items: MonthlyExpenseItem[];
}

export interface MonthlyExpense {
  /** yyyy-MM */
  month: string;
  label: string;
  /** False while this is a starting point that nobody has saved yet. */
  saved: boolean;
  copiedFrom: string | null;
  updatedBy: string | null;
  updatedUtc: string | null;
  lines: MonthlyExpenseLine[];
  total: number;
  previousMonth: string | null;
  previousTotal: number | null;
  /** Net salaries from payroll; null without payroll access or for a month not started. */
  salary: { amount: number; finalised: boolean } | null;
}

export function getMonthlyExpense(month: string): Promise<MonthlyExpense> {
  return apiGet(`/api/finance/monthly-expense/${encodeURIComponent(month)}`);
}

export function saveMonthlyExpense(month: string, lines: MonthlyExpenseLine[]): Promise<MonthlyExpense> {
  return apiPut(`/api/finance/monthly-expense/${encodeURIComponent(month)}`, { lines });
}

export function monthlyExpensePdf(month: string): Promise<Blob> {
  return apiGetBlob(`/api/finance/monthly-expense/${encodeURIComponent(month)}/pdf`);
}
