import { describe, expect, it } from "vitest";
import type { PermissionInfo } from "../../api/roles";
import { NAV_GROUPS } from "../../components/navIcons";
import { PERMISSION_KEYS } from "../../permissionKeys";
import { byPage, levelOf, levelsFor, pageOf, setLevel, tick, untick, withoutDeniedSalaryAccess, type Catalogue } from "./roleEditing";

const info = (key: string, ...requires: string[]): PermissionInfo =>
  ({ key, module: "M", label: key, sensitive: false, onlyReads: key.endsWith(".view") || key.endsWith(".export"), requires });
const all = [
  info("workers.view"), info("workers.pay.view", "workers.view"), info("leave.view", "workers.view"),
  info("leave.approve", "leave.view"), info("leave.export", "leave.view"),
];
const catalogue: Catalogue = new Map(all.map((p) => [p.key, p]));
const leave = byPage(all).get("leave")!;

describe("role editing", () => {
  it("ticks what a key needs, all the way down", () => {
    expect([...tick(new Set(), ["leave.approve"], catalogue)].sort()).toEqual(["leave.approve", "leave.view", "workers.view"]);
  });

  it("unticks what depended on a key, and leaves what it needed", () => {
    const held = new Set(["leave.approve", "leave.view", "workers.view"]);
    expect([...untick(held, ["leave.view"], catalogue)]).toEqual(["workers.view"]);
    expect([...untick(held, ["workers.view"], catalogue)]).toEqual([]);
  });

  it("turns a page's choice into its keys and back", () => {
    const view = setLevel(new Set(), leave, "view", catalogue);
    expect([...view].sort()).toEqual(["leave.export", "leave.view", "workers.view"]);
    expect(levelOf(view, leave)).toBe("view");

    const full = setLevel(view, leave, "full", catalogue);
    expect(levelOf(full, leave)).toBe("full");
    expect(levelOf(new Set([...view, "leave.approve"].filter((k) => k !== "leave.export")), leave)).toBe("custom");
    expect(levelOf(setLevel(full, leave, "none", catalogue), leave)).toBe("none");
    // Seeing pay is asked apart from the pages.
    expect(byPage(all).get("workers")!.map((p) => p.key)).toEqual(["workers.view"]);
  });

  it("offers Full only where something can change", () => {
    expect(levelsFor(leave, false)).toEqual(["none", "view", "full"]);
    expect(levelsFor(leave, true)).toEqual(["none", "view"]);
    expect(levelsFor([info("finance.vat.view"), info("finance.vat.export")], false)).toEqual(["none", "view"]);
  });

  it("puts every key on a page the sidebar knows", () => {
    const menu = new Set(NAV_GROUPS.flatMap((group) => group.keys));
    expect(PERMISSION_KEYS.filter((key) => !menu.has(pageOf(key)))).toEqual([]);
  });
});

it("removes denied salary dependencies even when intermediate payroll keys are missing", () => {
  const entries=[info("workers.pay.view"),info("payroll.view","workers.pay.view"),info("payroll.export","payroll.view")];
  const legacyCatalogue:Catalogue=new Map(entries.map(p=>[p.key,p]));
  expect([...withoutDeniedSalaryAccess(new Set(["payroll.export"]),legacyCatalogue)]).toEqual([]);
});