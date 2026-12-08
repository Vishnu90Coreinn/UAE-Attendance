import { describe, expect, it } from "vitest";
import type { ClaimFigures, Lpo, StageFigures } from "../../api/progressClaims";
import { claimTone, earlierMap, floorCodes, gridAreas, hasWorkLeft, installAligned, layoutOf, leftOf, liveFigures, restOfFloor, type Grid } from "./claimMath";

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

describe("floor layouts", () => {
  const lpo = {
    itemTypes: [{ code: "CW01", width: 2400, height: 3300 }, { code: "CW02", width: 2400, height: 3300 }, { code: "CW50", width: 2400, height: 3300 }],
    layouts: [{ name: "Typical", counts: { CW01: 2, CW02: 3 } }, { name: "Podium", counts: { CW50: 18 } }],
    floors: [{ floor: "P1", layout: "Podium", alignedBefore: false, installedBefore: false }],
  } as unknown as Lpo;
  // Floor 14 had 1 CW01 and 3 CW02 aligned, and 1 CW02 installed, on earlier claims.
  const earlier = earlierMap([{ floor: "14", itemCode: "CW01", aligned: 1, installed: 0 }, { floor: "14", itemCode: "CW02", aligned: 3, installed: 1 }]);

  it("gives a floor its own layout, or the first one", () => {
    expect(layoutOf(lpo, "p1")?.name).toBe("Podium");
    expect(layoutOf(lpo, "14")?.name).toBe("Typical");
    expect(floorCodes(lpo, "14", undefined)).toEqual(["CW01", "CW02"]);
    expect(floorCodes(lpo, "P1", undefined)).toEqual(["CW50"]);
    expect(floorCodes({ ...lpo, layouts: [] }, "14", undefined)).toEqual(["CW01", "CW02", "CW50"]);
  });

  it("counts what is left after the earlier claims", () => {
    expect(leftOf(lpo, earlier, "14", "CW01", "aligned")).toBe(1);
    expect(leftOf(lpo, earlier, "14", "CW02", "aligned")).toBe(0);
    expect(leftOf(lpo, earlier, "14", "CW02", "installed")).toBe(2);
    expect(restOfFloor(lpo, earlier, "14", undefined, "aligned")).toEqual({ CW01: { aligned: 1, installed: 0 }, CW02: { aligned: 0, installed: 0 } });
    expect(restOfFloor(lpo, earlier, "P1", undefined, "installed")).toEqual({ CW50: { aligned: 0, installed: 18 } });
  });

  it("installs everything aligned, before or now, that is not installed yet", () => {
    const marks = { CW01: { aligned: 1, installed: 0 } };
    expect(installAligned(lpo, earlier, "14", marks)).toEqual({ CW01: { aligned: 1, installed: 2 }, CW02: { aligned: 0, installed: 2 } });
  });

  it("knows when a floor is all claimed", () => {
    const done = earlierMap([{ floor: "P1", itemCode: "CW50", aligned: 18, installed: 18 }]);
    expect(hasWorkLeft(lpo, done, "P1")).toBe(false);
    expect(hasWorkLeft(lpo, done, "14")).toBe(true);
  });
});
