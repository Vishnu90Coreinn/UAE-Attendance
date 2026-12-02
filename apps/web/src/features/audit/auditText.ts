import type { AuditRow } from "../../api/audit";

/** "FinExpenseVoided" -> "Expense voided", "hourlyRate" -> "Hourly rate". */
export function words(name: string): string {
  const spaced = name
    .replace(/^Fin(?=[A-Z])/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .replace(/ utc$/, "")
    .replace(/\b(id|ip|vat|trn|iban|lpo|wps)\b/g, (word) => word.toUpperCase());
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

const STAMP = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)?$/;

export function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (value === true) return "Yes";
  if (value === false) return "No";
  if (Array.isArray(value)) return value.length ? value.map(show).join(", ") : "—";
  if (typeof value === "object") return Object.entries(value).map(([key, item]) => `${words(key)}: ${show(item)}`).join("; ");
  // Stored times are UTC, with or without the "Z"; they are shown like the rows themselves, in UAE time.
  if (typeof value === "string" && STAMP.test(value)) return when(/(Z|[+-]\d\d:\d\d)$/.test(value) ? value : `${value}Z`);
  return String(value);
}

export interface Details {
  /** Old and new values: for a data change, and for events that recorded them. */
  changes: { field: string; old: unknown; new: unknown }[];
  /** Everything else worth showing. */
  facts: { field: string; value: unknown }[];
}

const isPair = (value: unknown): value is { old: unknown; new: unknown } =>
  !!value && typeof value === "object" && "old" in value && "new" in value;

/** The value as shown, with the record's name where it is an id: "Ali (W-003) #3". */
export function shown(row: AuditRow, field: string, value: unknown): string {
  const names = row.names?.[field];
  if (!names) return show(value);
  const one = (id: unknown) => (names[String(id)] ? `${names[String(id)]} #${id}` : show(id));
  return Array.isArray(value) ? value.map(one).join(", ") || "—" : one(value);
}

export function parseDetails(row: AuditRow): Details {
  const empty: Details = { changes: [], facts: [] };
  if (!row.detailsJson) return empty;
  let parsed: unknown;
  try {
    parsed = JSON.parse(row.detailsJson);
  } catch {
    return { changes: [], facts: [{ field: "Details", value: row.detailsJson }] };
  }
  if (!parsed || typeof parsed !== "object") return { changes: [], facts: [{ field: "Details", value: parsed }] };

  const data = parsed as Record<string, unknown>;
  const source = row.source === "Change" ? (data.changes as Record<string, unknown>) ?? {} : data;
  const result: Details = { changes: [], facts: [] };
  if (row.source === "Change") {
    for (const [field, value] of Object.entries((data.subject as Record<string, unknown>) ?? {})) {
      if (!(field in source)) result.facts.push({ field, value });
    }
  }
  for (const [field, value] of Object.entries(source)) {
    if (isPair(value)) result.changes.push({ field, old: value.old, new: value.new });
    else result.facts.push({ field, value });
  }
  return result;
}

/** The record's name or number, when the row carries one, so a list reads without opening every row. */
export function subjectOf(row: AuditRow): string {
  const { changes, facts } = parseDetails(row);
  const values = new Map<string, unknown>([
    ...changes.map((c) => [c.field.toLowerCase(), c.new ?? c.old] as const),
    ...facts.map((f) => [f.field.toLowerCase(), f.value] as const),
  ]);
  // Failing a name of its own, the record is known by the person it belongs to.
  const worker = Object.entries(row.names ?? {}).find(([field]) => /workerid|workerids|workerschanged/i.test(field))?.[1];
  const people = Object.values(worker ?? {});
  for (const key of ["fullname", "workername", "name", "username", "entryno", "billno", "transferno", "number", "workercode", "workdate", "date", "month", "period", "file"]) {
    const value = values.get(key);
    if (typeof value === "string" && value) {
      return people.length === 1 && /^(workdate|date|month|period)$/.test(key) ? `${people[0]} · ${value}` : value;
    }
  }
  return people.length === 1 ? people[0] : "";
}

const WHEN = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dubai", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
});

export const when = (utc: string) => WHEN.format(new Date(utc));

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" });
const DAY_TITLE = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", weekday: "short", day: "2-digit", month: "short", year: "numeric" });
const CLOCK = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

/** The UAE calendar day as yyyy-MM-dd, `back` days before `from`. */
export const uaeDay = (from: Date = new Date(), back = 0) => DAY.format(new Date(from.getTime() - back * 86_400_000));
export const clock = (utc: string) => CLOCK.format(new Date(utc));

export function dayTitle(utc: string, now: Date = new Date()): string {
  const day = uaeDay(new Date(utc));
  const title = DAY_TITLE.format(new Date(utc));
  return day === uaeDay(now) ? `Today · ${title}` : day === uaeDay(now, 1) ? `Yesterday · ${title}` : title;
}

export function ago(utc: string, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - Date.parse(utc)) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  const days = Math.floor(minutes / 1440);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}
