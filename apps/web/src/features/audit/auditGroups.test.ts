import { describe, expect, it } from "vitest";
import type { AuditRow } from "../../api/audit";
import { device, groupAudit, isGroup } from "./auditGroups";

let id = 0;
const row = (over: Partial<AuditRow>): AuditRow => ({
  source: "Event", id: ++id, timestampUtc: "2026-12-02T12:57:00Z", user: "admin", ipAddress: "10.0.0.4", correlationId: null,
  action: "LoginFailed", entityType: "User", entityId: "1", detailsJson: '{"Reason":"WrongPassword"}', ...over,
});

describe("grouping the audit log", () => {
  it("collapses repeated failed sign-ins and the lock, but not the sign-in before them", () => {
    const items = groupAudit([row({ action: "LoginSucceeded", detailsJson: null }), row({ action: "AccountLocked", detailsJson: null }), row({}), row({}), row({})]);
    expect(items).toHaveLength(2);
    expect(isGroup(items[1]) && items[1].title).toBe("3 failed sign-ins for admin, account locked");
  });

  it("shows one request as one entry with its record changes", () => {
    const [entry, ...rest] = groupAudit([
      row({ source: "Change", action: "Changed", entityType: "Worker", correlationId: "a", detailsJson: '{"subject":{"FullName":"Ali"},"changes":{"HourlyRate":{"old":1,"new":2}}}' }),
      row({ action: "WorkerUpdated", entityType: "Worker", correlationId: "a", detailsJson: null }),
    ]);
    expect(rest).toHaveLength(0);
    expect(!isGroup(entry) && [entry.title, entry.subject, entry.fieldCount, entry.badge]).toEqual(["Worker updated", "Ali", 1, "Changed"]);
  });

  it("collapses a burst of system work", () => {
    const system = (n: number) => row({ source: "Change", user: "system", action: "Added", entityType: "LedgerAccount", entityId: String(n), detailsJson: null });
    const items = groupAudit([system(1), system(2), system(3)]);
    expect(items).toHaveLength(1);
    expect(isGroup(items[0]) && items[0].title).toBe("3 automatic system changes");
  });

  it("names the browser and system", () => {
    expect(device("Mozilla/5.0 (Windows NT 10.0) AppleWebKit Chrome/131 Safari/537")).toBe("Chrome on Windows");
    expect(device(null)).toBe("");
  });
});

describe("bulk operations", () => {
  const voucher = (n: number, correlationId: string | null) => row({
    action: "FinVoucherIssued", entityType: "FinVoucher", entityId: String(n), correlationId, detailsJson: `{"number":"PV-${String(n).padStart(4, "0")}"}`,
  });

  it("groups the same action done in the same moment and names the range", () => {
    const [group, ...rest] = groupAudit([voucher(8, null), voucher(7, null), voucher(6, null)]);
    expect(rest).toHaveLength(0);
    expect(isGroup(group) && [group.title, group.note]).toEqual(["Voucher issued × 3", "PV-0006 to PV-0008"]);
  });

  it("counts them when one request did them all", () => {
    const [entry] = groupAudit([voucher(7, "b"), voucher(6, "b")]);
    expect(!isGroup(entry) && [entry.title, entry.subject, entry.reference]).toEqual(["Voucher issued × 2", "PV-0006 to PV-0007", "Voucher"]);
  });
});
