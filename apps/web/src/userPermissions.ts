import type { CurrentUser } from "./api/auth";

/** The keys the server sent for this user. In its own module so that tests can give a bare test user its role's keys. */
export function permissionsOf(user: CurrentUser): readonly string[] {
  return user.permissions ?? [];
}
