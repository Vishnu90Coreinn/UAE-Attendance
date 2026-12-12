import { expect, it } from "vitest";
import { jpegToPdf, jpegsToPdf } from "./voucherPdf";

it("wraps the picture in a one-page A5 landscape PDF whose index points at its objects", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
  const pdf = jpegToPdf(jpeg, 1667, 1175);
  const text = Array.from(pdf, (b) => String.fromCharCode(b)).join("");

  expect(text.startsWith("%PDF-1.4")).toBe(true);
  expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
  expect(text).toContain("/MediaBox [0 0 595.28 419.53]");
  expect(text).toContain(`/Filter /DCTDecode /Length ${jpeg.length}`);
  const xref = Number(/startxref\n(\d+)/.exec(text)![1]);
  expect(text.slice(xref, xref + 4)).toBe("xref");
  const offsets = [...text.matchAll(/^(\d{10}) 00000 n /gm)].map((m) => Number(m[1]));
  expect(offsets).toHaveLength(5);
  offsets.forEach((at, i) => expect(text.slice(at, at + 7)).toBe(`${i + 1} 0 obj`));
});

it("puts each voucher on its own page of one PDF, with a correct index", () => {
  const page = (byte: number) => ({ jpeg: new Uint8Array([byte, byte]), pixelWidth: 10, pixelHeight: 7 });
  const text = new TextDecoder("latin1").decode(jpegsToPdf([page(65), page(66), page(67)]));

  expect(text).toContain("/Kids [3 0 R 6 0 R 9 0 R] /Count 3");
  const offsets = [...text.matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
  expect(offsets).toHaveLength(11);
  offsets.forEach((offset, i) => expect(text.slice(offset, offset + 8)).toMatch(new RegExp(`^${i + 1} 0 obj`)));
});
