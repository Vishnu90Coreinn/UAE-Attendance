import type { FinVatReport, FinVatRow } from "../../api/finance";

/** One line of the FTA VAT 201 return: the figures to copy into that box. */
export interface VatBox {
  box: string;
  label: string;
  /** Amount excluding VAT. */
  net: number;
  vat: number;
  /** Purchases only: the VAT that can be reclaimed (the rest is blocked). */
  recoverable?: number;
}

const sum = (rows: FinVatRow[], pick: (r: FinVatRow) => number) => rows.reduce((t, r) => t + pick(r), 0);
const round = (n: number) => Math.round(n * 100) / 100;

/**
 * The report's figures grouped the way the VAT 201 return asks for them. The books do not record the emirate of a sale,
 * so box 1 is one line for all standard-rated sales; split it by emirate when entering the return.
 */
export function vatBoxes(report: Pick<FinVatReport, "sales" | "purchases">): { sales: VatBox[]; purchases: VatBox[] } {
  const sold = (t: string) => report.sales.filter((r) => r.treatment === t);
  const bought = (t: string) => report.purchases.filter((r) => r.treatment === t);
  const line = (box: string, label: string, rows: FinVatRow[], purchase = false): VatBox => ({
    box, label, net: round(sum(rows, (r) => r.net)), vat: round(sum(rows, (r) => r.vat)),
    ...(purchase ? { recoverable: round(sum(rows, (r) => r.recoverableVat ?? r.vat)) } : {}),
  });
  const reverse = bought("ReverseCharge");
  return {
    sales: [
      line("1", "Standard-rated supplies", sold("Standard")),
      line("3", "Supplies subject to reverse charge (VAT you account for on purchases)", reverse),
      line("4", "Zero-rated supplies", sold("ZeroRated")),
      line("5", "Exempt supplies", sold("Exempt")),
    ],
    purchases: [
      line("9", "Standard-rated expenses", bought("Standard"), true),
      line("10", "Reverse-charge expenses", reverse, true),
    ],
  };
}
