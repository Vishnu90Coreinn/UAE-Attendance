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

/** How many more shutters a floor can be claimed for in a stage: what its types have left, up to the site count. */
export function floorLeft(lpo: Lpo, map: Map<string, Cell>, floor: string, stage: Stage, site?: SiteCount): number {
  const left = floorCodes(lpo).reduce((sum, code) => sum + leftOf(lpo, map, floor, code, stage), 0);
  return Math.max(0, Math.min(left, siteCap(site, stage) - claimedBefore(lpo, map, floor, stage)));
}

/**
 * Marks for the rest of a floor's stage: what is marked stays, then the open types are filled in the LPO's order until the
 * floor reaches what Site Progress counts on it, so a floor with 25 frames on site is never claimed for 26.
 */
export function restOfFloor(lpo: Lpo, map: Map<string, Cell>, floor: string, marks: Record<string, Cell> | undefined, stage: Stage, site?: SiteCount): Record<string, Cell> {
  const codes = floorCodes(lpo);
  const kept = new Map(codes.map((code) => [code, Math.min(marks?.[code]?.[stage] ?? 0, leftOf(lpo, map, floor, code, stage))]));
  let room = siteCap(site, stage) - claimedBefore(lpo, map, floor, stage) - [...kept.values()].reduce((a, b) => a + b, 0);
  const next: Record<string, Cell> = { ...marks };
  for (const code of codes) {
    const add = Math.max(0, Math.min(leftOf(lpo, map, floor, code, stage) - kept.get(code)!, room));
    room -= add;
    next[code] = { ...(marks?.[code] ?? { aligned: 0, installed: 0 }), [stage]: kept.get(code)! + add };
  }
  return next;
}

/** Installs what is aligned: everything aligned on the floor, before or now, that is not installed yet, up to the shutters on site. */
export function installAligned(lpo: Lpo, map: Map<string, Cell>, floor: string, marks: Record<string, Cell> | undefined, site?: SiteCount): Record<string, Cell> {
  const codes = floorCodes(lpo);
  let room = siteCap(site, "installed") - claimedBefore(lpo, map, floor, "installed") - codes.reduce((sum, code) => sum + (marks?.[code]?.installed ?? 0), 0);
  const next: Record<string, Cell> = { ...marks };
  for (const code of codes) {
    const before = earlierOf(map, floor, code);
    const cell = marks?.[code] ?? { aligned: 0, installed: 0 };
    const add = Math.max(0, Math.min(before.aligned + cell.aligned - before.installed - cell.installed, room));
    room -= add;
    next[code] = { ...cell, installed: cell.installed + add };
  }
  return next;
}

/**
 * A shutter is claimed whole, never aligned and installed apart: each type's installed count stands and its aligned count
 * follows it, less the shutters already claimed as aligned in an earlier claim, so those are not billed for alignment twice.
 */
export function claimWhole(map: Map<string, Cell>, floor: string, marks: Record<string, Cell> | undefined): Record<string, Cell> {
  return Object.fromEntries(Object.entries(marks ?? {}).map(([code, cell]) => {
    const before = earlierOf(map, floor, code);
    const carried = Math.max(0, before.aligned - before.installed);
    return [code, { aligned: Math.max(0, cell.installed - carried), installed: cell.installed }];
  }));
}

/** True when a floor still has shutters to claim in either stage, within what Site Progress counts on it. */
export function hasWorkLeft(lpo: Lpo, map: Map<string, Cell>, floor: string, site?: SiteCount): boolean {
  return floorLeft(lpo, map, floor, "aligned", site) > 0 || floorLeft(lpo, map, floor, "installed", site) > 0;
}
