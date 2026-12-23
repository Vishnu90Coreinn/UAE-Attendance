import { describe, expect, it } from "vitest";
import { parseNumber, todoText, validateInvoice, type InvoiceCheck } from "./invoiceValidation";

const good: InvoiceCheck = { clientChoice: "manual", clientName: "Acme", invoiceDate: "2026-03-01", dueDate: "2026-03-31", lines: [{ description: "Glass", quantity: "2.125", rate: "1,250.50" }], total: 100 };
const line = (over: object) => ({ ...good, lines: [{ ...good.lines[0], ...over }] });

describe("parseNumber", () => {
  it.each([["1,250.50", 1250.5], ["0", 0], [" 12.5 ", 12.5]])("reads %s", (text, value) => expect(parseNumber(text, 2)).toBe(value));
  it.each(["", "-1", "abc", "1e9", "1,25", "12.345", "."])("refuses %s", (text) => expect(parseNumber(text, 2)).toBeNaN());
});

describe("validateInvoice", () => {
  it("passes a good invoice, including a zero rate and a due date on the invoice date", () => {
    expect(validateInvoice(good)).toEqual({});
    expect(validateInvoice({ ...line({ rate: "0" }), dueDate: good.invoiceDate })).toEqual({});
  });

  it.each([
    ["no client chosen", { ...good, clientChoice: "" }, "clientId"],
    ["a blank client name", { ...good, clientName: "  " }, "clientName"],
    ["no invoice date", { ...good, invoiceDate: "" }, "invoiceDate"],
    ["a due date before the invoice date", { ...good, dueDate: "2026-02-28" }, "dueDate"],
    ["a blank description", line({ description: "   " }), "lines[0].description"],
    ["an empty area", line({ quantity: "" }), "lines[0].quantity"],
    ["four decimals of area", line({ quantity: "1.2345" }), "lines[0].quantity"],
    ["a negative rate", line({ rate: "-5" }), "lines[0].rate"],
    ["a rate over the limit", line({ rate: "1000000000" }), "lines[0].rate"],
    ["a total over the limit", { ...good, total: 10_000_000_000 }, "lines"],
    ["more than 100 lines", { ...good, lines: Array(101).fill(good.lines[0]) }, "lines"],
  ])("catches %s", (_, form, field) => expect(Object.keys(validateInvoice(form))).toEqual([field]));

  it("words the to-do list by what is wrong", () => {
    expect(todoText("lines[1].rate", "Enter the rate.")).toBe("Enter a rate on line 2");
    expect(todoText("lines[0].quantity", "Enter a number of 0 or more, up to 3 decimals.")).toBe("Check the area on line 1");
  });
});
