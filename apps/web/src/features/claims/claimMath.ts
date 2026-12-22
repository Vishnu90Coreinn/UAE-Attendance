import type { ClaimFigures, EarlierCount, ItemType, Lpo, StageFigures } from "../../api/progressClaims";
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

/** A stage row with this much claimed now. */
export function stageNow(s: StageFigures, currentQty: number): StageFigures {
  const currentAmount = round2(currentQty * s.rate);
  return { ...s, currentQty, currentAmount, overallQty: round2(s.previousQty + currentQty), pendingQty: round2(s.lpoQty - s.previousQty - currentQty) };
}

/** The progress invoice figures for the marks on screen, from the server's previous and paid figures. */
export function liveFigures(base: ClaimFigures, grid: Grid, types: readonly ItemType[]): ClaimFigures {
  const areas = gridAreas(grid, types);
  const stage1 = stageNow(base.stage1, areas.aligned);
  const stage2 = stageNow(base.stage2, areas.installed);
  const subTotal = round2(stage1.currentAmount + stage2.currentAmount);
  const vat = round2(subTotal * VAT);
  return { ...base, stage1, stage2, subTotal, vat, total: round2(subTotal + vat), alignedUnits: areas.alignedUnits, installedUnits: areas.installedUnits };
}

export function claimTone(status: string): "neutral" | "info" | "success" {
  return status === "Certified" ? "success" : status === "Submitted" ? "info" : "neutral";
}

export type Stage = "aligned" | "installed";

/** "Floor P1" and "P1" are one floor: a floor claimed under one spelling must not look unclaimed under the other. */
const floorKey = (floor: string) => floor.trim().replace(/^floor\s+/i, "").toLowerCase();
const key = (floor: string, code: string) => `${floorKey(floor)}|${code.toUpperCase()}`;

/** Shutters claimed before this claim, by floor and type. */
export function earlierMap(earlier: readonly EarlierCount[]): Map<string, Cell> {
  return new Map(earlier.map((e) => [key(e.floor, e.itemCode), { aligned: e.aligned, installed: e.installed }]));
}

export function earlierOf(map: Map<string, Cell>, floor: string, code: string): Cell {
  return map.get(key(floor, code)) ?? { aligned: 0, installed: 0 };
}

/** The shutter types on every floor, in the LPO's order. */
export function floorCodes(lpo: Lpo): string[] {
  return lpo.itemTypes.map((t) => t.code);
}

/** How many of a type each floor has; 1 unless the LPO says otherwise. */
export function perFloorOf(lpo: Lpo, code: string): number {
  return lpo.itemTypes.find((t) => t.code.toUpperCase() === code.toUpperCase())?.perFloor ?? 1;
}

/** Shutters of a type on a floor not yet claimed for a stage. */
export function leftOf(lpo: Lpo, map: Map<string, Cell>, floor: string, code: string, stage: Stage): number {
  return Math.max(0, perFloorOf(lpo, code) - earlierOf(map, floor, code)[stage]);
}

/** What Site Progress counts on a floor: its frames bound what can be aligned, its shutters what can be installed. */
export interface SiteCount {
  frames: number;
  shutters: number;
}

/** The site count that bounds a stage; no limit when the floor has none. */
export function siteCap(site: SiteCount | undefined, stage: Stage): number {
  return site ? (stage === "aligned" ? site.frames : site.shutters) : Infinity;
}

/** Shutters claimed on a floor before this claim, for a stage, all types together. */
export function claimedBefore(lpo: Lpo, map: Map<string, Cell>, floor: string, stage: Stage): number {
  return floorCodes(lpo).reduce((sum, code) => sum + earlierOf(map, floor, code)[stage], 0);
}

/**
 * How many more shutters a floor can be claimed for. Floors differ, so with a Site Progress count the floor's own total is the
 * only limit and any type can use it; without one, the LPO's usual floor (each type as many times as it says) is the limit.
 */
export function floorLeft(lpo: Lpo, map: Map<string, Cell>, floor: string, stage: Stage, site?: SiteCount): number {
  if (site) return Math.max(0, siteCap(site, stage) - claimedBefore(lpo, map, floor, stage));
  return floorCodes(lpo).reduce((sum, code) => sum + leftOf(lpo, map, floor, code, stage), 0);
}

/**
 * Marks for the rest of a floor's stage: what is marked stays, then each type is filled to its usual count in the LPO's order,
 * and any room the floor has beyond that (a floor with 26 where the LPO's usual floor has 18) goes one by one across the
 * types, until the floor reaches what Site Progress counts on it.
 */
export function restOfFloor(lpo: Lpo, map: Map<string, Cell>, floor: string, marks: Record<string, Cell> | undefined, stage: Stage, site?: SiteCount): Record<string, Cell> {
  const codes = floorCodes(lpo);
  const count = new Map(codes.map((code) => [code, marks?.[code]?.[stage] ?? 0]));
  let room = floorLeft(lpo, map, floor, stage, site) - [...count.values()].reduce((a, b) => a + b, 0);
  for (const code of codes) {
    const add = Math.max(0, Math.min(leftOf(lpo, map, floor, code, stage) - count.get(code)!, room));
    count.set(code, count.get(code)! + add);
    room -= add;
  }
  while (site && room > 0 && codes.length > 0) {
    for (const code of codes) {
      if (room <= 0) break;
      count.set(code, count.get(code)! + 1);
      room--;
    }
  }
  const next: Record<string, Cell> = { ...marks };
  for (const code of codes) next[code] = { ...(marks?.[code] ?? { aligned: 0, installed: 0 }), [stage]: count.get(code)! };
  return next;
}

/**
 * A shutter is claimed whole, never aligned and installed apart: each type's installed count stands and its aligned count
 * follows it. Shutters already claimed as aligned only in earlier claims are counted once for the whole floor (any type can
 * be installed, so the match is not made type by type), so alignment is not billed twice.
 */
export function claimWhole(map: Map<string, Cell>, floor: string, marks: Record<string, Cell> | undefined): Record<string, Cell> {
  const entries = Object.entries(marks ?? {});
  let carried = 0;
  for (const code of floorCodesOf(map, floor)) {
    const before = earlierOf(map, floor, code);
    carried += before.aligned - before.installed;
  }
  let toAlign = Math.max(0, entries.reduce((sum, [, cell]) => sum + cell.installed, 0) - Math.max(0, carried));
  return Object.fromEntries(entries.map(([code, cell]) => {
    const aligned = Math.min(cell.installed, toAlign);
    toAlign -= aligned;
    return [code, { aligned, installed: cell.installed }];
  }));
}

/** The types with something claimed before on a floor. */
function floorCodesOf(map: Map<string, Cell>, floor: string): string[] {
  const prefix = `${floorKey(floor)}|`;
  return [...map.keys()].filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length));
}

/**
 * True when a floor still has shutters to claim, within what Site Progress counts on it. A shutter is claimed whole (aligned and
 * installed together), so only installed shutters count: frames aligned on a floor with no shutter fitted yet are not claimable.
 */
export function hasWorkLeft(lpo: Lpo, map: Map<string, Cell>, floor: string, site?: SiteCount): boolean {
  return floorLeft(lpo, map, floor, "installed", site) > 0;
}
