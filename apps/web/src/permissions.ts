import type { CurrentUser } from "./api/auth";
import { PERMISSION_KEYS, type Permission } from "./permissionKeys";
import { permissionsOf } from "./userPermissions";

export type { Permission };

/**
 * Whether the user holds at least one of the keys. The server enforces access independently of this check; it only decides
 * what to show.
 */
export function can(user: CurrentUser | null | undefined, ...anyOf: readonly Permission[]): boolean {
  if (!user) return false;
  const held = permissionsOf(user);
  return anyOf.some((key) => held.includes(key));
}

/** The view key of every finance page. */
export const FINANCE_VIEW_KEYS: readonly Permission[] = PERMISSION_KEYS.filter((key) => key.startsWith("finance.") && key.endsWith(".view"));

/** Any one of these opens Finance setup. */
export const FINANCE_SETUP_KEYS: readonly Permission[] = PERMISSION_KEYS.filter((key) => key.startsWith("finance.setup."));

/** The name people see for a role. The read-only "Viewer" account is called Partner on screen; the stored role is unchanged. */
export function roleLabel(role: string | undefined): string {
  return role === "Viewer" ? "Partner" : (role ?? "");
}
