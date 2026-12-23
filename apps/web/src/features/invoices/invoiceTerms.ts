/** The payment terms offered as buttons: the label on the button, the words printed, and the days until payment is due. */
export const TERMS = [
  { label: "On receipt", text: "Due on Receipt", days: 0 },
  { label: "15 days", text: "15 days", days: 15 },
  { label: "30 days", text: "30 days", days: 30 },
  { label: "60 days", text: "60 days", days: 60 },
] as const;

/** Days meant by written payment terms ("Due on Receipt", "Net 45 days"); null when the words do not say. */
export function termDays(text: string): number | null {
  const value = text.trim();
  if (/^(due )?on receipt$/i.test(value)) return 0;
  const match = /^(net )?(\d{1,3}) days?$/i.exec(value);
  return match ? Number(match[2]) : null;
}

/** A yyyy-MM-dd date moved on by whole days; an empty or unfinished date stays empty. */
export function addDays(iso: string, days: number): string {
  const start = Date.parse(`${iso}T00:00:00Z`);
  return Number.isNaN(start) ? "" : new Date(start + days * 86_400_000).toISOString().slice(0, 10);
}

export function daysFrom(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
