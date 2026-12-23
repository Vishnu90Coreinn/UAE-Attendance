import { apiDelete, apiGet, apiGetFile, apiPost, apiPut } from "./client";

export interface DocumentSettings {
  companyName: string;
  companySubtitle: string;
  companyNameAr: string;
  mobile: string;
  address1: string;
  address2: string;
  email: string;
  financeMobile: string;
  financeEmail: string;
  trn: string;
  /** Printed on the partners' year-end agreement. */
  tradeLicense: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  iban: string;
  defaultPaymentTerms: string;
  defaultInvoiceNotes: string;
  nextInvoiceNumber: number;
  signerName: string;
  signerTitle: string;
  hasLogo: boolean;
  hasSeal: boolean;
  hasSignature: boolean;
}

export type DocumentSettingsInput = Omit<DocumentSettings, "nextInvoiceNumber" | "hasLogo" | "hasSeal" | "hasSignature"> & { nextInvoiceNumber?: number };
export type DocumentImageKind = "logo" | "seal" | "signature";

export function getDocumentSettings(): Promise<DocumentSettings> {
  return apiGet("/api/documents/settings");
}
export function updateDocumentSettings(input: DocumentSettingsInput): Promise<DocumentSettings> {
  return apiPut<DocumentSettings>("/api/documents/settings", input);
}
/** The uploaded picture itself. The server answers PNG or JPEG, and the request has to name which one it expects. */
export async function getDocumentImage(kind: DocumentImageKind): Promise<Blob> {
  try {
    return await apiGetFile(`/api/documents/images/${kind}`, "image/png");
  } catch {
    return apiGetFile(`/api/documents/images/${kind}`, "image/jpeg");
  }
}
export function uploadDocumentImage(kind: DocumentImageKind, imageBase64: string): Promise<DocumentSettings> {
  return apiPost<DocumentSettings>(`/api/documents/images/${kind}`, { imageBase64 });
}
export async function removeDocumentImage(kind: DocumentImageKind): Promise<void> {
  await apiDelete(`/api/documents/images/${kind}`);
}
