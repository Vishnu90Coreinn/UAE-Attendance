const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * A typed date as yyyy-MM-dd, reading the day first: 23/11/2026, 23-11-26, 23.11.2026, 23 Nov 2026, 23112026.
 * yyyy-MM-dd is accepted too, as it cannot be misread. A two-digit year counts only once typing has finished.
 * Null when it is not a date.
 */
export function parseDayFirst(text: string, finished = true): string | null {
  const value = text.trim().toLowerCase();
  let parts: [string, string, string] | null = null;
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (m) parts = [m[1], m[2], m[3]];
  else if ((m = /^(\d{2})(\d{2})(\d{4})$/.exec(value))) parts = [m[3], m[2], m[1]];
  else if ((m = /^(\d{1,2})(?:\s*[/.-]\s*|\s+)(\d{1,2}|[a-z]{3,9})(?:\s*[/.-]\s*|\s+)(\d{2}|\d{4})$/.exec(value))) {
    if (m[3].length === 2 && !finished) return null;
    const month = /^\d/.test(m[2]) ? Number(m[2]) : MONTHS.indexOf(m[2].slice(0, 3)) + 1;
    parts = [m[3].length === 2 ? `20${m[3]}` : m[3], String(month), m[1]];
  }
  if (!parts) return null;
  const [y, mo, d] = parts.map(Number);
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (y < 1900 || date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}
