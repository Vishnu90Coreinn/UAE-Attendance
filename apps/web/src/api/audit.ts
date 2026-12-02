import { apiGet, apiGetFile } from "./client";

export interface AuditRow {
  /** "Event" is a named action; "Change" holds a record's old and new values. */
  source: "Event" | "Change";
  id: number;
  timestampUtc: string;
  user: string | null;
  ipAddress: string | null;
  userAgent?: string | null;
  /** The role held when it was done; null on older entries. */
  actorRole?: string | null;
  correlationId: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  detailsJson: string | null;
  /** Field, then id, to the record's name today. */
  names?: Record<string, Record<string, string>> | null;
}

export interface AuditPageResult {
  rows: AuditRow[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AuditOptions {
  users: { username: string; role: string | null }[];
  entityTypes: string[];
  dataSizeMb: number;
}

export interface AuditSummary {
  today: number;
  failedSignIns: number;
  lockedAccounts: number;
  valueChanges: number;
  systemEntries: number;
}

export const AUDIT_FILTERS = ["q", "category", "from", "to", "user", "source", "entityType", "entityId", "correlationId"] as const;
export type AuditFilter = Partial<Record<(typeof AUDIT_FILTERS)[number], string>> & { includeSystem?: boolean };

function query(filter: AuditFilter, extra: Record<string, string | number> = {}) {
  const params = new URLSearchParams();
  for (const name of AUDIT_FILTERS) if (filter[name]) params.set(name, filter[name]!);
  if (filter.includeSystem === false) params.set("includeSystem", "false");
  for (const [name, value] of Object.entries(extra)) params.set(name, String(value));
  return params.toString();
}

export const listAudit = (filter: AuditFilter, page: number, pageSize: number, signal?: AbortSignal) =>
  apiGet<AuditPageResult>(`/api/audit?${query(filter, { page, pageSize })}`, signal);
export const getAuditOptions = () => apiGet<AuditOptions>("/api/audit/options");
export const getAuditSummary = () => apiGet<AuditSummary>("/api/audit/summary");
export const exportAudit = (filter: AuditFilter, format: "xlsx" | "csv") =>
  apiGetFile(`/api/audit/export?${query(filter, format === "csv" ? { format } : {})}`,
    format === "csv" ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
