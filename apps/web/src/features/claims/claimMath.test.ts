import { describe, expect, it } from "vitest";
import type { ClaimFigures, Lpo, StageFigures } from "../../api/progressClaims";
import { claimTone, claimWhole, earlierMap, floorCodes, floorLeft, gridAreas, hasWorkLeft, leftOf, liveFigures, restOfFloor, type Grid } from "./claimMath";

const types = [{ code: "CW01", width: 2400, height: 3300, perFloor: 1 }, { code: "CW02", width: 2400, height: 3300, perFloor: 1 }];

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

describe("shutters per floor", () => {
  // Each floor has 2 CW01 and 3 CW02, and one CW50.
  const lpo = {
    itemTypes: [{ code: "CW01", width: 2400, height: 3300, perFloor: 2 }, { code: "CW02", width: 2400, height: 3300, perFloor: 3 }, { code: "CW50", width: 2400, height: 3300, perFloor: 1 }],
    floors: [],
  } as unknown as Lpo;
  // Floor 14 had 1 CW01 and 3 CW02 aligned, and 1 CW02 installed, on earlier claims.
  const earlier = earlierMap([{ floor: "14", itemCode: "CW01", aligned: 1, installed: 0 }, { floor: "14", itemCode: "CW02", aligned: 3, installed: 1 }]);

  it("shows every shutter type on every floor", () => {
    expect(floorCodes(lpo)).toEqual(["CW01", "CW02", "CW50"]);
  });

  it("counts what is left after the earlier claims", () => {
    expect(leftOf(lpo, earlier, "14", "CW01", "aligned")).toBe(1);
    expect(leftOf(lpo, earlier, "14", "CW02", "aligned")).toBe(0);
    expect(leftOf(lpo, earlier, "14", "CW02", "installed")).toBe(2);
    expect(leftOf(lpo, earlier, "15", "CW50", "aligned")).toBe(1);
    expect(restOfFloor(lpo, earlier, "14", undefined, "aligned")).toEqual({
      CW01: { aligned: 1, installed: 0 }, CW02: { aligned: 0, installed: 0 }, CW50: { aligned: 1, installed: 0 },
    });
  });

  it("knows when a floor is all claimed", () => {
    const done = earlierMap([
      { floor: "P1", itemCode: "CW01", aligned: 2, installed: 2 }, { floor: "P1", itemCode: "CW02", aligned: 3, installed: 3 },
      { floor: "P1", itemCode: "CW50", aligned: 1, installed: 1 },
    ]);
    expect(hasWorkLeft(lpo, done, "P1")).toBe(false);
    expect(hasWorkLeft(lpo, done, "14")).toBe(true);
  });

  it("does not offer a floor with frames aligned but no shutters fitted yet", () => {
    expect(hasWorkLeft(lpo, earlierMap([]), "2", { frames: 5, shutters: 0 })).toBe(false);
    expect(hasWorkLeft(lpo, earlierMap([]), "2", { frames: 5, shutters: 3 })).toBe(true);
  });
});

describe("site progress counts", () => {
  // 26 shutter types, one of each per floor; Site Progress counts 25 frames and 25 shutters on floor 14.
  const codes = Array.from({ length: 26 }, (_, i) => `CW${String(i + 1).padStart(2, "0")}`);
  const lpo = { itemTypes: codes.map((code) => ({ code, width: 2400, height: 3300, perFloor: 1 })), floors: [] } as unknown as Lpo;
  const site = { frames: 25, shutters: 25 };
  const none = earlierMap([]);
  const total = (marks: Record<string, { aligned: number; installed: number }>, stage: "aligned" | "installed") =>
    Object.values(marks).reduce((sum, c) => sum + c[stage], 0);

  it("fills a floor only up to the frames on site, not every type the LPO has", () => {
    const marks = restOfFloor(lpo, none, "14", undefined, "aligned", site);
    expect(total(marks, "aligned")).toBe(25);
    expect(marks.CW26.aligned).toBe(0);
    expect(floorLeft(lpo, none, "14", "aligned", site)).toBe(25);
    // Without a site count the whole floor is filled, as before.
    expect(total(restOfFloor(lpo, none, "14", undefined, "aligned"), "aligned")).toBe(26);
  });

  it("keeps a type marked by hand and fills the others around it", () => {
    const marks = restOfFloor(lpo, none, "14", { CW26: { aligned: 1, installed: 0 } }, "aligned", site);
    expect(marks.CW26.aligned).toBe(1);
    expect(marks.CW25.aligned).toBe(0);
    expect(total(marks, "aligned")).toBe(25);
  });

  it("claims the one the site adds later on the next claim", () => {
    // The first invoice took CW01–CW25; now the site counts 26.
    const first = earlierMap(codes.slice(0, 25).map((code) => ({ floor: "14", itemCode: code, aligned: 1, installed: 1 })));
    const later = { frames: 26, shutters: 26 };
    expect(hasWorkLeft(lpo, first, "14", site)).toBe(false);
    expect(hasWorkLeft(lpo, first, "14", later)).toBe(true);
    const marks = restOfFloor(lpo, first, "14", undefined, "aligned", later);
    expect(total(marks, "aligned")).toBe(1);
    expect(marks.CW26.aligned).toBe(1);
  });


  it("lets floors differ: each floor's own total is the limit, and any type can use it", () => {
    const small = { frames: 18, shutters: 18 };
    const big = { frames: 30, shutters: 30 };
    expect(floorLeft(lpo, none, "5", "installed", small)).toBe(18);
    expect(floorLeft(lpo, none, "6", "installed", big)).toBe(30);
    expect(total(restOfFloor(lpo, none, "5", undefined, "installed", small), "installed")).toBe(18);
    // More than the LPO's usual 26: the extra goes one by one across the types.
    const filled = restOfFloor(lpo, none, "6", undefined, "installed", big);
    expect(total(filled, "installed")).toBe(30);
    expect(filled.CW01.installed).toBe(2);
    expect(filled.CW04.installed).toBe(2);
    expect(filled.CW05.installed).toBe(1);
  });
});

describe("claiming a shutter whole", () => {
  it("counts a shutter once, aligned and installed together", () => {
    const none = earlierMap([]);
    expect(claimWhole(none, "14", { CW01: { aligned: 0, installed: 3 } })).toEqual({ CW01: { aligned: 3, installed: 3 } });
  });

  it("does not bill alignment again for shutters aligned in an earlier claim", () => {
    // 2 of CW01 were aligned before and 1 of those installed: 1 is already billed as aligned only.
    const before = earlierMap([{ floor: "14", itemCode: "CW01", aligned: 2, installed: 1 }]);
    expect(claimWhole(before, "14", { CW01: { aligned: 0, installed: 1 } })).toEqual({ CW01: { aligned: 0, installed: 1 } });
  });

  it("matches earlier aligned-only shutters across the floor, whichever type is installed now", () => {
    // 8 aligned and 4 installed earlier on floor 14: 4 are aligned only. Installing 14 now aligns just 10 more.
    const before = earlierMap([{ floor: "14", itemCode: "CW01", aligned: 4, installed: 4 }, { floor: "14", itemCode: "CW02", aligned: 4, installed: 0 }]);
    const marked = claimWhole(before, "14", { CW05: { aligned: 0, installed: 8 }, CW06: { aligned: 0, installed: 6 } });
    expect(marked.CW05.aligned + marked.CW06.aligned).toBe(10);
    expect(marked.CW05.installed + marked.CW06.installed).toBe(14);
  });
});
