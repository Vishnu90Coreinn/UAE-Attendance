import type { AuditRow } from "../../api/audit";
import { parseDetails, subjectOf, words } from "./auditText";

export type Tone = "danger" | "warn" | "ok" | "info" | "neutral";

/** Everything one request saved: its named actions and the records it changed. */
export interface AuditEntry {
  key: string;
  rows: AuditRow[];
  lead: AuditRow;
  title: string;
  /** The record's name, and its type and id. */
  subject: string;
  reference: string;
  badge: string;
  tone: Tone;
  fieldCount: number;
  system: boolean;
}

/** Several entries that tell one story: repeated failed sign-ins, or one burst of automatic work. */
export interface AuditGroup {
  key: string;
  title: string;
  note: string;
  badge: string;
  tone: Tone;
  entries: AuditEntry[];
}

export type AuditItem = AuditEntry | AuditGroup;
export const isGroup = (item: AuditItem): item is AuditGroup => "entries" in item;

const TITLES: Record<string, string> = {
  LoginSucceeded: "Signed in",
  LoginFailed: "Sign-in failed",
  AccountLocked: "Account locked after repeated failures",
  FileDownloaded: "File downloaded",
};

function titleOf(lead: AuditRow, records: number): string {
  if (lead.source === "Change") {
    return records > 1 ? `${records} records saved` : `${words(lead.entityType ?? "Record")} ${lead.action.toLowerCase()}`;
  }
  if (lead.action === "LoginFailed") {
    const reason = parseDetails(lead).facts.find((fact) => fact.field.toLowerCase() === "reason")?.value;
    if (reason === "WrongPassword") return "Wrong password";
    if (reason === "Locked") return "Sign-in refused: account is locked";
  }
  return TITLES[lead.action] ?? words(lead.action);
}

function look(action: string): { badge: string; tone: Tone } {
  if (action === "LoginFailed" || action === "AccountLocked") return { badge: "Security", tone: "danger" };
  if (action === "LoginSucceeded") return { badge: "Sign-in", tone: "ok" };
  if (/Deleted|Voided|Removed|Cancelled|Rejected|Purged/.test(action)) return { badge: "Removed", tone: "danger" };
  if (/Password|Role|Deactivated|Reopened|Unlocked|Rebuilt/.test(action)) return { badge: "Review", tone: "warn" };
  if (action === "FileDownloaded") return { badge: "Download", tone: "neutral" };
  if (/Approved/.test(action)) return { badge: "Approved", tone: "ok" };
  if (/Added|Created|Issued/.test(action)) return { badge: "Created", tone: "ok" };
  return { badge: "Changed", tone: "info" };
}

/** "PV-0006 to PV-0020" for numbered records, else the first few names. */
function span(names: string[]): string {
  const found = [...new Set(names.filter(Boolean))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  if (found.length < 2) return found[0] ?? "";
  if (found.every((name) => /^[A-Z]+-\d+$/.test(name))) return `${found[0]} to ${found[found.length - 1]}`;
  return found.length <= 3 ? found.join(", ") : `${found.slice(0, 3).join(", ")} and ${found.length - 3} more`;
}

function toEntry(rows: AuditRow[]): AuditEntry {
  const lead = rows.find((row) => row.source === "Event") ?? rows[0];
  const records = rows.filter((row) => row.source === "Change");
  // The record the entry is about: the one the action names, else the first one changed.
  const about = records.find((row) => row.entityType === lead.entityType) ?? records[0] ?? lead;
  const type = about.entityType ?? lead.entityType;
  const id = about.entityId ?? lead.entityId;
  const system = lead.user === "system";
  const same = rows.filter((row) => row.source === "Event" && row.action === lead.action);
  const repeated = same.length;
  const subject = repeated > 1 ? span(same.map(subjectOf)) : subjectOf(about) || subjectOf(lead) || (type === "User" ? lead.user ?? "" : "");
  return {
    key: `${lead.source}-${lead.id}`,
    rows,
    lead,
    title: repeated > 1 ? `${titleOf(lead, records.length)} × ${repeated}` : titleOf(lead, records.length),
    subject,
    // The database id only helps when there is no name or number to show; the drawer always has it.
    reference: type ? (!subject && id && id !== "new" ? `${words(type)} ${id}` : words(type)) : "",
    ...(system ? { badge: "System", tone: "neutral" as Tone } : look(lead.action)),
    fieldCount: records.reduce((sum, row) => sum + parseDetails(row).changes.length, 0),
    system,
  };
}

const time = (entry: AuditEntry) => Date.parse(entry.lead.timestampUtc);
const isFailure = (entry: AuditEntry) => entry.lead.action === "LoginFailed" || entry.lead.action === "AccountLocked";

function collapse(run: AuditEntry[]): AuditItem[] {
  const first = run[0];
  if (isFailure(first) && run.length >= 3) {
    const addresses = [...new Set(run.flatMap((e) => (e.lead.ipAddress ? [e.lead.ipAddress] : [])))];
    const locked = run.some((e) => e.lead.action === "AccountLocked");
    const failed = run.filter((e) => e.lead.action === "LoginFailed").length;
    return [{
      key: `group-${first.key}`, entries: run, badge: "Security", tone: "danger",
      title: `${failed} failed sign-ins for ${first.lead.user ?? "an unknown user"}${locked ? ", account locked" : ""}`,
      note: addresses.length ? `From ${addresses.join(", ")}` : "Address not recorded",
    }];
  }
  if (!first.system && !isFailure(first) && run.length >= 3) {
    const numbers = span(run.map((e) => e.subject));
    return [{
      key: `group-${first.key}`, entries: run, badge: first.badge, tone: first.tone,
      title: `${first.title} × ${run.length}`,
      note: numbers || "Done together",
    }];
  }
  if (first.system && run.length >= 2) {
    const types = [...new Set(run.flatMap((e) => (e.lead.entityType ? [words(e.lead.entityType)] : [])))];
    return [{
      key: `group-${first.key}`, entries: run, badge: "System", tone: "neutral",
      title: `${run.length} automatic system changes`,
      note: `${types.join(", ")} · no user action`,
    }];
  }
  return run;
}

/** Rows arrive newest first. Grouping covers the rows on one page only. */
export function groupAudit(rows: AuditRow[]): AuditItem[] {
  const requests = new Map<string, AuditRow[]>();
  for (const row of rows) {
    const key = row.correlationId ? `request-${row.correlationId}` : `${row.source}-${row.id}`;
    const found = requests.get(key);
    if (found) found.push(row);
    else requests.set(key, [row]);
  }

  const together = (previous: AuditEntry, next: AuditEntry) =>
    (isFailure(previous) && isFailure(next) && previous.lead.user === next.lead.user && time(previous) - time(next) <= 15 * 60_000)
    || (previous.system && next.system && time(previous) - time(next) <= 60_000)
    // The same person doing the same thing within two seconds is one bulk operation.
    || (!previous.system && !isFailure(previous) && previous.lead.user === next.lead.user && previous.lead.action === next.lead.action
      && previous.lead.source === next.lead.source && previous.lead.entityType === next.lead.entityType && time(previous) - time(next) <= 2_000);
  const items: AuditItem[] = [];
  let run: AuditEntry[] = [];
  for (const entry of [...requests.values()].map(toEntry)) {
    if (run.length && !together(run[run.length - 1], entry)) {
      items.push(...collapse(run));
      run = [];
    }
    run.push(entry);
  }
  if (run.length) items.push(...collapse(run));
  return items;
}

/** "Chrome on Windows" from a user agent; empty when there is none. */
export function device(userAgent: string | null | undefined): string {
  if (!userAgent) return "";
  const match = (list: [RegExp, string][]) => list.find(([pattern]) => pattern.test(userAgent))?.[1];
  const browser = match([[/Edg\//, "Edge"], [/Firefox\//, "Firefox"], [/Chrome\//, "Chrome"], [/Safari\//, "Safari"]]);
  const system = match([[/Android/, "Android"], [/iPhone|iPad/, "iOS"], [/Windows/, "Windows"], [/Mac OS/, "macOS"], [/Linux/, "Linux"]]);
  return [browser, system].filter(Boolean).join(" on ") || userAgent.slice(0, 60);
}
