import { describe, expect, it } from "vitest";
import rolePermissions from "../../../docs/role-permissions.json";
import { can } from "./permissions";
import { PERMISSION_KEYS } from "./permissionKeys";

describe("permissions", () => {
  it("lists the same keys as the server", () => {
    expect([...PERMISSION_KEYS].sort()).toEqual([...rolePermissions.Administrator].sort());
  });

  it("follows the keys the server sent, not the role's name", () => {
    const user = { id: 1, username: "u", role: "Supervisor" as const, permissions: ["invoices.view"] };
    expect(can(user, "invoices.view")).toBe(true);
    expect(can(user, "attendance.view")).toBe(false);
    expect(can(user, "attendance.view", "invoices.view")).toBe(true);
    expect(can(null, "invoices.view")).toBe(false);
  });
});
