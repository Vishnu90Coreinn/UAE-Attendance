// The voucher is drawn on a canvas, because the browser shapes Arabic there and the server's PDF library cannot. The same
// drawing is the on-screen preview and the page inside the downloaded PDF, so what is previewed is what is saved.
import { apiGetFile } from "../../api/client";
import { getFinVoucher, type FinVoucher, type FinVoucherCompany, type FinVoucherDocument } from "../../api/finance";
import { saveBlob } from "../payroll/downloadPdf";
import { formatMoney } from "./financeFormat";

/** A5 landscape in PDF points: one voucher to a page, the shape of the paper book. */
const PAGE = { width: 595.28, height: 419.53 };
/** Pixels per point: about 200 dpi, sharp on paper without a heavy file. */
const SCALE = 2.8;

const INK = "#14232b";
const MUTED = "#4d5d66";
const RULE = "#8a979e";
const RED = "#b91c1c";
const FONT = '"Inter Variable", Inter, "Segoe UI", Tahoma, Arial, sans-serif';

const WORDS = {
  Receipt: { en: "RECEIPT VOUCHER", ar: "سند قبض", party: "Received from Mr./M/s.", partyAr: "استلمنا من السيد / السادة" },
  Payment: { en: "PAYMENT VOUCHER", ar: "سند صرف", party: "Paid to Mr./M/s.", partyAr: "ادفعوا الى السيد / السادة" },
} as const;

/** dd/mm/yyyy, as it is written on the paper books. */
export const paperDate = (iso: string) => iso.split("-").reverse().join("/");

interface TextStyle {
  size: number;
  bold?: boolean;
  italic?: boolean;
  color?: string;
  align?: "left" | "center" | "right";
  rtl?: boolean;
}

function font(ctx: CanvasRenderingContext2D, s: TextStyle, size = s.size) {
  ctx.font = `${s.italic ? "italic " : ""}${s.bold ? "700 " : "400 "}${size}px ${FONT}`;
}

/** Draws one line, made smaller when it would not fit `max`. */
function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, s: TextStyle, max = 10_000) {
  let size = s.size;
  font(ctx, s, size);
  while (size > 5 && ctx.measureText(value).width > max) font(ctx, s, (size -= 0.5));
  ctx.fillStyle = s.color ?? INK;
  ctx.textAlign = s.align ?? "left";
  ctx.direction = s.rtl ? "rtl" : "ltr";
  ctx.fillText(value, x, y);
}

function width(ctx: CanvasRenderingContext2D, value: string, s: TextStyle): number {
  font(ctx, s);
  ctx.direction = s.rtl ? "rtl" : "ltr";
  return ctx.measureText(value).width;
}

function line(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, color = INK, weight = 0.8, dash: number[] = []) {
  ctx.beginPath();
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = weight;
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** One bilingual line of the slip: English words, what is written on the dotted line, Arabic words. */
function field(ctx: CanvasRenderingContext2D, en: string, ar: string, value: string, left: number, right: number, y: number) {
  const enStyle: TextStyle = { size: 9, italic: true, color: MUTED };
  const arStyle: TextStyle = { size: 9.5, color: MUTED, align: "right", rtl: true };
  text(ctx, en, left, y, enStyle);
  text(ctx, ar, right, y, arStyle);
  const from = left + width(ctx, en, enStyle) + 6;
  const to = right - width(ctx, ar, arStyle) - 6;
  line(ctx, from, y + 3, to, y + 3, RULE, 0.7, [1, 1.8]);
  text(ctx, value, (from + to) / 2, y, { size: 10.5, bold: true, align: "center" }, to - from - 6);
}

/** The company pictures a voucher prints: the logo in the letterhead and the stamp, as on a tax invoice. */
export interface VoucherPictures {
  logo: ImageBitmap | null;
  stamp: ImageBitmap | null;
}

/** The voucher, 539 x 380 points, with its top-left corner at (x, y). */
function slip(ctx: CanvasRenderingContext2D, v: FinVoucher, c: FinVoucherCompany, { logo, stamp }: VoucherPictures, x: number, y: number) {
  const words = WORDS[v.type];
  const w = 539;
  const left = x + 18;
  const right = x + w - 18;
  const mid = x + w / 2;

  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.8;
  ctx.strokeRect(x, y, w, 380);

  if (logo) {
    const fit = Math.min(72 / logo.width, 56 / logo.height);
    ctx.drawImage(logo, left, y + 14, logo.width * fit, logo.height * fit);
  }
  const headMid = logo ? mid + 34 : mid;
  const headMax = logo ? w - 130 : w - 36;
  let top = y + 24;
  if (c.companyNameAr) {
    text(ctx, c.companyNameAr, headMid, top, { size: 12.5, bold: true, align: "center", rtl: true }, headMax);
    top += 17;
  }
  text(ctx, c.companyName, headMid, top, { size: 12.5, bold: true, align: "center" }, headMax);
  if (c.companySubtitle) text(ctx, c.companySubtitle, headMid, (top += 13), { size: 8.5, bold: true, color: MUTED, align: "center" }, headMax);
  const contact = [c.mobile && `Mob: ${c.mobile}`, c.address1, c.address2, c.email, c.trn && `TRN: ${c.trn}`].filter(Boolean).join("  |  ");
  if (contact) text(ctx, contact, headMid, top + 12, { size: 7.5, color: MUTED, align: "center" }, headMax);
  line(ctx, left, y + 80, right, y + 80, INK, 1.6);

  // Amount box (Dhs. | Fils)
  const [dirhams, fils] = v.amount.toFixed(2).split(".");
  text(ctx, "Amount", left + 54, y + 96, { size: 8, bold: true, color: MUTED, align: "right" });
  text(ctx, "المبلغ", left + 58, y + 96, { size: 8.5, color: MUTED, rtl: true }, 50);
  text(ctx, "Dhs.", left + 44, y + 107, { size: 7.5, color: MUTED, align: "center" });
  text(ctx, "Fils", left + 108, y + 107, { size: 7.5, color: MUTED, align: "center" });
  ctx.lineWidth = 0.8;
  ctx.strokeRect(left, y + 111, 90, 26);
  ctx.strokeRect(left + 90, y + 111, 36, 26);
  text(ctx, Number(dirhams).toLocaleString("en-US"), left + 45, y + 129, { size: 13, bold: true, align: "center" }, 84);
  text(ctx, fils, left + 108, y + 129, { size: 13, bold: true, align: "center" }, 32);

  // Title box
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(mid - 75, y + 92, 150, 45, 7);
  ctx.stroke();
  text(ctx, words.ar, mid, y + 110, { size: 14, bold: true, align: "center", rtl: true });
  line(ctx, mid - 58, y + 116, mid + 58, y + 116);
  text(ctx, words.en, mid, y + 130, { size: 10, bold: true, align: "center" }, 140);

  // Number and date
  text(ctx, "No.", right - 92, y + 110, { size: 9, italic: true, color: MUTED });
  text(ctx, String(v.number).padStart(4, "0"), right, y + 110, { size: 15, bold: true, color: RED, align: "right" });
  text(ctx, "Date", right - 92, y + 130, { size: 9, italic: true, color: MUTED });
  text(ctx, paperDate(v.date), right, y + 130, { size: 10.5, bold: true, align: "right" });

  field(ctx, words.party, words.partyAr, v.party, left, right, y + 165);
  field(ctx, "The Sum of Dhs.", "مبلغ وقدره درهم", `${v.amountInWords} Only`, left, right, y + 189);
  field(ctx, "Being for", "وذلك عن", v.purpose.replace(/\s+/g, " "), left, right, y + 213);
  field(ctx, "On Bank", "مسحوب على البنك", v.bankName ?? "", left, right, y + 237);
  const split = x + w * 0.6;
  field(ctx, "Cash/Cheque No.", "نقداً/شيك رقم", v.method === "Cheque" ? v.chequeNo ?? "" : v.method, left, split - 8, y + 261);
  field(ctx, "Date", "بتاريخ", v.chequeDate ? paperDate(v.chequeDate) : "", split + 8, right, y + 261);

  const sign = (en: string, ar: string, from: number) => {
    line(ctx, from, y + 338, from + 170, y + 338, RULE);
    const style: TextStyle = { size: 9, italic: true, color: MUTED };
    text(ctx, en, from, y + 351, style);
    text(ctx, ar, from + width(ctx, en, style) + 10, y + 351, { size: 9.5, color: MUTED, rtl: true });
  };
  sign("Accountant Sign.", "توقيع المحاسب", left);
  // The company stamp sits over the company's own signature line; the receiver's stays clear for them.
  if (stamp) {
    const fit = Math.min(68 / stamp.width, 68 / stamp.height);
    ctx.drawImage(stamp, left + 85 - (stamp.width * fit) / 2, y + 336 - stamp.height * fit, stamp.width * fit, stamp.height * fit);
  }
  sign("Receiver’s Sign.", "توقيع المستلم", right - 170);
  text(ctx, `${v.code}${v.entryNo ? ` · ${v.entryNo}` : ""}`, right, y + 371, { size: 7.5, color: MUTED, align: "right" });

  if (v.voidKind) {
    ctx.save();
    ctx.translate(mid, y + 200);
    ctx.rotate(-0.2);
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = RED;
    ctx.lineWidth = 4;
    ctx.strokeRect(-110, -36, 220, 72);
    text(ctx, v.voidKind === "Bounced" ? "BOUNCED" : "VOID", 0, 15, { size: 42, bold: true, color: RED, align: "center" }, 200);
    ctx.restore();
  }
}

/** The page: the one voucher, centred. */
export function drawVoucherPage({ voucher, company }: FinVoucherDocument, pictures: VoucherPictures): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(PAGE.width * SCALE);
  canvas.height = Math.round(PAGE.height * SCALE);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot draw the voucher.");
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, PAGE.width, PAGE.height);
  ctx.textBaseline = "alphabetic";
  slip(ctx, voucher, company, pictures, 28, 20);
  return canvas;
}

export interface PdfPage {
  jpeg: Uint8Array;
  pixelWidth: number;
  pixelHeight: number;
}

/** A PDF with one page for each JPEG, in order. */
export function jpegsToPdf(pages: PdfPage[]): Uint8Array {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (body: () => void) => {
    offsets.push(length);
    push(`${offsets.length} 0 obj\n`);
    body();
    push("\nendobj\n");
  };

  const content = `q ${PAGE.width} 0 0 ${PAGE.height} 0 0 cm /Page Do Q`;
  // Objects 1 and 2 are the catalogue and the page list; each page then takes three: the page, its picture, its drawing order.
  const first = (index: number) => 3 + index * 3;
  push("%PDF-1.4\n");
  object(() => push("<< /Type /Catalog /Pages 2 0 R >>"));
  object(() => push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${first(i)} 0 R`).join(" ")}] /Count ${pages.length} >>`));
  pages.forEach(({ jpeg, pixelWidth, pixelHeight }, i) => {
    object(() => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /XObject << /Page ${first(i) + 1} 0 R >> >> /Contents ${first(i) + 2} 0 R >>`));
    object(() => {
      push(`<< /Type /XObject /Subtype /Image /Width ${pixelWidth} /Height ${pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
      push(jpeg);
      push("\nendstream");
    });
    object(() => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
  });

  const xref = length;
  push(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
  push(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** A one-page PDF whose page is the given JPEG. */
export function jpegToPdf(jpeg: Uint8Array, pixelWidth: number, pixelHeight: number): Uint8Array {
  return jpegsToPdf([{ jpeg, pixelWidth, pixelHeight }]);
}

async function loadPicture(kind: "logo" | "seal", present: boolean): Promise<ImageBitmap | null> {
  if (!present) return null;
  for (const type of ["image/png", "image/jpeg"]) {
    try {
      return await createImageBitmap(await apiGetFile(`/api/documents/images/${kind}`, type));
    } catch {
      /* try the other type; a voucher without the picture is still a voucher */
    }
  }
  return null;
}

async function render(doc: FinVoucherDocument): Promise<HTMLCanvasElement> {
  const [logo, stamp] = await Promise.all([loadPicture("logo", doc.company.hasLogo), loadPicture("seal", doc.company.hasSeal), document.fonts?.ready]);
  return drawVoucherPage(doc, { logo, stamp });
}

/** The page as a picture, for the preview. */
export async function voucherImage(doc: FinVoucherDocument): Promise<string> {
  return (await render(doc)).toDataURL("image/png");
}

async function pdfPage(doc: FinVoucherDocument): Promise<PdfPage> {
  const canvas = await render(doc);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The PDF could not be made."))), "image/jpeg", 0.92));
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), pixelWidth: canvas.width, pixelHeight: canvas.height };
}

function savePdf(pages: PdfPage[], name: string) {
  saveBlob(new Blob([jpegsToPdf(pages) as BlobPart], { type: "application/pdf" }), name);
}

/** Saves the voucher as a PDF file named after its number. */
export async function downloadVoucher(id: number): Promise<void> {
  const doc = await getFinVoucher(id);
  savePdf([await pdfPage(doc)], `${doc.voucher.code}.pdf`);
}

/** Saves several vouchers as one PDF, a page each, to print and hand round for signatures. */
export async function downloadVouchers(ids: number[], name: string): Promise<void> {
  const pages: PdfPage[] = [];
  for (const id of ids) pages.push(await pdfPage(await getFinVoucher(id)));   // one at a time: each page is a large canvas
  savePdf(pages, name);
}

/** What the picture says, for a screen reader. */
export function voucherSummary(v: FinVoucher): string {
  const way = v.method === "Cheque" && v.chequeNo ? `cheque ${v.chequeNo}` : v.method.toLowerCase();
  return `${v.type} voucher ${v.code}, ${paperDate(v.date)}: AED ${formatMoney(v.amount)} ${v.type === "Receipt" ? "received from" : "paid to"} ${v.party}, ${way}, being for ${v.purpose}${v.voidKind ? `. ${v.voidKind}` : ""}`;
}
