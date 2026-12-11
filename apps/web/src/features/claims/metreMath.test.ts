import { describe, expect, it } from "vitest";
import type { ClaimFigures, StageFigures } from "../../api/progressClaims";
import { liveMetreFigures, metreTotals, stagesOf } from "./metreMath";

function part(label: string, rate: number): StageFigures {
  return { label, weight: 0, rate, lpoQty: 6000, lpoAmount: 6000 * rate, paidAmount: 0, pendingAmount: 0, overallQty: 0, previousQty: 0, currentQty: 0, pendingQty: 6000, currentAmount: 0 };
}

const base: ClaimFigures = {
  stage1: part("Bracket with glass and top rail", 85), stage2: part("F bracket", 15), stage3: part("Gasket and accessories", 10), unit: "LM",
  totalRate: 110, lpoAmount: 660000, paidAmount: 0, pendingAmount: 0, subTotal: 0, vat: 0, total: 0, alignedUnits: 0, installedUnits: 0,
};

describe("running-metre claim figures", () => {
  it("adds the floors up part by part, taking an unfinished or negative box as zero", () => {
    expect(metreTotals({ "1": ["400", "600", ""], "2": ["100.", "100", "50.5"], "3": ["-5", "", ""] })).toEqual([500, 700, 50.5]);
  });

  it("prices the metres on screen the way the server does", () => {
    const f = liveMetreFigures(base, { "1": ["400", "600", ""], "2": ["100", "100", "50.5"] });
    expect(stagesOf(f).map((s) => s.currentAmount)).toEqual([42500, 10500, 505]);
    expect(f.stage3?.pendingQty).toBe(5949.5);
    expect(f.subTotal).toBe(53505);
    expect(f.vat).toBe(2675.25);
    expect(f.total).toBe(56180.25);
  });

  it("works a two-part LPO without a third row", () => {
    const f = liveMetreFigures({ ...base, stage3: null }, { "1": ["10", "10", ""] });
    expect(stagesOf(f)).toHaveLength(2);
    expect(f.subTotal).toBe(1000);
  });
});
