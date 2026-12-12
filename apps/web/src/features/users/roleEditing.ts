import type { PermissionInfo } from "../../api/roles";

export type Catalogue = ReadonlyMap<string, PermissionInfo>;

/** Seeing pay cuts across pages, so the screen asks it once, apart from the page choices. */
export const PAY_KEY = "workers.pay.view";

/** How much of one page a role has, in the words on screen. */
export type Level = "none" | "view" | "full" | "custom";

/** Ticking a key also ticks everything it cannot work without. */
export function tick(held: ReadonlySet<string>, keys: readonly string[], catalogue: Catalogue): Set<string> {
  const next = new Set(held);
  const waiting = [...keys];
  while (waiting.length) {
    const key = waiting.pop()!;
    if (next.has(key)) continue;
    next.add(key);
    waiting.push(...(catalogue.get(key)?.requires ?? []));
  }
  return next;
}

/** Unticking a key also unticks everything that cannot work without it. */
export function untick(held: ReadonlySet<string>, keys: readonly string[], catalogue: Catalogue): Set<string> {
  const next = new Set(held);
  const waiting = [...keys];
  while (waiting.length) {
    const key = waiting.pop()!;
    if (!next.delete(key)) continue;
    for (const other of next) {
      if (catalogue.get(other)?.requires.includes(key)) waiting.push(other);
    }
  }
  return next;
}

/** A legacy payroll selection must not restore salary access during an unrelated edit. */
export function withoutDeniedSalaryAccess(held: ReadonlySet<string>, catalogue: Catalogue): Set<string> {
  return held.has(PAY_KEY) ? new Set(held)
    : new Set([...held].filter((key) => !tick(new Set(), [key], catalogue).has(PAY_KEY)));
}

/** The menu entry a key belongs to: "finance.pettyCash.manage" is "finance-petty-cash", "staffLeave.view" is "staff-leave". */
export function pageOf(key: string): string {
  const [area, part] = key.split(".");
  const dashed = (word: string) => word.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
  if (area === "finance") return `finance-${dashed(part)}`;
  // Roles are a tab of the User Manager.
  if (area === "roles") return "users";
  if (area === "claims") return "progress-claims";
  return area === "staffAttendance" ? "staff" : dashed(area);
}

/** Each page's keys, by menu entry. The pay key is left out: it has its own switch. */
export function byPage(catalogue: readonly PermissionInfo[]): Map<string, PermissionInfo[]> {
  const pages = new Map<string, PermissionInfo[]>();
  for (const permission of catalogue) {
    if (permission.key === PAY_KEY) continue;
    const page = pageOf(permission.key);
    pages.set(page, [...(pages.get(page) ?? []), permission]);
  }
  return pages;
}

export function levelOf(held: ReadonlySet<string>, page: readonly PermissionInfo[]): Level {
  const mine = page.filter((p) => held.has(p.key));
  if (mine.length === 0) return "none";
  // A page with nothing to change (reports, the dashboard) is only ever viewed.
  if (mine.every((p) => p.onlyReads)) return "view";
  return mine.length === page.length ? "full" : "custom";
}

/** The levels worth offering: Full only where there is something to change, and never to a read-only role. */
export function levelsFor(page: readonly PermissionInfo[], readOnly: boolean): Exclude<Level, "custom">[] {
  const levels: Exclude<Level, "custom">[] = ["none"];
  if (page.some((p) => p.onlyReads)) levels.push("view");
  if (!readOnly && page.some((p) => !p.onlyReads)) levels.push("full");
  return levels;
}

export function setLevel(held: ReadonlySet<string>, page: readonly PermissionInfo[], level: Exclude<Level, "custom">, catalogue: Catalogue): Set<string> {
  const keys = (list: readonly PermissionInfo[]) => list.map((p) => p.key);
  if (level === "none") return untick(held, keys(page), catalogue);
  if (level === "full") return tick(held, keys(page), catalogue);
  // Only the changing keys come off, so pages that depend on seeing this one keep their access.
  return tick(untick(held, keys(page.filter((p) => !p.onlyReads)), catalogue), keys(page.filter((p) => p.onlyReads)), catalogue);
}
