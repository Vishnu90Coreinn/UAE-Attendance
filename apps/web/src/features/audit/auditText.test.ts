import { describe, expect, it } from "vitest";
import type { AuditRow } from "../../api/audit";
import { parseDetails, show, shown, subjectOf, words } from "./auditText";

const row = (source: AuditRow["source"], details: unknown): AuditRow => ({
  source, id: 1, timestampUtc: "2026-12-02T10:00:00Z", user: "admin", ipAddress: null, correlationId: null,
  action: "Changed", entityType: "Worker", entityId: "1", detailsJson: JSON.stringify(details),
});

describe("audit text", () => {
  it("reads names as words", () => {
    expect(words("FinExpenseVoided")).toBe("Expense voided");
    expect(words("HourlyRate")).toBe("Hourly rate");
    expect(words("workerId")).toBe("Worker ID");
  });

  it("separates old and new values from the record's subject", () => {
    const changed = row("Change", { subject: { FullName: "Ali" }, changes: { HourlyRate: { old: 10, new: 12 } } });
    expect(parseDetails(changed)).toEqual({ changes: [{ field: "HourlyRate", old: 10, new: 12 }], facts: [{ field: "FullName", value: "Ali" }] });
    expect(subjectOf(changed)).toBe("Ali");
  });

  it("puts names beside ids and names a record by its person", () => {
    const changed = { ...row("Change", { subject: { WorkerId: 3, Month: 12 }, changes: { Amount: { old: 1, new: 2 } } }), names: { WorkerId: { "3": "Ali (W-003)" } } };
    expect(shown(changed, "WorkerId", 3)).toBe("Ali (W-003) #3");
    expect(shown(changed, "Amount", 2)).toBe("2");
    expect(subjectOf(changed)).toBe("Ali (W-003)");
  });

  it("shows an event's plain details and its old and new pairs", () => {
    expect(parseDetails(row("Event", { name: "VAT", from: null, rate: { old: 1, new: 2 } })).changes).toHaveLength(1);
    expect(show(null)).toBe("—");
    expect(show([1, 2])).toBe("1, 2");
    expect(show("2026-12-02T12:33:18.4386855")).toBe("02 Dec 2026, 16:33:18");
    expect(show("2026-12-02")).toBe("2026-12-02");
    expect(words("DecidedUtc")).toBe("Decided");
    expect(show({ amount: 5 })).toBe("Amount: 5");
  });
});
