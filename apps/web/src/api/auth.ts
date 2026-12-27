import { apiGet, apiPost, renewingToken } from "./client";

export type BuiltInRole = "Administrator" | "Manager" | "Supervisor" | "HR" | "Viewer" | "Employee";
/** A role's name: one of the built-in six, or one an Administrator made. */
export type Role = BuiltInRole | (string & {});

export interface CurrentUser {
  id: number;
  username: string;
  role: Role;
  /** The office employee record linked to this login; decides whether My Attendance and My Leave show. */
  employeeId?: number | null;
  /** Office staff a Manager has allowed to submit expenses for approval; decides whether My Expenses shows. */
  canSubmitExpenses?: boolean;
  /** The permission keys of the user's role, as the server holds them. Read them with `can()` from `permissions.ts`. */
  permissions?: string[];
  /** Menu entries the user's role leaves out on a phone-sized screen. */
  hiddenOnPhone?: string[];
  /** An Administrator or Manager has asked for a new password; the app shows nothing else until it is set. */
  mustChangePassword?: boolean;
}

export interface LoginResponse {
  token: string;
  expiresUtc: string;
  user: CurrentUser;
  /** Something the person should read after signing in. */
  notice?: string | null;
}

/** A 401 here means wrong credentials, not an expired session, so it must not sign anyone out. */
export function login(username: string, password: string): Promise<LoginResponse> {
  return apiPost<LoginResponse>("/api/auth/login", { username, password }, undefined, {
    skipUnauthorizedHandler: true,
  });
}

export function getMe(signal?: AbortSignal): Promise<CurrentUser> {
  return apiGet<CurrentUser>("/api/auth/me", signal);
}

/** Changing the password signs out everywhere else; this device carries on with the new token the server sends back. */
export function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  return renewingToken(() => apiPost<LoginResponse>("/api/auth/change-password", { currentPassword, newPassword }));
}
