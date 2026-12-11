import type { ClaimFigures, ClaimLine, Lpo, ProgressUnit, StageFigures } from "../../api/progressClaims";
import { round2 } from "../invoices/invoiceMath";
import { VAT, stageNow } from "./claimMath";

/** The metres typed on screen: for each floor, one box a part, kept as typed so "12." can still become "12.5". */
export type MetreGrid = Record<string, string[]>;

export const isMetres = (lpo: { unit?: ProgressUnit }) => lpo.unit === "LM";

export const unitLabel = (unit?: ProgressUnit) => (unit === "LM" ? "LM" : "m²");

/** The stage or part rows of a claim: two, or three. */
export function stagesOf(f: ClaimFigures): StageFigures[] {
  return f.stage3 ? [f.stage1, f.stage2, f.stage3] : [f.stage1, f.stage2];
}

/** The parts a running-metre LPO is priced in, with how many metres of each the client has certified. */
export function lpoParts(lpo: Lpo): { label: string; rate: number; certified: number }[] {
  const parts = [
    { label: lpo.stage1Label, rate: lpo.rate1, certified: lpo.certifiedQty1 },
    { label: lpo.stage2Label, rate: lpo.rate2, certified: lpo.certifiedQty2 },
  ];
  if (lpo.stage3Label) parts.push({ label: lpo.stage3Label, rate: lpo.rate3, certified: lpo.certifiedQty3 });
  return parts;
}

export const metresOf = (text: string | undefined) => Math.max(0, round2(Number(text) || 0));

export function toMetreGrid(lines: readonly ClaimLine[]): MetreGrid {
  const text = (m: number) => (m > 0 ? String(m) : "");
  return Object.fromEntries(lines.map((l) => [l.floor, [text(l.metres1), text(l.metres2), text(l.metres3)]]));
}

/** Metres of each part across every floor on screen. */
export function metreTotals(grid: MetreGrid): number[] {
  return [0, 1, 2].map((i) => round2(Object.values(grid).reduce((sum, row) => sum + metresOf(row[i]), 0)));
}

/** The progress invoice figures for the metres on screen, from the server's previous and paid figures. */
export function liveMetreFigures(base: ClaimFigures, grid: MetreGrid): ClaimFigures {
  const totals = metreTotals(grid);
  const [stage1, stage2, stage3] = stagesOf(base).map((s, i) => stageNow(s, totals[i]));
  const subTotal = round2(stage1.currentAmount + stage2.currentAmount + (stage3?.currentAmount ?? 0));
  const vat = round2(subTotal * VAT);
  return { ...base, stage1, stage2, stage3, subTotal, vat, total: round2(subTotal + vat) };
}
