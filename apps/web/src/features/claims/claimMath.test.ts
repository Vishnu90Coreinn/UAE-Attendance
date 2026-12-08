import { describe, expect, it } from "vitest";
import type { ClaimFigures, StageFigures } from "../../api/progressClaims";
import { claimTone, gridAreas, liveFigures, type Grid } from "./claimMath";

const types = [{ code: "CW01", width: 2400, height: 3300 }, { code: "CW02", width: 2400, height: 3300 }];

function stage(label: string, rate: number, previousQty: number): StageFigures {
  return { label, weight: 0, rate, lpoQty: 5000, lpoAmount: 0, paidAmount: 0, pendingAmount: 0, overallQty: 0, previousQty, currentQty: 0, pendingQty: 0, currentAmount: 0 };
}

const base: ClaimFigures = {
  stage1: stage("Alignment", 18, 0), stage2: stage("Installation", 102, 887.04), totalRate: 120, lpoAmount: 600000,
  paidAmount: 0, pendingAmount: 0, subTotal: 0, vat: 0, total: 0, alignedUnits: 0, installedUnits: 0,
};

describe("claim figures", () => {
  it("prices the marks on screen the way the server does", () => {
    // November: 248 shutters installed, 7.92 m² each.
    const grid: Grid = { "5th Floor": { CW01: { aligned: 0, installed: 200 }, CW02: { aligned: 0, installed: 48 } } };
    expect(gridAreas(grid, types)).toEqual({ aligned: 0, installed: 1964.16, alignedUnits: 0, installedUnits: 248 });
    const f = liveFigures(base, grid, types);
    expect(f.stage2.currentAmount).toBe(200344.32);
    expect(f.stage2.pendingQty).toBe(2148.8);
    expect(f.subTotal).toBe(200344.32);
    expect(f.vat).toBe(10017.22);
    expect(f.total).toBe(210361.54);
  });

  it("works the two stages separately", () => {
    const grid: Grid = { G: { CW01: { aligned: 10, installed: 0 } } };
    const f = liveFigures(base, grid, types);
    expect(f.stage1.currentQty).toBe(79.2);
    expect(f.stage1.currentAmount).toBe(1425.6);
    expect(f.stage2.currentAmount).toBe(0);
  });

  it("colours a claim by its status", () => {
    expect(claimTone("Draft")).toBe("neutral");
    expect(claimTone("Submitted")).toBe("info");
    expect(claimTone("Certified")).toBe("success");
  });
});
