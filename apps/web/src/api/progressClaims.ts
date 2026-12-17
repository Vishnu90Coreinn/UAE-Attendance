import { apiDelete, apiGet, apiGetBlob, apiPost, apiPut } from "./client";
import type { Invoice } from "./invoices";

export type ClaimStatus = "Draft" | "Submitted" | "Certified";

/** SQM: shutters by size in two stages. LM: running metres (balustrade) in two or three priced parts. */
export type ProgressUnit = "SQM" | "LM";

/** A shutter type, its size and how many of it each floor has (usually 1). */
export interface ItemType {
  code: string;
  width: number;
  height: number;
  perFloor: number;
}

/** A floor whose whole alignment or installation was claimed before the app. */
export interface FloorSetup {
  floor: string;
  alignedBefore: boolean;
  installedBefore: boolean;
  /** How many shutters the floor has, when not the LPO's usual floor. */
  shutters?: number;
}

export interface Lpo {
  id: number;
  projectId: number;
  projectName: string;
  clientId: number;
  clientName: string;
  lpoNumber: string;
  lpoDate: string | null;
  sectionTitle: string;
  scope: string;
  lpoQty: number;
  rate: number;
  stage1Label: string;
  stage1Percent: number;
  stage2Label: string;
  rate1: number;
  rate2: number;
  defaultWidth: number;
  defaultHeight: number;
  reviewer: string;
  isActive: boolean;
  itemTypes: ItemType[];
  claimCount: number;
  certifiedQty1: number;
  certifiedQty2: number;
  certifiedAmount: number;
  /** True once a claim is submitted: the rate and stage split can no longer change. */
  hasSubmittedClaims: boolean;
  /** The draft or submitted claim, if there is one. Only one claim is open at a time. */
  openClaimId: number | null;
  /** m² of each stage certified before the app (the paper claims). */
  openingQty1: number;
  openingQty2: number;
  /** The number the first claim here takes. */
  firstNumber: number;
  floors: FloorSetup[];
  unit: ProgressUnit;
  /** The third and fourth parts of a running-metre LPO; empty when it has fewer. */
  stage3Label: string;
  stage4Label: string;
  rate3: number;
  rate4: number;
}

export interface LpoInput {
  projectId: number | null;
  clientId: number | null;
  lpoNumber: string;
  lpoDate: string | null;
  sectionTitle: string;
  scope: string;
  lpoQty: number | null;
  rate: number | null;
  stage1Label: string;
  stage1Percent: number | null;
  stage2Label: string;
  defaultWidth: number | null;
  defaultHeight: number | null;
  reviewer: string;
  isActive: boolean | null;
  itemTypes: ItemType[];
  openingQty1: number | null;
  openingQty2: number | null;
  firstNumber: number | null;
  floors: FloorSetup[];
  unit: ProgressUnit;
  stage3Label: string;
  stage4Label: string;
  /** AED per running metre of each part. */
  partRate1: number | null;
  partRate2: number | null;
  partRate3: number | null;
  partRate4: number | null;
}

/** An apartment of a floor in Site Progress: its glass and the running metres its balustrade is priced on. */
export interface BalustradeApartment {
  apartment: string;
  glassTotal: number;
  glassInstalled: number;
  /** What can be claimed now: the installed share of the apartment, less what earlier claims billed. */
  metres: number;
  /** The apartment's full metres, and how many earlier claims billed. */
  totalMetres?: number;
  claimedMetres?: number;
}

/**
 * A floor with apartments in Site Progress. It need not be complete to be claimed: `metres` is what can be claimed now (the glass
 * installed so far, less what earlier claims billed). `claimed` means nothing is left to bill.
 */
export interface BalustradeFloor {
  floor: string;
  complete: boolean;
  claimed: boolean;
  metres: number;
  apartments: BalustradeApartment[];
  totalMetres?: number;
  claimedMetres?: number;
}

export interface FloorsInfo {
  /** The floors of a running-metre LPO's project that have apartments. */
  balustrade?: BalustradeFloor[] | null;
  /** Date of the Site Progress report the WIR statuses come from; null when the project has none. */
  reportDate: string | null;
  /** WIR-approved floors, with the frames and shutters Site Progress counts on each: the most a claim can align and install. */
  approved: { floor: string; wirStatus: string; frames: number; shutters: number }[];
  notApproved: string[];
}

export interface ClaimLine {
  floor: string;
  itemCode: string;
  alignedQty: number;
  installedQty: number;
  width: number;
  height: number;
  unitArea: number;
  /** Running metres of the apartment (itemCode) on a running-metre claim. */
  metres: number;
}

export interface StageFigures {
  label: string;
  weight: number;
  rate: number;
  lpoQty: number;
  lpoAmount: number;
  paidAmount: number;
  pendingAmount: number;
  overallQty: number;
  previousQty: number;
  currentQty: number;
  pendingQty: number;
  currentAmount: number;
}

/** Shutters of a type on a floor claimed before this claim: earlier claims, or before the app. */
export interface EarlierCount {
  floor: string;
  itemCode: string;
  aligned: number;
  installed: number;
  metres?: number;
}

export interface ClaimFigures {
  stage1: StageFigures;
  stage2: StageFigures;
  totalRate: number;
  lpoAmount: number;
  paidAmount: number;
  pendingAmount: number;
  subTotal: number;
  vat: number;
  total: number;
  alignedUnits: number;
  installedUnits: number;
  stage3?: StageFigures | null;
  stage4?: StageFigures | null;
  unit?: ProgressUnit;
}

export interface ClaimParties {
  companyName: string;
  companyMobile: string;
  companyEmail: string;
  companyAddress: string;
  companyTrn: string;
  signerName: string;
  signerTitle: string;
  reviewer: string;
  clientName: string;
  projectName: string;
  lpoNumber: string;
  sectionTitle: string;
  scope: string;
}

interface ClaimCommon {
  id: number;
  lpoId: number;
  number: string;
  status: ClaimStatus;
  claimDate: string;
  /** yyyy-MM */
  claimMonth: string;
  pcRef: string;
  certifiedQty1: number | null;
  certifiedQty2: number | null;
  certifiedAmount: number | null;
  invoiceId: number | null;
  invoiceNumber: string | null;
  invoiceStatus: string | null;
}

export interface ClaimSummary extends ClaimCommon {
  currentQty1: number;
  currentQty2: number;
  subTotal: number;
  total: number;
}

export interface Claim extends ClaimCommon {
  lines: ClaimLine[];
  figures: ClaimFigures;
  parties: ClaimParties;
  submittedUtc: string | null;
  submittedBy: string | null;
  certifiedDate: string | null;
  createdBy: string;
  updatedUtc: string;
  earlier: EarlierCount[];
}

/** Shutter claims send the item and its counts; running-metre claims send the floor and its metres a part. */
export interface ClaimLineInput {
  floor: string;
  itemCode?: string;
  alignedQty?: number;
  installedQty?: number;
}

export const listLpos = (includeInactive = false) => apiGet<Lpo[]>(`/api/progress-lpos${includeInactive ? "?includeInactive=true" : ""}`);
export const createLpo = (input: LpoInput) => apiPost<Lpo>("/api/progress-lpos", input);
export const updateLpo = (id: number, input: LpoInput) => apiPut<Lpo>(`/api/progress-lpos/${id}`, input);
export const deleteLpo = (id: number) => apiDelete(`/api/progress-lpos/${id}`);
export const getLpoFloors = (id: number) => apiGet<FloorsInfo>(`/api/progress-lpos/${id}/floors`);
export const listClaims = (lpoId: number) => apiGet<ClaimSummary[]>(`/api/progress-lpos/${lpoId}/claims`);

export const getClaim = (id: number) => apiGet<Claim>(`/api/progress-claims/${id}`);
export const createClaim = (lpoId: number) => apiPost<Claim>("/api/progress-claims", { lpoId });
export const updateClaim = (id: number, input: { claimDate: string; claimMonth: string; lines: ClaimLineInput[] }) =>
  apiPut<Claim>(`/api/progress-claims/${id}`, input);
export const deleteClaim = (id: number) => apiDelete(`/api/progress-claims/${id}`);
export const submitClaim = (id: number) => apiPost<Claim>(`/api/progress-claims/${id}/submit`, {});
export const reopenClaim = (id: number) => apiPost<Claim>(`/api/progress-claims/${id}/reopen`, {});
export const certifyClaim = (id: number, input: { pcRef: string; certifiedDate: string; certifiedQty1: number; certifiedQty2?: number }) =>
  apiPost<Claim>(`/api/progress-claims/${id}/certify`, input);
export const createClaimTaxInvoice = (id: number) => apiPost<Invoice>(`/api/progress-claims/${id}/tax-invoice`, {});
export const linkClaimInvoice = (id: number, invoiceId: number) => apiPost<Claim>(`/api/progress-claims/${id}/link-invoice`, { invoiceId });
export const getClaimPdf = (id: number) => apiGetBlob(`/api/progress-claims/${id}/pdf`);

/** Area of one unit in m², as the server works it out (4 decimals). */
export function unitArea(width: number, height: number): number {
  return Math.round((width * height) / 100) / 10000;
}

/** "2026-11" → "November 2026". */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}
