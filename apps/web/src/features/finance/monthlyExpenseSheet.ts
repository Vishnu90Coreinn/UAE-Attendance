import type { MonthlyExpense, MonthlyExpenseLine } from "../../api/monthlyExpense";
import { formatMoney, parseMoneyInput, sumMoney } from "./financeFormat";

/** The sheet as it is being typed: amounts stay text until saved, and each row keeps a key of its own. */
export interface DraftItem { key: number; name: string; reference: string; amount: string }
export interface DraftLine { key: number; name: string; note: string; amount: string; items: DraftItem[] }

let nextKey = 0;
export const newItem = (): DraftItem => ({ key: ++nextKey, name: "", reference: "", amount: "" });
export const newLine = (): DraftLine => ({ key: ++nextKey, name: "", note: "", amount: "", items: [] });

const text = (amount: number) => (amount === 0 ? "" : formatMoney(amount));

export function toDraft(sheet: MonthlyExpense): DraftLine[] {
  return sheet.lines.map((line) => ({
    key: ++nextKey,
    name: line.name,
    note: line.note ?? "",
    amount: text(line.amount),
    items: line.items.map((item) => ({ key: ++nextKey, name: item.name, reference: item.reference ?? "", amount: text(item.amount) })),
  }));
}

/** An empty box is zero; anything else that is not a plain amount of zero or more is null. */
export function amountOf(value: string): number | null {
  if (value.trim() === "") return 0;
  const parsed = parseMoneyInput(value);
  return parsed === null || parsed < 0 ? null : parsed;
}

/** Writes a readable amount the usual way once the box is left: 12000 becomes 12,000.00. Anything else stays for the person to fix. */
export function tidyAmount(value: string): string {
  const amount = amountOf(value);
  return amount === null || value.trim() === "" ? value : formatMoney(amount);
}

export function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}

export function lineTotal(line: DraftLine): number {
  return line.items.length > 0 ? sumMoney(line.items.map((item) => amountOf(item.amount) ?? 0)) : (amountOf(line.amount) ?? 0);
}

/** What to send, or why it cannot be sent yet. */
export function toLines(draft: DraftLine[]): { lines: MonthlyExpenseLine[] } | { error: string } {
  if (draft.length === 0) return { error: "Add at least one line." };
  const lines: MonthlyExpenseLine[] = [];
  for (const line of draft) {
    const name = line.name.trim();
    if (!name) return { error: "Give every line a name." };
    if (line.items.some((item) => !item.name.trim())) return { error: `${name}: give every entry a name.` };
    const bad = line.items.length > 0 ? line.items.some((item) => amountOf(item.amount) === null) : amountOf(line.amount) === null;
    if (bad) return { error: `${name}: enter amounts of zero or more, with up to two decimals.` };
    lines.push({
      name,
      note: line.note.trim(),
      amount: lineTotal(line),
      items: line.items.map((item) => ({ name: item.name.trim(), reference: item.reference.trim(), amount: amountOf(item.amount)! })),
    });
  }
  return { lines };
}

/** A cell that starts like a formula would run when the file is opened in Excel, so text like that is marked. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function monthlyExpenseCsv(sheet: MonthlyExpense): string {
  const rows = [["Item", "Detail", "Number", "Amount (AED)"]];
  for (const line of sheet.lines) {
    rows.push([line.name, line.note, "", line.amount.toFixed(2)]);
    for (const item of line.items) rows.push(["", item.name, item.reference, item.amount.toFixed(2)]);
  }
  rows.push(["Total expense", "", "", sheet.total.toFixed(2)]);
  return "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** "+ AED 120.00 on October 2026": how the month compares with the last one saved. */
export function changeNote(total: number, previous: number | null, label: string): string {
  if (previous === null) return "No earlier month to compare";
  const change = sumMoney([total, -previous]);
  if (change === 0) return `Same as ${label}`;
  return `${change > 0 ? "+" : "−"} AED ${formatMoney(Math.abs(change))} on ${label}`;
}

export function monthLabel(month: string): string {
  const [year, number] = month.split("-").map(Number);
  if (!year || !number) return month;
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, number - 1, 1)));
}
