import type { InvoiceSummary } from "../../api/invoices";
import type { TrendDay } from "./useDashboardData";

/** Colour is kept for status only: red is late or absent, amber is due soon, green is present. Everything else is neutral. */
export const STATUS = { present: "#1f8a4c", absent: "#c93c37", leave: "#8b9a9e", open: "#9fb0b4" } as const;

export const money = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

const utc = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options });
const dayFmt = utc({ weekday: "short", day: "numeric", month: "short" });
const dayMonthFmt = utc({ day: "numeric", month: "short" });
const monthFmt = utc({ month: "long" });
const at = (iso: string) => new Date(`${iso}T00:00:00Z`);
/** "2026-11-21" as "Sat 21 Nov". */
export const shortDay = (iso: string) => dayFmt.format(at(iso)).replace(",", "");
export const dayMonth = (iso: string) => dayMonthFmt.format(at(iso));
/** "2026-11" as "November". */
export const monthName = (period: string) => monthFmt.format(at(`${period}-01`));
export const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Sunday is the site workers' paid day off, so nothing is expected to be recorded for it. */
export const isSunday = (iso: string) => at(iso).getUTCDay() === 0;
/** A paid day off nobody worked: the site is closed rather than missing its attendance. */
export const siteClosed = (day: TrendDay) => (!!day.holiday || isSunday(day.date)) && day.present === 0;
/** Whether anybody has been marked that day. Approved leave writes its own records, so leave alone does not count. */
export const nothingRecorded = (day: TrendDay) => day.present + day.absent === 0 && (day.notRecorded > 0 || day.onLeave === 0);

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const focusClass = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500";

export const dubaiDate = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/** Totals over the invoice list: what is still owed, how late the owed part is, and who to chase first. */
export function invoiceTotals(invoices: InvoiceSummary[]) {
  const today = dubaiDate();
  const open = invoices.filter((i) => i.displayStatus === "Issued" || i.displayStatus === "PartPaid");
  const late = open.filter((i) => i.isOverdue);
  const sum = (list: InvoiceSummary[], pick: (i: InvoiceSummary) => number) => list.reduce((a, i) => a + pick(i), 0);
  const lateBy = (i: InvoiceSummary) => daysBetween(i.dueDate, today);
  const bucket = (from: number, to: number) => sum(open.filter((i) => lateBy(i) >= from && lateBy(i) <= to), (i) => i.balanceDue);
  return {
    outstanding: sum(open, (i) => i.balanceDue),
    openCount: open.length,
    overdue: sum(late, (i) => i.balanceDue),
    overdueCount: late.length,
    aging: {
      current: bucket(-Infinity, 0),
      upTo30: bucket(1, 30),
      upTo60: bucket(31, 60),
      over60: bucket(61, Infinity),
    },
    /** Most overdue first, then soonest due. */
    unpaid: [...open].sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 5),
    today,
  };
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export interface QuickAction {
  to: string;
  label: string;
  icon: import("lucide-react").LucideIcon;
  /** Nothing left to do: drawn as a switched-off button saying so. */
  done?: boolean;
}
