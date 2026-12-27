import { apiGet, apiPost } from "./client";

export interface BackupFile {
  name: string;
  sizeBytes: number;
  modifiedUtc: string;
  /** False while something is still writing the file. */
  ready: boolean;
  sha256: string | null;
}

export interface BackupList {
  folder: string;
  folderExists: boolean;
  files: BackupFile[];
}

export function listBackups(): Promise<BackupList> {
  return apiGet("/api/backups");
}

/** Allows one file to be downloaded by the browser itself for a short while, and says where from. */
export function startBackupDownload(name: string): Promise<{ url: string }> {
  return apiPost(`/api/backups/${encodeURIComponent(name)}/link`, {});
}
