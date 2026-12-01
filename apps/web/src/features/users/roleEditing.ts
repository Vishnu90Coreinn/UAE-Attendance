import type { PermissionInfo } from "../../api/roles";

export type Catalogue = ReadonlyMap<string, PermissionInfo>;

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
