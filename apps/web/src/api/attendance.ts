import { apiDelete, apiGet, apiGetBlob, apiGetFile, apiPost, apiPut } from "./client";
import type { Worker } from "./workers";

import type { LeaveStatusValue } from "../utils/leaveStatuses";

export type AttendanceStatus = "Present" | "Absent" | LeaveStatusValue | null;
/** Where an entry is in the supervisor-to-manager approval flow. Only Approved entries reach payroll. */
export type ApprovalStatus = "Submitted" | "Approved" | "Rejected";
export interface AttendanceRecord {
  status: Exclude<AttendanceStatus, null>;
  basicHours: number;
  overtimeHours: number;
  approvalStatus: ApprovalStatus;
  /** Why a manager sent the entry back; null unless it is Rejected. */
  rejectionReason: string | null;
}
export interface DailyPay {
  basicPay: number;
  overtimePay: number;
  totalPay: number;
  daysWorked: number;
}
export interface AttendanceRow {
  worker: Worker;
  record: AttendanceRecord | null;
  /** Null for Supervisors, who never see pay. */
  dailyPay: DailyPay | null;
  /** The unrounded rate per basic hour, for open days paid by the month's calendar days. */
  basicRate?: number | null;
  /** The leave type when approved leave covers this day; the day is then filled in and locked. */
  approvedLeave?: string | null;
}
export interface AttendanceDay {
  date: string;
  isFinalised: boolean;
  rows: AttendanceRow[];
  /** Entries on this date waiting for a manager. */
  pendingCount: number;
  /** The public holiday on this date, if any: workers are paid for it without attendance. */
  holiday?: string | null;
}
export interface AttendanceInput {
  workerId: number;
  /** Explicit null removes the record as part of the atomic day save. */
  status: AttendanceStatus;
  basicHours: number;
  overtimeHours: number;
}
export interface AttendanceDayCount {
  date: string;
  count: number;
}
export interface AttendanceSummary {
  submittedTotal: number;
  submitted: AttendanceDayCount[];
  rejectedTotal: number;
  rejected: AttendanceDayCount[];
}
/** Head-count per day, without pay. */
export interface AttendanceTrendDay {
  date: string;
  present: number;
  absent: number;
  onLeave: number;
  notRecorded: number;
  total: number;
  /** The public holiday on this day, if any. */
  holiday?: string | null;
}
/** The `days` days ending on `to`, oldest first, from one request. */
export function getAttendanceTrend(
  to: string,
  days: number,
): Promise<AttendanceTrendDay[]> {
  return apiGet(
    `/api/attendance/trend?to=${encodeURIComponent(to)}&days=${days}`,
  );
}
export function getAttendance(date: string): Promise<AttendanceDay> {
  return apiGet(`/api/attendance?date=${encodeURIComponent(date)}`);
}
export function saveAttendance(
  date: string,
  rows: AttendanceInput[],
): Promise<AttendanceDay> {
  return apiPut(`/api/attendance/${encodeURIComponent(date)}`, rows);
}
export function deleteAttendance(
  date: string,
  workerId: number,
): Promise<void> {
  return apiDelete(`/api/attendance/${encodeURIComponent(date)}/${workerId}`);
}
/** Manager/Administrator: approve the given workers' submitted entries, or every submitted entry when omitted. */
export function approveAttendance(
  date: string,
  workerIds?: number[],
): Promise<AttendanceDay> {
  return apiPost(`/api/attendance/${encodeURIComponent(date)}/approve`, {
    workerIds: workerIds ?? null,
  });
}
/** Manager/Administrator: send submitted entries back to the supervisor with a reason. */
export function rejectAttendance(
  date: string,
  workerIds: number[],
  reason: string,
): Promise<AttendanceDay> {
  return apiPost(`/api/attendance/${encodeURIComponent(date)}/reject`, {
    workerIds,
    reason,
  });
}
export const EXCEL_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** The saved attendance for a day as a printable PDF or an Excel workbook. */
export function getAttendanceExport(date: string, format: "pdf" | "excel"): Promise<Blob> {
  const path = `/api/attendance/${encodeURIComponent(date)}/export/${format}`;
  return format === "pdf" ? apiGetBlob(path) : apiGetFile(path, EXCEL_TYPE);
}

/** One PDF (a page per day) or one Excel workbook (a sheet per day) from `from` to `to`, inclusive, yyyy-MM-dd. */
export function getAttendanceRangeExport(from: string, to: string, format: "pdf" | "excel"): Promise<Blob> {
  const path = `/api/attendance/export/${format}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  return format === "pdf" ? apiGetBlob(path) : apiGetFile(path, EXCEL_TYPE);
}

export function getAttendanceSummary(): Promise<AttendanceSummary> {
  return apiGet("/api/attendance/summary");
}
