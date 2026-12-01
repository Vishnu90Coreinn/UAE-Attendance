import { apiDelete, apiGet, apiPost, apiPut } from "./client";

export interface RoleDetail {
  id: number;
  name: string;
  description: string;
  /** Keeps its name and cannot be deleted. */
  isBuiltIn: boolean;
  /** Cannot be changed at all. */
  isLocked: boolean;
  /** Can look and download, and never save anything. */
  isReadOnly: boolean;
  assignableByUserManagers: boolean;
  userCount: number;
  permissions: string[];
  /** Menu entries a phone leaves out for this role. */
  hiddenOnPhone: string[];
  /** Whether the signed-in user may change this role. */
  canEdit: boolean;
}

export interface PermissionInfo {
  key: string;
  module: string;
  label: string;
  sensitive: boolean;
  onlyReads: boolean;
  requires: string[];
}

export interface SaveRoleInput {
  name: string;
  description: string;
  isReadOnly: boolean;
  assignableByUserManagers: boolean;
  permissions: string[];
  hiddenOnPhone: string[];
}

export const listRoles = () => apiGet<RoleDetail[]>("/api/roles");
export const getPermissionCatalogue = () => apiGet<PermissionInfo[]>("/api/roles/catalogue");
export const createRole = (input: SaveRoleInput) => apiPost<RoleDetail>("/api/roles", input);
export const updateRole = (id: number, input: SaveRoleInput) => apiPut<RoleDetail>(`/api/roles/${id}`, input);
export const deleteRole = (id: number) => apiDelete(`/api/roles/${id}`);
