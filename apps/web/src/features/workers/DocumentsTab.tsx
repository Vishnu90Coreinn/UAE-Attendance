import { useCallback, useEffect, useState, type DragEvent, type FormEvent } from "react";
import { Trash2, Upload } from "lucide-react";
import { ApiError } from "../../api/client";
import {
  deleteWorkerDocumentFile, getWorkerDocumentFile, listWorkerDocuments, saveWorkerDocument,
  type WorkerDocument, type WorkerDocumentFile, type WorkerDocumentType,
} from "../../api/workers";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { Button, LoadingState, buttonClass, cx, notify } from "../../ui";
import { formatDisplayDate } from "../../utils/date";
import { daysBetween, dubaiDate } from "../dashboard/helpers";
import { saveBlob } from "../payroll/downloadPdf";
import { LoadError } from "./WorkersFeedback";

/** What each document records, in the order the cards are shown. */
const KINDS: Record<WorkerDocumentType, { label: string; number: boolean; issue: boolean }> = {
  Passport: { label: "Passport", number: true, issue: false },
  Visa: { label: "Visa", number: false, issue: true },
  EmiratesId: { label: "Emirates ID", number: true, issue: true },
  LabourCard: { label: "Labour card", number: true, issue: false },
};
const ACCEPT = "application/pdf,image/jpeg,image/png";
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 4;

type Tone = "ok" | "warn" | "bad" | "none";
const TONES: Record<Tone, { edge: string; chip: string }> = {
  ok: { edge: "border-l-success", chip: "bg-emerald-100 text-emerald-900" },
  warn: { edge: "border-l-amber-500", chip: "bg-amber-100 text-amber-900" },
  bad: { edge: "border-l-red-700", chip: "bg-red-100 text-red-800" },
  none: { edge: "border-l-ink-300", chip: "bg-ink-100 text-ink-700" },
};

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** The worst thing about a document: expired, then expiring within a month, then no copy, then no expiry date. */
export function documentStatus(document: WorkerDocument, today = dubaiDate()): { tone: Tone; label: string } {
  const left = document.expiryDate ? daysBetween(today, document.expiryDate) : null;
  if (left !== null && left < 0) return { tone: "bad", label: `Expired ${days(-left)} ago` };
  if (left !== null && left <= 30) return { tone: "warn", label: left === 0 ? "Expires today" : `Expires in ${days(left)}` };
  if (document.files.length === 0) return { tone: "none", label: "Copy missing" };
  if (left === null) return { tone: "none", label: "No expiry date" };
  return { tone: "ok", label: "Valid" };
}

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
const problem = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

/** A worker's identity documents, each with its dates and copy, for those who keep the records. */
export function DocumentsTab({ workerId, onChanged }: { workerId: number; onChanged?: () => void }) {
  const [documents, setDocuments] = useState<WorkerDocument[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ document: WorkerDocument; files: File[] } | null>(null);
  const [removing, setRemoving] = useState<WorkerDocumentFile | null>(null);
  const [removePending, setRemovePending] = useState(false);

  const load = useCallback(() => {
    setError(null);
    listWorkerDocuments(workerId)
      .then(setDocuments)
      .catch((e: unknown) => setError(problem(e, "Unable to load the documents.")));
  }, [workerId]);
  useEffect(load, [load]);

  async function open(file: WorkerDocumentFile) {
    // The window is opened before the wait, or the browser would block it as a pop-up.
    const tab = window.open("", "_blank");
    try {
      const blob = await getWorkerDocumentFile(workerId, file.id);
      if (!tab) return saveBlob(blob, file.fileName);
      const url = URL.createObjectURL(blob);
      tab.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      tab?.close();
      notify.error(problem(e, "The file could not be opened."));
    }
  }

  async function remove() {
    if (!removing) return;
    setRemovePending(true);
    try {
      await deleteWorkerDocumentFile(workerId, removing.id);
      notify.success("Copy removed.");
      load();
      onChanged?.();
    } catch (e) {
      notify.error(problem(e, "The copy could not be removed."));
    } finally {
      setRemovePending(false);
      setRemoving(null);
    }
  }

  if (error) return <LoadError message={error} onRetry={load} />;
  if (!documents) return <LoadingState label="Loading documents..." rows={3} />;

  const statuses = documents.map((d) => documentStatus(d));
  const count = (tone: Tone) => statuses.filter((s) => s.tone === tone).length;
  const missing = documents.filter((d) => d.files.length === 0).length;
  const summary = [
    count("bad") > 0 && { text: `${count("bad")} expired`, className: "text-red-800" },
    count("warn") > 0 && { text: `${count("warn")} expiring`, className: "text-amber-900" },
    missing > 0 && { text: `${missing} ${missing === 1 ? "copy" : "copies"} missing`, className: "text-ink-700" },
  ].filter((part): part is { text: string; className: string } => !!part);

  function drop(event: DragEvent, document: WorkerDocument) {
    event.preventDefault();
    const files = [...event.dataTransfer.files];
    if (files.length > 0) setEditing({ document, files });
  }

  return (
    <div className="space-y-4">
      <p className="flex flex-wrap gap-x-5 gap-y-1 rounded-card border border-line bg-white px-4 py-3 text-sm font-semibold">
        {summary.length === 0 ? <span className="text-ink-700">All four copies are here and nothing is due.</span> : summary.map((s) => <span key={s.text} className={s.className}>{s.text}</span>)}
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        {documents.map((document, i) => {
          const kind = KINDS[document.type];
          const status = statuses[i];
          const facts = [
            kind.number && { label: "Number", value: document.number },
            kind.issue && { label: "Issue date", value: document.issueDate && formatDisplayDate(document.issueDate) },
            { label: "Expiry date", value: document.expiryDate && formatDisplayDate(document.expiryDate) },
          ].filter((f): f is { label: string; value: string | null } => !!f);
          return (
            <section key={document.type} aria-label={kind.label} className={cx("flex flex-col gap-3 rounded-card border border-l-4 border-line bg-white p-4 shadow-card", TONES[status.tone].edge)}>
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-semibold text-ink-900">{kind.label}</h3>
                <span className={cx("rounded-full px-2.5 py-1 text-xs font-bold", TONES[status.tone].chip)}>{status.label}</span>
              </div>
              <dl className="flex flex-wrap gap-x-6 gap-y-2">
                {facts.map((f) => (
                  <div key={f.label}>
                    <dt className="text-xs text-ink-600">{f.label}</dt>
                    <dd className={cx("text-sm", f.value ? "font-semibold text-ink-900" : "text-ink-500")}>{f.value || "Not recorded"}</dd>
                  </div>
                ))}
              </dl>
              {document.files.map((file) => (
                <FileRow key={file.id} file={file} onOpen={open} onRemove={setRemoving} />
              ))}
              {document.files.length === 0 && (
                <button
                  type="button"
                  onClick={() => setEditing({ document, files: [] })}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => drop(e, document)}
                  className="flex min-h-20 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-ink-300 bg-ink-50 px-3 py-3 text-sm font-semibold text-brand-700 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-brand-500"
                >
                  <Upload aria-hidden="true" size={18} />
                  Upload the copy
                  <span className="text-xs font-normal text-ink-600">PDF, JPG or PNG, up to 5 MB</span>
                </button>
              )}
              {document.previous.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-sm font-medium text-ink-700">Old copies ({document.previous.length})</summary>
                  <div className="mt-2 space-y-2">
                    {document.previous.map((file) => <FileRow key={file.id} file={file} onOpen={open} onRemove={setRemoving} />)}
                  </div>
                </details>
              )}
              <div className="mt-auto flex justify-end">
                <Button variant="secondary" aria-label={`${document.files.length === 0 ? "Edit" : "Renew or replace"} ${kind.label}`} onClick={() => setEditing({ document, files: [] })}>
                  {document.files.length === 0 ? "Edit details" : "Renew / replace"}
                </Button>
              </div>
            </section>
          );
        })}
      </div>

      <Dialog open={editing !== null} title={editing ? KINDS[editing.document.type].label : ""} onClose={() => setEditing(null)}>
        {editing && (
          <DocumentForm
            workerId={workerId}
            document={editing.document}
            initialFiles={editing.files}
            onCancel={() => setEditing(null)}
            onSaved={(saved) => {
              setEditing(null);
              setDocuments(saved);
              notify.success("Saved.");
              onChanged?.();
            }}
          />
        )}
      </Dialog>
      <ConfirmDialog
        open={removing !== null}
        title="Remove copy"
        message={removing ? `Remove ${removing.fileName} for good? Use this for a file uploaded by mistake.` : ""}
        confirmLabel="Remove"
        pending={removePending}
        onConfirm={() => void remove()}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}

function FileRow({ file, onOpen, onRemove }: { file: WorkerDocumentFile; onOpen: (f: WorkerDocumentFile) => void; onRemove: (f: WorkerDocumentFile) => void }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-line px-3 py-1">
      <p className="min-w-0 flex-1 text-sm">
        <span className="block truncate font-medium text-ink-900">{file.fileName}</span>
        <span className="text-xs text-ink-600">{size(file.size)} · added {formatDisplayDate(file.uploadedUtc.slice(0, 10))}</span>
      </p>
      <button type="button" aria-label={`View ${file.fileName}`} onClick={() => onOpen(file)} className={buttonClass("secondary", "md")}>
        View
      </button>
      <button type="button" aria-label={`Remove ${file.fileName}`} onClick={() => onRemove(file)} className="grid size-11 place-items-center rounded-lg text-ink-600 hover:bg-ink-100 focus-visible:outline-2 focus-visible:outline-brand-500">
        <Trash2 aria-hidden="true" size={16} />
      </button>
    </div>
  );
}

function DocumentForm({ workerId, document, initialFiles, onCancel, onSaved }: {
  workerId: number;
  document: WorkerDocument;
  initialFiles: File[];
  onCancel: () => void;
  onSaved: (documents: WorkerDocument[]) => void;
}) {
  const kind = KINDS[document.type];
  const [number, setNumber] = useState(document.number ?? "");
  const [issueDate, setIssueDate] = useState(document.issueDate ?? "");
  const [expiryDate, setExpiryDate] = useState(document.expiryDate ?? "");
  const [files, setFiles] = useState<File[]>(initialFiles);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const tooBig = files.find((f) => f.size > MAX_BYTES);
    if (tooBig) return setErrors({ files: `${tooBig.name} is larger than 5 MB.` });
    if (files.length > MAX_FILES) return setErrors({ files: `Add at most ${MAX_FILES} files.` });
    setErrors({});
    setPending(true);
    const form = new FormData();
    form.append("number", number.trim());
    form.append("issueDate", issueDate);
    form.append("expiryDate", expiryDate);
    files.forEach((f) => form.append("files", f));
    try {
      onSaved(await saveWorkerDocument(workerId, document.type, form));
    } catch (e) {
      const fields = e instanceof ApiError ? e.fieldErrors : undefined;
      const found = Object.fromEntries(Object.entries(fields ?? {}).map(([key, value]) => [key, value[0]]));
      setErrors(Object.keys(found).length > 0 ? found : { form: problem(e, "Could not save.") });
      setPending(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="mt-4 space-y-4">
      {kind.number && <TextField label="Number" autoComplete="off" spellCheck={false} value={number} onChange={(e) => setNumber(e.target.value)} error={errors.number} />}
      {kind.issue && <TextField label="Issue date" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} error={errors.issueDate} />}
      <TextField label="Expiry date" type="date" hint="You are reminded a month before." value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} error={errors.expiryDate} />
      <div>
        <label className="block text-sm font-medium text-ink-800" htmlFor="document-files">
          {document.files.length > 0 ? "New copy (optional)" : "Copy"}
        </label>
        <input
          id="document-files"
          type="file"
          accept={ACCEPT}
          multiple
          aria-describedby="document-files-hint"
          onChange={(e) => {
            // Added one at a time from a phone camera, so each choice joins the ones before it.
            const chosen = [...(e.target.files ?? [])];
            setFiles((current) => [...current, ...chosen]);
            e.target.value = "";
          }}
          className="mt-1 block w-full text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border file:border-line file:bg-white file:px-4 file:font-semibold file:text-brand-700"
        />
        <p id="document-files-hint" className="mt-1 text-xs text-ink-600">
          PDF, JPG or PNG, up to 5 MB each. Add both sides if there are two.{document.files.length > 0 && " The current copy is kept with the old ones."}
        </p>
        {files.length > 0 && (
          <ul className="mt-2 space-y-1">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{f.name} · {size(f.size)}</span>
                <button type="button" aria-label={`Do not add ${f.name}`} onClick={() => setFiles((current) => current.filter((_, n) => n !== i))} className="min-h-11 px-2 font-semibold text-brand-700">
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        {errors.files && <p role="alert" className="mt-1 text-sm text-red-700">{errors.files}</p>}
      </div>
      {errors.form && <p role="alert" className="text-sm text-red-700">{errors.form}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={pending}>Cancel</Button>
        <Button type="submit" disabled={pending}>{pending ? "Saving..." : "Save"}</Button>
      </div>
    </form>
  );
}
