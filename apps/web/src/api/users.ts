import type { Role } from "./auth";
import { apiDelete, apiDeleteJson, apiGet, apiPost, apiPut } from "./client";

export interface ManagedUser {
  id: number;
  username: string;
  /** Signs in like the username does, when set. */
  email?: string | null;
  role: Role;
  isActive: boolean;
  createdUtc: string;
  mustChangePassword?: boolean;
  /** Null until the account first signs in. */
  lastSignInUtc?: string | null;
  /** Set only while wrong passwords have the account locked. */
  lockedUntilUtc?: string | null;
  roleDescription?: string;
}

export interface UserActivity {
  action: string;
  atUtc: string;
  by: string | null;
}

export interface CreateUserInput {
  username: string;
  password: string;
  role: Role;
  email?: string;
}

export interface UpdateUserInput {
  role: Role;
  active: boolean;
  /** Left out, the email stays as it is; blank removes it. */
  email?: string;
}

/** The role names the signed-in user may give an account; the server decides. */
export function listAssignableRoles(): Promise<Role[]> {
  return apiGet<Role[]>("/api/roles/assignable");
}

export function listUsers(): Promise<ManagedUser[]> {
  return apiGet<ManagedUser[]>("/api/users");
}

export function getUserActivity(id: number): Promise<UserActivity[]> {
  return apiGet<UserActivity[]>(`/api/users/${id}/activity`);
}

export function createUser(input: CreateUserInput): Promise<ManagedUser> {
  return apiPost<ManagedUser>("/api/users", input);
}

export function updateUser(id: number, input: UpdateUserInput): Promise<ManagedUser> {
  return apiPut<ManagedUser>(`/api/users/${id}`, input);
}

export function resetUserPassword(id: number, password: string): Promise<void> {
  return apiPost(`/api/users/${id}/reset-password`, { password });
}

/** Asks one account to set a new password before it can do anything else. */
export function requirePasswordChange(id: number): Promise<ManagedUser> {
  return apiPost<ManagedUser>(`/api/users/${id}/require-password-change`, {});
}

export function cancelPasswordChange(id: number): Promise<ManagedUser> {
  return apiDeleteJson<ManagedUser>(`/api/users/${id}/require-password-change`, {});
}

/** Every active account the signed-in user looks after, their own excepted. */
export function requireAllPasswordChanges(): Promise<{ count: number }> {
  return apiPost<{ count: number }>("/api/users/require-password-change", {});
}

export function deleteUser(id: number): Promise<void> {
  return apiDelete(`/api/users/${id}`);
}
