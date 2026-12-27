import { apiGet, apiPost, apiPut } from "./client";

export interface BackupFile {
  name: string;
  sizeBytes: number;
  modifiedUtc: string;
  /** False while something is still writing the file. */
  ready: boolean;
  sha256: string | null;
}

export type BackupContents = "Full" | "Database" | "Files";

export interface BackupSettings {
  /** Null for the default folder. */
  folder: string | null;
  scheduleEnabled: boolean;
  frequency: "Daily" | "Weekly";
  /** For a weekly backup; 0 is Sunday. */
  dayOfWeek: number;
  /** "HH:mm", UAE time. */
  time: string;
  contents: BackupContents;
  /** How many scheduled backups to keep. */
  keep: number;
}

export interface BackupRun {
  running: boolean;
  step: string;
  finishedUtc: string | null;
  fileName: string | null;
  error: string | null;
  warning: string | null;
  scheduled: boolean;
}

export interface BackupList {
  folder: string;
  folderExists: boolean;
  files: BackupFile[];
  defaultFolder: string;
  run: BackupRun | null;
  settings: BackupSettings;
  nextRunUtc: string | null;
  lastScheduled: { atUtc: string; fileName: string | null; error: string | null } | null;
}

export function listBackups(): Promise<BackupList> {
  return apiGet("/api/backups");
}

/** Allows one file to be downloaded by the browser itself for a short while, and says where from. */
export function startBackupDownload(name: string): Promise<{ url: string }> {
  return apiPost(`/api/backups/${encodeURIComponent(name)}/link`, {});
}

export function runBackup(contents: BackupContents): Promise<BackupList> {
  return apiPost("/api/backups/run", { contents });
}

export function saveBackupSettings(settings: BackupSettings): Promise<BackupList> {
  return apiPut("/api/backups/settings", settings);
}
