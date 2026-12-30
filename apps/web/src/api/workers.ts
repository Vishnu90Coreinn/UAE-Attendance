import { apiDelete, apiGet, apiGetAnyFile, apiGetBlob, apiGetFile, apiPost, apiPostForm, apiPut } from "./client";

export interface Worker {
  id: number;
  workerCode: string;
  fullName: string;
  designation: string;
  /** AED per hour; null for Supervisors, who never see wages. */
  hourlyRate: number | null;
  /** AED per month, paid in full for a 30-day month; null for Supervisors. */
  monthlySalary?: number | null;
  /** The worker's own overtime rate in AED per hour; null means the company rate applies (or hidden from Supervisors). */
  overtimeRate: number | null;
  /** The overtime rate that actually applies; null for Supervisors. */
  effectiveOvertimeRate: number | null;
  isActive: boolean;
  /** YYYY-MM-DD, or null when not recorded. */
  joinDate?: string | null;
  emiratesIdIssue?: string | null;
  emiratesIdExpiry?: string | null;
  passportExpiry?: string | null;
  visaIssue?: string | null;
  visaExpiry?: string | null;
  department?: string | null;
  emiratesId?: string | null;
  passportNumber?: string | null;
  phone?: string | null;
  email?: string | null;
  emergencyContact?: string | null;
  workLocation?: string | null;
  notes?: string | null;
  contractSigned?: boolean;
  visaMedicalCleared?: boolean;
  safetyGearIssued?: boolean;
  siteOrientationDone?: boolean;
  wpsRegistered?: boolean;
  badgeIssued?: boolean;
  /** True when a photo is stored; fetch it with getWorkerPhoto. */
  hasPhoto?: boolean;
  nationality?: string | null;
  /** AED per month printed on salary letters; null for Supervisors, who never see wages. */
  housingAllowance?: number | null;
  transportAllowance?: number | null;
  otherAllowance?: number | null;
  /** Bank details for salary-transfer letters; null for Supervisors. */
  bankName?: string | null;
  bankAccountNumber?: string | null;
  iban?: string | null;
  /** Money-exchange payout details; null for Supervisors. */
  exchangeName?: string | null;
  cardNumber?: string | null;
  exchangeAccountNumber?: string | null;
  /** The basic salary printed on salary certificates; independent of the monthly salary. Null until set. */
  basicSalary?: number | null;
  /** Site worker (the default) or office employee. */
  category?: WorkerCategory;
  /** The login linked to an office employee, if any. */
  userId?: number | null;
  username?: string | null;
}

export type WorkerCategory = "Worker" | "Employee";

/** The editable fields, sent as the body of create and update. */
export interface WorkerInput {
  workerCode: string;
  fullName: string;
  designation: string;
  /** Derived from the salary (salary / 240); the server recomputes it. */
  hourlyRate: number;
  monthlySalary: number;
  /** Null or omitted means the worker uses the company overtime rate. */
  overtimeRate?: number | null;
  /** YYYY-MM-DD, or null when unknown. Printed on the payslip. */
  joinDate?: string | null;
  /** Optional profile details; null or omitted means not recorded. */
  department?: string | null;
  emiratesId?: string | null;
  passportNumber?: string | null;
  phone?: string | null;
  email?: string | null;
  emergencyContact?: string | null;
  workLocation?: string | null;
  notes?: string | null;
  /** Onboarding checklist; an omitted item is left unchanged on update. */
  contractSigned?: boolean;
  visaMedicalCleared?: boolean;
  safetyGearIssued?: boolean;
  siteOrientationDone?: boolean;
  wpsRegistered?: boolean;
  badgeIssued?: boolean;
  nationality?: string | null;
  /** AED per month; an omitted allowance is left unchanged on update, 0 clears it. */
  housingAllowance?: number;
  transportAllowance?: number;
  otherAllowance?: number;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  iban?: string | null;
  exchangeName?: string | null;
  cardNumber?: string | null;
  exchangeAccountNumber?: string | null;
  /** Omitted or null leaves the stored basic salary unchanged. */
  basicSalary?: number | null;
  /** A new JPEG portrait, base64 encoded. Omit to keep the stored photo. */
  photoBase64?: string;
  /** True clears the stored photo (ignored when photoBase64 is sent). */
  removePhoto?: boolean;
  /** Omitted leaves the category unchanged (a new record is a Worker). */
  category?: WorkerCategory;
}

export function listWorkers(includeInactive: boolean): Promise<Worker[]> {
  return apiGet<Worker[]>(`/api/workers?includeInactive=${includeInactive}`);
}

/** The suggested ID for the next new worker, for example EMP-005. */
export async function getNextWorkerCode(): Promise<string> {
  const response = await apiGet<{ workerCode: string }>("/api/workers/next-code");
  return response.workerCode;
}

export function createWorker(input: WorkerInput): Promise<Worker> {
  return apiPost<Worker>("/api/workers", input);
}

export function updateWorker(id: number, input: WorkerInput): Promise<Worker> {
  return apiPut<Worker>(`/api/workers/${id}`, input);
}

/** The worker's stored portrait as a JPEG. */
export function getWorkerPhoto(id: number): Promise<Blob> {
  return apiGetFile(`/api/workers/${id}/photo`, "image/jpeg");
}

/** The worker's record as a PDF (Managers, Administrators and HR). */
export function getWorkerProfilePdf(id: number): Promise<Blob> {
  return apiGetBlob(`/api/workers/${id}/profile/pdf`);
}

export function deactivateWorker(id: number): Promise<Worker> {
  return apiPost<Worker>(`/api/workers/${id}/deactivate`, undefined);
}

export function activateWorker(id: number): Promise<Worker> {
  return apiPost<Worker>(`/api/workers/${id}/activate`, undefined);
}

/** A hard delete; the API answers 409 when the worker already has records. */
export function deleteWorker(id: number): Promise<void> {
  return apiDelete(`/api/workers/${id}`);
}

/** A document that has expired or expires within a month; daysLeft is negative once it has expired. */
export interface ExpiringDocument {
  workerId: number;
  workerCode: string;
  workerName: string;
  document: string;
  expiry: string;
  daysLeft: number;
}

export function listExpiringDocuments(): Promise<ExpiringDocument[]> {
  return apiGet<ExpiringDocument[]>("/api/workers/expiring-documents");
}

export type WorkerDocumentType = "Passport" | "Visa" | "EmiratesId" | "LabourCard";

export interface WorkerDocumentFile {
  id: number;
  fileName: string;
  contentType: string;
  size: number;
  uploadedUtc: string;
  uploadedBy: string;
}

export interface WorkerDocument {
  type: WorkerDocumentType;
  number: string | null;
  issueDate: string | null;
  expiryDate: string | null;
  files: WorkerDocumentFile[];
  previous: WorkerDocumentFile[];
}

export function listWorkerDocuments(workerId: number): Promise<WorkerDocument[]> {
  return apiGet<WorkerDocument[]>(`/api/workers/${workerId}/documents`);
}

export function saveWorkerDocument(workerId: number, type: WorkerDocumentType, form: FormData): Promise<WorkerDocument[]> {
  return apiPostForm<WorkerDocument[]>(`/api/workers/${workerId}/documents/${type}`, form);
}

export function getWorkerDocumentFile(workerId: number, fileId: number): Promise<Blob> {
  return apiGetAnyFile(`/api/workers/${workerId}/documents/files/${fileId}`);
}

export function deleteWorkerDocumentFile(workerId: number, fileId: number): Promise<void> {
  return apiDelete(`/api/workers/${workerId}/documents/files/${fileId}`);
}

/** Ids of active people with a document to renew or a copy still to upload. */
export function listDocumentAttention(): Promise<number[]> {
  return apiGet<number[]>("/api/workers/documents-attention");
}
