import { expect, it } from "vitest";
import type { FinVatRow } from "../../api/finance";
import { vatBoxes } from "./vatBoxes";

const row = (treatment: FinVatRow["treatment"], net: number, vat: number, recoverableVat?: number): FinVatRow =>
  ({ taxTypeId: 1, taxType: treatment, treatment, rate: 5, count: 1, net, vat, recoverableVat });

it("puts each treatment in its VAT 201 box and keeps blocked VAT apart from the recoverable part", () => {
  const { sales, purchases } = vatBoxes({
    sales: [row("Standard", 1000, 50), row("ZeroRated", 300, 0), row("Exempt", 200, 0)],
    purchases: [row("Standard", 400, 20, 17.5), row("ReverseCharge", 100, 5, 5)],
  });

  expect(sales.find((b) => b.box === "1")).toMatchObject({ net: 1000, vat: 50 });
  expect(sales.find((b) => b.box === "3")).toMatchObject({ net: 100, vat: 5 });
  expect(sales.find((b) => b.box === "4")?.net).toBe(300);
  expect(sales.find((b) => b.box === "5")?.net).toBe(200);
  expect(purchases.find((b) => b.box === "9")).toMatchObject({ net: 400, vat: 20, recoverable: 17.5 });
  expect(purchases.find((b) => b.box === "10")).toMatchObject({ net: 100, vat: 5, recoverable: 5 });
});

it("gives zero for a box with nothing in it", () => {
  const { sales } = vatBoxes({ sales: [], purchases: [] });
  expect(sales.every((b) => b.net === 0 && b.vat === 0)).toBe(true);
});
