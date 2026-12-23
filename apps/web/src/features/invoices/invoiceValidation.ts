/** The server's limits (InvoiceService), checked here so a mistake is caught before saving. */
export const MAX_LINES = 100;
const MAX_AMOUNT = 999_999_999.99;
const MAX_TOTAL = 9_999_999_999.99;

/** A typed number: "1,250.50" is 1250.5. NaN when it is not a plain number of 0 or more with at most that many decimals. */
export function parseNumber(text: string, decimals: number): number {
  let value = text.trim();
  if (/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(value)) value = value.replace(/,/g, "");
  return new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`).test(value) ? Number(value) : Number.NaN;
}

export interface InvoiceCheck {
  /** "" when a saved client has to be chosen, "manual" when the name is typed. */
  clientChoice: string;
  clientName: string;
  invoiceDate: string;
  dueDate: string;
  lines: readonly { description: string; quantity: string; rate: string }[];
  /** The total as previewed. */
  total: number;
}

function numberError(text: string, decimals: number, empty: string): string | null {
  if (!text.trim()) return empty;
  const value = parseNumber(text, decimals);
  if (Number.isNaN(value)) return `Enter a number of 0 or more, up to ${decimals} decimals.`;
  return value > MAX_AMOUNT ? "Must be 999,999,999.99 or less." : null;
}

/** What is wrong with the form, by the field names the server uses, in the order the fields appear. */
export function validateInvoice(form: InvoiceCheck): Record<string, string> {
  const found: Record<string, string> = {};
  if (form.clientChoice === "") found.clientId = "Choose or enter the client.";
  else if (form.clientChoice === "manual" && !form.clientName.trim()) found.clientName = "Choose or enter the client.";
  if (!form.invoiceDate) found.invoiceDate = "Enter the invoice date as day/month/year.";
  // With no invoice date there is nothing to work a due date from; one message is enough.
  if (!form.dueDate) {
    if (form.invoiceDate) found.dueDate = "Enter the due date as day/month/year.";
  } else if (form.invoiceDate && form.dueDate < form.invoiceDate) found.dueDate = "The due date cannot be before the invoice date.";
  form.lines.forEach((line, i) => {
    if (!line.description.trim()) found[`lines[${i}].description`] = "Enter a description.";
    const quantity = numberError(line.quantity, 3, "Enter the area.");
    if (quantity) found[`lines[${i}].quantity`] = quantity;
    const rate = numberError(line.rate, 2, "Enter the rate.");
    if (rate) found[`lines[${i}].rate`] = rate;
  });
  if (form.lines.length === 0) found.lines = "Add at least one line.";
  else if (form.lines.length > MAX_LINES) found.lines = `An invoice can have at most ${MAX_LINES} lines.`;
  else if (form.total > MAX_TOTAL) found.lines = "The invoice total is too large.";
  return found;
}

/** The short line in the "still needed" list for one problem. */
export function todoText(field: string, message: string): string {
  const line = /^lines\[(\d+)\]\.(\w+)$/.exec(field);
  if (line) {
    const n = Number(line[1]) + 1;
    if (line[2] === "description") return `Describe line ${n}`;
    const name = line[2] === "rate" ? "rate" : "area";
    return message.startsWith("Enter the") ? `Enter ${name === "area" ? "an area" : "a rate"} on line ${n}` : `Check the ${name} on line ${n}`;
  }
  const texts: Record<string, string> = {
    clientId: "Choose the client",
    clientName: "Enter the client name",
    invoiceDate: "Enter the invoice date",
    dueDate: "Check the due date",
  };
  return texts[field] ?? message;
}
