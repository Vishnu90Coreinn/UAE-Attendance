const MONTH = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });
function parts(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return { year, month, day, label: MONTH.format(new Date(Date.UTC(year, month - 1, day))) };
}

/**
 * A request's dates the way people say them: "25-28 Nov" within a month, "28 Nov - 2 Dec" across two, a single day on
 * its own. The year appears only when it is not this year, so a request from last December is not mistaken for this one.
 */
export function formatRange(start: string, end: string): string {
  const a = parts(start);
  const b = parts(end);
  const thisYear = new Date().getUTCFullYear();
  const year = (y: number) => (y === thisYear ? "" : ` ${y}`);
  if (start === end) return `${a.day} ${a.label}${year(a.year)}`;
  if (a.year === b.year && a.month === b.month) return `${a.day}–${b.day} ${a.label}${year(a.year)}`;
  return `${a.day} ${a.label}${a.year === b.year ? "" : year(a.year)} – ${b.day} ${b.label}${year(b.year)}`;
}
