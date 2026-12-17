import { describe, expect, it } from "vitest";
import type { BalustradeFloor, ClaimFigures, StageFigures } from "../../api/progressClaims";
import { liveBalustradeFigures, metresText, selectedMetres, stagesOf } from "./metreMath";

function part(label: string, rate: number): StageFigures {
  return { label, weight: 0, rate, lpoQty: 6000, lpoAmount: 6000 * rate, paidAmount: 0, pendingAmount: 0, overallQty: 0, previousQty: 0, currentQty: 0, pendingQty: 6000, currentAmount: 0 };
}

const base: ClaimFigures = {
  stage1: part("F Brackets", 15), stage2: part("Gasket", 10), stage3: part("Glass", 75), stage4: part("Top Rail", 10), unit: "LM",
  totalRate: 110, lpoAmount: 660000, paidAmount: 0, pendingAmount: 0, subTotal: 0, vat: 0, total: 0, alignedUnits: 0, installedUnits: 0,
};

const floor = (name: string, metres: number): BalustradeFloor => ({ floor: name, complete: true, claimed: false, metres, apartments: [] });

describe("balustrade claim figures", () => {
  it("adds up the metres of the floors chosen, to the millimetre", () => {
    const floors = [floor("25", 153.048), floor("26", 100.1), floor("27", 50)];
    expect(selectedMetres(["25", "26"], floors)).toBe(253.148);
    expect(selectedMetres(["25"], floors)).toBe(153.048);
    expect(selectedMetres([], floors)).toBe(0);
  });

  it("prices every part on the same metres, as the client's sheet does for floor 25", () => {
    const f = liveBalustradeFigures(base, 153.048);
    expect(stagesOf(f).map((s) => s.currentAmount)).toEqual([2295.72, 1530.48, 11478.6, 1530.48]);
    expect(stagesOf(f).map((s) => s.pendingQty)).toEqual([5846.952, 5846.952, 5846.952, 5846.952].map((n) => Math.round(n * 100) / 100));
    expect(f.subTotal).toBe(16835.28);
    expect(f.vat).toBe(841.76);
    expect(f.total).toBe(17677.04);
  });

  it("works a two-part LPO without the extra rows", () => {
    const f = liveBalustradeFigures({ ...base, stage3: null, stage4: null }, 10);
    expect(stagesOf(f)).toHaveLength(2);
    expect(f.subTotal).toBe(250);
  });

  it("shows metres the way the sheet does", () => {
    expect(metresText(9.52)).toBe("9.52");
    expect(metresText(23.882)).toBe("23.882");
    expect(metresText(9)).toBe("9");
  });
});
