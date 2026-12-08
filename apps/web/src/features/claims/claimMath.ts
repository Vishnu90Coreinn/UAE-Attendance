import type { ClaimFigures, ItemType, StageFigures } from "../../api/progressClaims";
import { round2 } from "../invoices/invoiceMath";

/** Counts marked for one shutter type on one floor. */
export interface Cell {
  aligned: number;
  installed: number;
}

export type Grid = Record<string, Record<string, Cell>>;

export const VAT = 0.05;

export function areaOf(width: number, height: number): number {
  return Math.round((width * height) / 100) / 10000;
}

/** m² of each stage marked in the grid, using each type's size. */
export function gridAreas(grid: Grid, types: readonly ItemType[]): { aligned: number; installed: number; alignedUnits: number; installedUnits: number } {
  const size = new Map(types.map((t) => [t.code, areaOf(t.width, t.height)]));
  let aligned = 0, installed = 0, alignedUnits = 0, installedUnits = 0;
  for (const row of Object.values(grid)) {
    for (const [code, cell] of Object.entries(row)) {
      const a = size.get(code) ?? 0;
      aligned += cell.aligned * a;
      installed += cell.installed * a;
      alignedUnits += cell.aligned;
      installedUnits += cell.installed;
    }
  }
  return { aligned: round2(aligned), installed: round2(installed), alignedUnits, installedUnits };
}

function stage(s: StageFigures, currentQty: number): StageFigures {
  const currentAmount = round2(currentQty * s.rate);
  return { ...s, currentQty, currentAmount, overallQty: round2(s.previousQty + currentQty), pendingQty: round2(s.lpoQty - s.previousQty - currentQty) };
}

/** The progress invoice figures for the marks on screen, from the server's previous and paid figures. */
export function liveFigures(base: ClaimFigures, grid: Grid, types: readonly ItemType[]): ClaimFigures {
  const areas = gridAreas(grid, types);
  const stage1 = stage(base.stage1, areas.aligned);
  const stage2 = stage(base.stage2, areas.installed);
  const subTotal = round2(stage1.currentAmount + stage2.currentAmount);
  const vat = round2(subTotal * VAT);
  return { ...base, stage1, stage2, subTotal, vat, total: round2(subTotal + vat), alignedUnits: areas.alignedUnits, installedUnits: areas.installedUnits };
}

export function claimTone(status: string): "neutral" | "info" | "success" {
  return status === "Certified" ? "success" : status === "Submitted" ? "info" : "neutral";
}
