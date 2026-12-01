import { describe, expect, it } from "vitest";
import type { PermissionInfo } from "../../api/roles";
import { tick, untick, type Catalogue } from "./roleEditing";

const info = (key: string, ...requires: string[]): [string, PermissionInfo] =>
  [key, { key, module: "M", label: key, sensitive: false, onlyReads: false, requires }];
const catalogue: Catalogue = new Map([info("workers.view"), info("leave.view", "workers.view"), info("leave.approve", "leave.view")]);

describe("role editing", () => {
  it("ticks what a key needs, all the way down", () => {
    expect([...tick(new Set(), ["leave.approve"], catalogue)].sort()).toEqual(["leave.approve", "leave.view", "workers.view"]);
  });

  it("unticks what depended on a key, and leaves what it needed", () => {
    const all = new Set(["leave.approve", "leave.view", "workers.view"]);
    expect([...untick(all, ["leave.view"], catalogue)]).toEqual(["workers.view"]);
    expect([...untick(all, ["workers.view"], catalogue)]).toEqual([]);
  });
});
