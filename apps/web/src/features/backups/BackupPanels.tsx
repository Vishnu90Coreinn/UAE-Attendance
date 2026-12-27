import { useState, type FormEvent } from "react";
import { DatabaseBackup, Loader2, Save } from "lucide-react";
import { ApiError } from "../../api/client";
import { saveBackupSettings, type BackupContents, type BackupList, type BackupSettings } from "../../api/backups";
import { TextField } from "../../components/TextField";
import { Button, Card, CardHeader, Select, notify } from "../../ui";

export const WHEN = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

const CONTENTS: readonly (readonly [BackupContents, string])[] = [
  ["Full", "Database and files"],
  ["Database", "Database only"],
  ["Files", "Files only (receipts and documents)"],
];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function ContentsSelect({ label, value, onChange }: { label: string; value: BackupContents; onChange: (v: BackupContents) => void }) {
  return (
    <Select label={label} value={value} onChange={(e) => onChange(e.target.value as BackupContents)}>
      {CONTENTS.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </Select>
  );
}

/** Make a backup now, and see how the one under way (or the last one asked for) is going. */
export function BackUpNow({ list, onStart }: { list: BackupList; onStart: (contents: BackupContents) => void }) {
  const [contents, setContents] = useState<BackupContents>("Full");
  const run = list.run;
  return (
    <Card>
      <CardHeader title="Back up now" description="Makes one zip file, which appears in the list below." />
      <div className="flex flex-wrap items-end gap-3 px-5 py-4">
        <div className="w-full sm:w-80"><ContentsSelect label="What to back up" value={contents} onChange={setContents} /></div>
        <Button icon={run?.running ? Loader2 : DatabaseBackup} disabled={!!run?.running} onClick={() => onStart(contents)}>
          {run?.running ? "Backing up…" : "Back up now"}
        </Button>
      </div>
      {run && (
        <div role="status" className="border-t border-line px-5 py-3 text-sm">
          {run.running ? <p className="text-ink-700">{run.step}…{run.scheduled ? " (scheduled backup)" : ""}</p>
            : run.error ? <p className="text-danger">The backup failed: {run.error}</p>
            : <p className="text-green-800">Finished: <span className="break-all font-medium">{run.fileName}</span></p>}
          {run.warning && <p className="mt-1 text-amber-900">{run.warning}</p>}
        </div>
      )}
    </Card>
  );
}

/** The automatic backup and the folder all backups go to. */
export function ScheduleCard({ list, onSaved }: { list: BackupList; onSaved: (list: BackupList) => void }) {
  const [form, setForm] = useState<BackupSettings>(list.settings);
  const [keep, setKeep] = useState(String(list.settings.keep));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const set = <K extends keyof BackupSettings>(key: K, value: BackupSettings[K]) => setForm((f) => ({ ...f, [key]: value }));
  const last = list.lastScheduled;

  async function save(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setErrors({});
    try {
      const saved = await saveBackupSettings({ ...form, folder: form.folder?.trim() || null, keep: Number(keep) });
      setForm(saved.settings);
      setKeep(String(saved.settings.keep));
      onSaved(saved);
      notify.success("Backup settings saved.");
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors) setErrors(Object.fromEntries(Object.entries(error.fieldErrors).map(([k, v]) => [k, v.join(" ")])));
      else setErrors({ general: error instanceof ApiError ? error.message : "Something went wrong. Please try again." });
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Automatic backup and folder" description="Times are UAE time." />
      <form onSubmit={save} noValidate className="space-y-4 px-5 py-4">
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium text-ink-900">
          <input type="checkbox" className="size-5" checked={form.scheduleEnabled} onChange={(e) => set("scheduleEnabled", e.target.checked)} />
          Back up automatically
        </label>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Select label="How often" value={form.frequency} error={errors.frequency} onChange={(e) => set("frequency", e.target.value as BackupSettings["frequency"])}>
            <option value="Daily">Every day</option>
            <option value="Weekly">Every week</option>
          </Select>
          {form.frequency === "Weekly" && (
            <Select label="Day" value={String(form.dayOfWeek)} error={errors.dayOfWeek} onChange={(e) => set("dayOfWeek", Number(e.target.value))}>
              {DAYS.map((day, i) => <option key={day} value={i}>{day}</option>)}
            </Select>
          )}
          <TextField label="Time" type="time" value={form.time} error={errors.time} onChange={(e) => set("time", e.target.value)} />
          <ContentsSelect label="What it holds" value={form.contents} onChange={(v) => set("contents", v)} />
          <TextField label="Automatic backups to keep" inputMode="numeric" value={keep} error={errors.keep} onChange={(e) => setKeep(e.target.value)} />
        </div>
        <TextField label="Backup folder on the server" value={form.folder ?? ""} placeholder={list.defaultFolder} autoComplete="off" error={errors.folder}
          hint="Leave empty for the default. A folder outside the site is safest; both the site and SQL Server must be able to write to it."
          onChange={(e) => set("folder", e.target.value)} />
        {errors.general && <p role="alert" className="text-sm text-danger">{errors.general}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink-600">
            {list.nextRunUtc ? `Next: ${WHEN.format(new Date(list.nextRunUtc))}. ` : "Automatic backup is off. "}
            {last && (last.error
              ? <span className="text-danger">Last one, {WHEN.format(new Date(last.atUtc))}, failed: {last.error}</span>
              : `Last one succeeded ${WHEN.format(new Date(last.atUtc))}.`)}
          </p>
          <Button type="submit" icon={pending ? Loader2 : Save} disabled={pending}>Save settings</Button>
        </div>
      </form>
    </Card>
  );
}
