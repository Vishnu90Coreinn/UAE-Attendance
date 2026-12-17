import type { BalustradeFloor, ClaimFigures, Lpo, ProgressUnit, StageFigures } from "../../api/progressClaims";
import { round2 } from "../invoices/invoiceMath";
import { VAT, stageNow } from "./claimMath";

export const isMetres = (lpo: { unit?: ProgressUnit }) => lpo.unit === "LM";

export const unitLabel = (unit?: ProgressUnit) => (unit === "LM" ? "LM" : "m²");

/** Running metres as the client's sheet prints them: up to three decimals (9.52, 23.882). */
export const metresText = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 3 });

/** The stage or part rows of a claim: two for shutters, up to four for balustrade. */
export function stagesOf(f: ClaimFigures): StageFigures[] {
  return [f.stage1, f.stage2, f.stage3, f.stage4].filter((s): s is StageFigures => !!s);
}

/** The parts a running-metre LPO is priced in. Every part is claimed and certified together, so they share one certified quantity. */
export function lpoParts(lpo: Lpo): { label: string; rate: number; certified: number }[] {
  const parts = [
    { label: lpo.stage1Label, rate: lpo.rate1 },
    { label: lpo.stage2Label, rate: lpo.rate2 },
  ];
  if (lpo.stage3Label) parts.push({ label: lpo.stage3Label, rate: lpo.rate3 });
  if (lpo.stage4Label) parts.push({ label: lpo.stage4Label, rate: lpo.rate4 });
  return parts.map((p) => ({ ...p, certified: lpo.certifiedQty1 }));
}

/** Metres of the chosen floors, from the apartments Site Progress lists. */
export function selectedMetres(chosen: readonly string[], floors: readonly BalustradeFloor[]): number {
  const wanted = new Set(chosen.map((f) => f.toLowerCase()));
  return round2Metres(floors.filter((f) => wanted.has(f.floor.toLowerCase())).reduce((sum, f) => sum + f.metres, 0));
}

const round2Metres = (n: number) => Math.round(n * 1000) / 1000;

/** The progress invoice figures for the floors chosen: every part is claimed on the same metres. */
export function liveBalustradeFigures(base: ClaimFigures, metres: number): ClaimFigures {
  const [stage1, stage2, stage3, stage4] = stagesOf(base).map((s) => stageNow(s, metres));
  const subTotal = round2(stage1.currentAmount + stage2.currentAmount + (stage3?.currentAmount ?? 0) + (stage4?.currentAmount ?? 0));
  const vat = round2(subTotal * VAT);
  return { ...base, stage1, stage2, stage3, stage4, subTotal, vat, total: round2(subTotal + vat) };
}
