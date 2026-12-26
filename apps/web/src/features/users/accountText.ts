import type { ManagedUser, UserActivity } from "../../api/users";
import type { StatusTone } from "../../ui";

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" });
const CLOCK = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", hour: "2-digit", minute: "2-digit", hour12: false });
const DATE = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", day: "numeric", month: "short", year: "numeric" });

const DAY_MS = 86_400_000;
/** How long without a sign-in before an active account is worth a second look. */
export const QUIET_DAYS = 30;

export const clock = (iso: string) => CLOCK.format(new Date(iso));
export const date = (iso: string) => DATE.format(new Date(iso));

/** "today, 07:12", "yesterday, 16:40" or the date, by the UAE calendar. */
export function when(iso: string, now = new Date()): string {
  const day = DAY.format(new Date(iso));
  if (day === DAY.format(now)) return `today, ${clock(iso)}`;
  if (day === DAY.format(new Date(now.getTime() - DAY_MS))) return `yesterday, ${clock(iso)}`;
  return date(iso);
}

export const lastSignInText = (user: ManagedUser) => user.lastSignInUtc ? when(user.lastSignInUtc).replace(/^./, (c) => c.toUpperCase()) : "Never";

export const signInText = (user: ManagedUser) => user.lastSignInUtc ? `Signed in ${when(user.lastSignInUtc)}` : "Never signed in";

/** Active, and neither signed in nor newly created within the last month. */
export function isQuiet(user: ManagedUser, now = Date.now()): boolean {
  return user.isActive && now - Date.parse(user.lastSignInUtc ?? user.createdUtc) > QUIET_DAYS * DAY_MS;
}

/** The one thing about an account that matters most. */
export function statusOf(user: ManagedUser): { tone: StatusTone; label: string } {
  if (user.lockedUntilUtc) return { tone: "danger", label: "Locked" };
  if (!user.isActive) return { tone: "neutral", label: "Inactive" };
  if (user.mustChangePassword) return { tone: "warning", label: "Password change due" };
  return { tone: "success", label: "Active" };
}

const ACTIVITY: Record<string, string> = {
  LoginSucceeded: "Signed in",
  AccountLocked: "Locked after wrong passwords",
  PasswordChanged: "Changed their password",
  PasswordReset: "Password reset",
  PasswordChangeRequired: "Asked to change password",
  PasswordChangeRequestCancelled: "Password request cancelled",
  UserCreated: "Account created",
  UserRoleChanged: "Role changed",
  UserEmailChanged: "Email changed",
  UserActivated: "Activated",
  UserDeactivated: "Deactivated",
};

/** What happened, and who did it when that was someone else. */
export function activityText(entry: UserActivity, username: string): string {
  const what = ACTIVITY[entry.action] ?? entry.action;
  return entry.by && entry.by.toLowerCase() !== username.toLowerCase() ? `${what} by ${entry.by}` : what;
}
