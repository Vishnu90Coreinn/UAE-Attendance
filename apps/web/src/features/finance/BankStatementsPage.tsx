import { Suspense, lazy, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronLeft, ChevronRight, Trash2, Upload } from "lucide-react";
import { ApiError } from "../../api/client";
import {
  deleteBankStatement, downloadBankStatement, getBankStatements, readBankStatement, uploadBankStatement,
  type BankStatementFile, type BankStatementYear,
} from "../../api/finance";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Dialog } from "../../components/Dialog";
import { useAuth } from "../../contexts/AuthContext";
import { can } from "../../permissions";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { Button, Card, EmptyState, IconButton, LoadingState, PageHeader, Select, StatusBadge, TRow, THead, Table, TableScroll, Td, Th, notify, type StatusTone } from "../../ui";
import { formatDisplayDate } from "../../utils/date";
import { saveBlob } from "../payroll/downloadPdf";
import { LoadError } from "../workers/WorkersFeedback";

const StatementViewer = lazy(() => import("./StatementViewer"));

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MAX_BYTES = 10 * 1024 * 1024;
const problem = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);
const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
const period = (year: number, month: number | null) => (month ? `${MONTHS[month - 1]} ${year}` : `Year ${year}`);

export type MonthState = "uploaded" | "missing" | "later" | "before";

/** A statement is expected once its month has ended, from the month the account was opened in the app. */
export function monthState(data: BankStatementYear, month: number): MonthState {
  if (data.current.some((f) => f.month === month)) return "uploaded";
  const key = `${data.year}-${String(month).padStart(2, "0")}`;
  if (key >= data.today.slice(0, 7)) return "later";
  const opened = data.accounts.find((a) => a.id === data.accountId)?.openingDate.slice(0, 7);
  return opened && key < opened ? "before" : "missing";
}

const STATES: Record<MonthState, { label: string; tone: StatusTone }> = {
  uploaded: { label: "Uploaded", tone: "success" },
  missing: { label: "Missing", tone: "warning" },
  later: { label: "Not due yet", tone: "neutral" },
  before: { label: "Before opening", tone: "neutral" },
};

/** Each bank account's PDF statements, listed a month per row with one row for the whole year. */
export function BankStatementsPage() {
  const { user } = useAuth();
  const desktop = useIsDesktop(1024);
  const canUpload = can(user, "finance.statements.upload");
  const canDownload = can(user, "finance.statements.export");
  const canDelete = can(user, "finance.statements.delete");
  const [accountId, setAccountId] = useState<number | undefined>();
  const [year, setYear] = useState<number | undefined>();
  const [data, setData] = useState<BankStatementYear | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<{ month: number | null } | null>(null);
  const [reading, setReading] = useState<{ file: BankStatementFile; load: () => Promise<Blob> } | null>(null);
  const [removing, setRemoving] = useState<BankStatementFile | null>(null);
  const [removePending, setRemovePending] = useState(false);
  const latest = useRef(0);

  const load = useCallback(() => {
    const request = ++latest.current;
    setError(null);
    getBankStatements(accountId, year)
      .then((r) => request === latest.current && setData(r))
      .catch((e: unknown) => request === latest.current && setError(problem(e, "Unable to load the statements.")));
  }, [accountId, year]);
  useEffect(load, [load]);

  async function download(file: BankStatementFile) {
    try {
      saveBlob(await downloadBankStatement(file.id), file.fileName);
    } catch (e) {
      notify.error(problem(e, "The statement could not be downloaded."));
    }
  }

  async function remove() {
    if (!removing) return;
    setRemovePending(true);
    try {
      await deleteBankStatement(removing.id);
      notify.success("Statement deleted.");
      load();
    } catch (e) {
      notify.error(problem(e, "The statement could not be deleted."));
    } finally {
      setRemovePending(false);
      setRemoving(null);
    }
  }

  const header = (
    <PageHeader
      title="Bank statements"
      description="Monthly and yearly PDF statements for each bank account."
      actions={canUpload && data?.accountId ? <Button icon={Upload} onClick={() => setUploading({ month: null })}>Upload statement</Button> : undefined}
    />
  );
  if (error) return <section>{header}<LoadError message={error} onRetry={load} /></section>;
  if (!data) return <section>{header}<LoadingState label="Loading statements..." rows={4} /></section>;
  if (!data.accountId) {
    return <section>{header}<Card><EmptyState title="No bank account yet" description="Add a bank account under Finance, Accounts, then upload its statements here." /></Card></section>;
  }

  const thisYear = Number(data.today.slice(0, 4));
  const states = MONTHS.map((_, i) => monthState(data, i + 1));
  const missing = states.flatMap((s, i) => (s === "missing" ? [MONTHS[i].slice(0, 3)] : []));
  const uploaded = states.filter((s) => s === "uploaded").length;
  const yearly = data.current.find((f) => f.month === null);
  const older = (month: number | null) => data.replaced.filter((f) => f.month === month);

  // The yearly statement first, then each month; all rows read the same way.
  const rows = [
    {
      key: "year",
      name: `Whole year ${data.year}`,
      month: null as number | null,
      state: yearly ? STATES.uploaded : { label: "Optional", tone: "neutral" as StatusTone },
      current: yearly,
      canAdd: true,
    },
    ...MONTHS.map((name, i) => ({
      key: name,
      name,
      month: (i + 1) as number | null,
      state: STATES[states[i]],
      current: data.current.find((f) => f.month === i + 1),
      // An account may have statements from before it was entered here, so those months can be filled too.
      canAdd: states[i] === "missing" || states[i] === "before",
    })),
  ];
  type Row = (typeof rows)[number];

  const meta = (f: BankStatementFile) => `${size(f.size)} · ${formatDisplayDate(f.uploadedUtc.slice(0, 10))} · ${f.uploadedBy}`;
  const fileName = (f: BankStatementFile) => (
    <>
      <span className="block truncate text-sm font-medium text-ink-900">{f.fileName}</span>
      <span className="block text-xs text-ink-600">{meta(f)}</span>
    </>
  );
  const open = (f: BankStatementFile) => (
    <>
      <Button variant="secondary" size="sm" aria-label={`View ${f.fileName}`} onClick={() => setReading({ file: f, load: () => readBankStatement(f.id) })}>View</Button>
      {canDownload && <Button variant="secondary" size="sm" aria-label={`Download ${f.fileName}`} onClick={() => void download(f)}>Download</Button>}
      {canDelete && <IconButton icon={Trash2} label={`Delete ${f.fileName}`} onClick={() => setRemoving(f)} />}
    </>
  );
  const actions = (row: Row) => (
    <>
      {row.current && open(row.current)}
      {canUpload && (row.current || row.canAdd) && (
        <Button variant={row.current ? "ghost" : "secondary"} size="sm" icon={Upload} aria-label={`${row.current ? "Replace" : "Upload"} ${row.name}`} onClick={() => setUploading({ month: row.month })}>
          {row.current ? "Replace" : "Upload PDF"}
        </Button>
      )}
    </>
  );
  const history = (month: number | null) =>
    older(month).length > 0 && (
      <details className="mt-1">
        <summary className="cursor-pointer text-xs font-medium text-ink-700">Older files ({older(month).length})</summary>
        <ul className="mt-2 space-y-2">
          {older(month).map((f) => (
            <li key={f.id} className="space-y-1">
              <div className="min-w-0">{fileName(f)}</div>
              <div className="flex flex-wrap items-center gap-2">{open(f)}</div>
            </li>
          ))}
        </ul>
      </details>
    );
  const badge = (row: Row) => <StatusBadge tone={row.state.tone} variant="soft">{row.state.label}</StatusBadge>;

  return (
    <section className="space-y-4">
      {header}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 max-sm:w-full">
          <Select label="Bank account" value={data.accountId} onChange={(e) => setAccountId(Number(e.target.value))}>
            {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}{a.isActive ? "" : " (closed)"}</option>)}
          </Select>
        </div>
        <div className="flex items-center gap-1" role="group" aria-label="Year">
          <IconButton icon={ChevronLeft} label="Previous year" onClick={() => setYear(data.year - 1)} />
          <span className="min-w-14 text-center font-semibold tabular-nums">{data.year}</span>
          <IconButton icon={ChevronRight} label="Next year" disabled={data.year >= thisYear} onClick={() => setYear(data.year + 1)} />
        </div>
      </div>

      <p className="flex flex-wrap gap-x-5 gap-y-1 rounded-card border border-line bg-white px-4 py-3 text-sm font-semibold">
        <span className="text-ink-700">{uploaded} of {uploaded + missing.length} months uploaded</span>
        {missing.length > 0 && <span className="text-amber-900">{missing.length} missing: {missing.join(", ")}</span>}
      </p>

      <Card>
        {desktop ? (
          <TableScroll>
            <Table className="[&_tbody_td]:py-2.5 [&_tbody_td]:align-middle">
              <THead><tr><Th>Period</Th><Th>Status</Th><Th>File</Th><Th align="right">Actions</Th></tr></THead>
              <tbody>
                {rows.map((row) => (
                  <TRow key={row.key}>
                    <Td className="whitespace-nowrap font-semibold text-ink-900">{row.name}</Td>
                    <Td className="whitespace-nowrap">{badge(row)}</Td>
                    <Td className="w-full max-w-0">
                      {row.current ? fileName(row.current) : <span className="text-sm text-ink-500">No file</span>}
                      {history(row.month)}
                    </Td>
                    <Td><div className="flex items-center justify-end gap-2 whitespace-nowrap">{actions(row)}</div></Td>
                  </TRow>
                ))}
              </tbody>
            </Table>
          </TableScroll>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((row) => (
              <li key={row.key} aria-label={row.name} className="space-y-2 px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink-900">{row.name}</span>
                  {badge(row)}
                </div>
                {row.current && <div className="min-w-0">{fileName(row.current)}</div>}
                <div className="flex flex-wrap items-center gap-2 empty:hidden">{actions(row)}</div>
                {history(row.month)}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Dialog open={uploading !== null} title="Upload statement" onClose={() => setUploading(null)}>
        {uploading && (
          <UploadForm
            data={data}
            month={uploading.month}
            onCancel={() => setUploading(null)}
            onSaved={(account, savedYear) => {
              setUploading(null);
              notify.success("Statement uploaded.");
              if (account === data.accountId && savedYear === data.year) load();
              else {
                setAccountId(account);
                setYear(savedYear);
              }
            }}
          />
        )}
      </Dialog>
      <Dialog open={reading !== null} title={reading ? period(data.year, reading.file.month) : ""} size="wide" onClose={() => setReading(null)}>
        {reading && (
          <>
            <Suspense fallback={<LoadingState label="Opening the statement..." rows={3} />}>
              <StatementViewer load={reading.load} />
            </Suspense>
            <div className="mt-4 flex justify-end gap-2">
              {canDownload && <Button variant="secondary" onClick={() => void download(reading.file)}>Download</Button>}
              <Button onClick={() => setReading(null)}>Close</Button>
            </div>
          </>
        )}
      </Dialog>
      <ConfirmDialog
        open={removing !== null}
        title="Delete statement"
        message={removing ? `Delete ${removing.fileName} for good?` : ""}
        confirmLabel="Delete"
        pending={removePending}
        onConfirm={() => void remove()}
        onCancel={() => setRemoving(null)}
      />
    </section>
  );
}

function UploadForm({ data, month, onCancel, onSaved }: {
  data: BankStatementYear;
  month: number | null;
  onCancel: () => void;
  onSaved: (accountId: number, year: number) => void;
}) {
  const thisYear = Number(data.today.slice(0, 4));
  const [account, setAccount] = useState(data.accountId!);
  const [year, setYear] = useState(data.year);
  // Empty for a yearly statement.
  const [chosen, setChosen] = useState(month === null ? "" : String(month));
  const [yearly, setYearly] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const years = [...new Set([data.year, ...Array.from({ length: 8 }, (_, i) => thisYear - i)])].sort((a, b) => b - a);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!yearly && !chosen) return setErrors({ month: "Choose a month." });
    if (!file) return setErrors({ file: "Choose the PDF statement." });
    if (file.size > MAX_BYTES) return setErrors({ file: "The file must be at most 10 MB." });
    setErrors({});
    setPending(true);
    const form = new FormData();
    form.append("accountId", String(account));
    form.append("year", String(year));
    if (!yearly) form.append("month", chosen);
    form.append("file", file);
    try {
      await uploadBankStatement(form);
      onSaved(account, year);
    } catch (e) {
      const fields = e instanceof ApiError ? e.fieldErrors : undefined;
      const found = Object.fromEntries(Object.entries(fields ?? {}).map(([key, value]) => [key, value[0]]));
      setErrors(Object.keys(found).length > 0 ? found : { form: problem(e, "Could not upload.") });
      setPending(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="mt-4 space-y-4">
      <Select label="Account" value={account} onChange={(e) => setAccount(Number(e.target.value))} error={errors.accountId}>
        {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </Select>
      <Select label="Type" value={yearly ? "yearly" : "monthly"} onChange={(e) => setYearly(e.target.value === "yearly")}>
        <option value="monthly">Monthly</option>
        <option value="yearly">Yearly</option>
      </Select>
      <div className="grid gap-4 sm:grid-cols-2">
        {!yearly && (
          <Select label="Month" value={chosen} onChange={(e) => setChosen(e.target.value)} error={errors.month}>
            <option value="">Choose a month</option>
            {MONTHS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
          </Select>
        )}
        <Select label="Statement year" value={year} onChange={(e) => setYear(Number(e.target.value))} error={errors.year}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </Select>
      </div>
      <div>
        <label className="block text-sm font-medium text-ink-800" htmlFor="statement-file">PDF file</label>
        <input
          id="statement-file"
          type="file"
          accept="application/pdf"
          aria-describedby="statement-file-hint"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="mt-1 block w-full text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border file:border-line file:bg-white file:px-4 file:font-semibold file:text-brand-700"
        />
        <p id="statement-file-hint" className="mt-1 text-xs text-ink-600">Up to 10 MB. Uploading again for the same period replaces it; the old file is kept.</p>
        {errors.file && <p role="alert" className="mt-1 text-sm text-red-700">{errors.file}</p>}
      </div>
      {errors.form && <p role="alert" className="text-sm text-red-700">{errors.form}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={pending}>Cancel</Button>
        <Button type="submit" disabled={pending}>{pending ? "Uploading..." : "Upload"}</Button>
      </div>
    </form>
  );
}
