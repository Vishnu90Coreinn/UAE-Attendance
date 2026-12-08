import type { ClaimFigures, EarlierCount, ItemType, Layout, Lpo, StageFigures } from "../../api/progressClaims";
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

export type Stage = "aligned" | "installed";

const key = (floor: string, code: string) => `${floor.toLowerCase()}|${code.toUpperCase()}`;

/** A floor's layout: the one set for it on the LPO, else the first. Null when the LPO has no layouts. */
export function layoutOf(lpo: Lpo, floor: string): Layout | null {
  if (lpo.layouts.length === 0) return null;
  const setup = lpo.floors.find((f) => f.floor.toLowerCase() === floor.toLowerCase());
  return (setup?.layout ? lpo.layouts.find((l) => l.name.toLowerCase() === setup.layout.toLowerCase()) : undefined) ?? lpo.layouts[0];
}

/** Shutters claimed before this claim, by floor and type. */
export function earlierMap(earlier: readonly EarlierCount[]): Map<string, Cell> {
  return new Map(earlier.map((e) => [key(e.floor, e.itemCode), { aligned: e.aligned, installed: e.installed }]));
}

export function earlierOf(map: Map<string, Cell>, floor: string, code: string): Cell {
  return map.get(key(floor, code)) ?? { aligned: 0, installed: 0 };
}

/** The types shown for a floor: its layout's, plus any already marked; every type when there is no layout. */
export function floorCodes(lpo: Lpo, floor: string, marks: Record<string, Cell> | undefined): string[] {
  const layout = layoutOf(lpo, floor);
  if (!layout) return lpo.itemTypes.map((t) => t.code);
  return lpo.itemTypes
    .filter((t) => (layout.counts[t.code] ?? 0) > 0 || (marks?.[t.code]?.aligned ?? 0) > 0 || (marks?.[t.code]?.installed ?? 0) > 0)
    .map((t) => t.code);
}

/** Shutters of a type on a floor not yet claimed for a stage; null when the floor has no layout to count against. */
export function leftOf(lpo: Lpo, map: Map<string, Cell>, floor: string, code: string, stage: Stage): number | null {
  const layout = layoutOf(lpo, floor);
  if (!layout) return null;
  return Math.max(0, (layout.counts[code] ?? 0) - earlierOf(map, floor, code)[stage]);
}

/** Marks for the rest of a floor's stage: every shutter of its layout not claimed before. */
export function restOfFloor(lpo: Lpo, map: Map<string, Cell>, floor: string, marks: Record<string, Cell> | undefined, stage: Stage): Record<string, Cell> {
  const next: Record<string, Cell> = { ...marks };
  for (const code of floorCodes(lpo, floor, marks)) {
    const left = leftOf(lpo, map, floor, code, stage);
    if (left == null) continue;
    next[code] = { ...(marks?.[code] ?? { aligned: 0, installed: 0 }), [stage]: left };
  }
  return next;
}

/** Installs what is aligned: everything aligned on the floor, before or now, that is not installed yet. */
export function installAligned(lpo: Lpo, map: Map<string, Cell>, floor: string, marks: Record<string, Cell> | undefined): Record<string, Cell> {
  const next: Record<string, Cell> = { ...marks };
  for (const code of floorCodes(lpo, floor, marks)) {
    const before = earlierOf(map, floor, code);
    const cell = marks?.[code] ?? { aligned: 0, installed: 0 };
    next[code] = { ...cell, installed: Math.max(cell.installed, before.aligned + cell.aligned - before.installed) };
  }
  return next;
}

/** True when a floor still has shutters to claim in either stage (always, without a layout). */
export function hasWorkLeft(lpo: Lpo, map: Map<string, Cell>, floor: string): boolean {
  const layout = layoutOf(lpo, floor);
  if (!layout) return true;
  return Object.keys(layout.counts).some((code) => (leftOf(lpo, map, floor, code, "aligned") ?? 0) > 0 || (leftOf(lpo, map, floor, code, "installed") ?? 0) > 0);
}
