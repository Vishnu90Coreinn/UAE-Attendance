import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, FileDown, ScrollText, TriangleAlert } from "lucide-react";
import {
  AUDIT_FILTERS, exportAudit, getAuditOptions, getAuditSummary, listAudit,
  type AuditFilter, type AuditOptions, type AuditPageResult, type AuditSummary,
} from "../../api/audit";
import { ApiError } from "../../api/client";
import { useAuth } from "../../contexts/AuthContext";
import { can } from "../../permissions";
import { Button, EmptyState, LoadingState, PageHeader, cx } from "../../ui";
import { LoadError } from "../workers/WorkersFeedback";
import { AuditDrawer } from "./AuditDrawer";
import { AuditFilters, rangeDates } from "./AuditFilters";
import { AuditList } from "./AuditList";
import { groupAudit, type AuditEntry } from "./auditGroups";
import { uaeDay } from "./auditText";

const DENSITY = "hrpayroll.auditDensity";
const message = (reason: unknown) => reason instanceof ApiError ? reason.message : "Something went wrong. Please try again.";

export function AuditPage() {
  const { user } = useAuth();
  // The filters live in the address, so a view can be sent to a colleague and Back works.
  const [params, setParams] = useSearchParams();
  const values = Object.fromEntries([...AUDIT_FILTERS, "sys" as const, "range" as const].map((name) => [name, params.get(name) ?? ""])) as Record<string, string>;
  const page = Math.max(1, Number(params.get("page")) || 1);
  const pageSize = [25, 50, 100].includes(Number(params.get("size"))) ? Number(params.get("size")) : 50;
  // The page opens on the last week. Typed dates win, and following one record or request shows all of it.
  const period: { from?: string; to?: string } = values.from || values.to || values.entityId || values.correlationId ? {} : rangeDates(values.range);
  const filter: AuditFilter = {
    ...Object.fromEntries(AUDIT_FILTERS.map((name) => [name, values[name]])),
    ...period,
    // Following one record or one request always shows what the system did to it.
    includeSystem: !!(values.sys || values.entityId || values.correlationId || values.user === "system"),
  };
  const key = params.toString();

  const [result, setResult] = useState<AuditPageResult | null>(null);
  const [options, setOptions] = useState<AuditOptions | null>(null);
  const [summary, setSummary] = useState<AuditSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [open, setOpen] = useState<AuditEntry | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [compact, setCompact] = useState(() => localStorage.getItem(DENSITY) === "compact");
  const [jump, setJump] = useState("");
  const [, setTick] = useState(0);
  const [newer, setNewer] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getAuditOptions().then(setOptions, () => setOptions(null));
    getAuditSummary().then(setSummary, () => setSummary(null));
  }, [attempt]);

  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError(null);
    setNewer(false);
    listAudit(filter, page, pageSize, abort.signal).then(
      (found) => { setResult(found); setLoading(false); },
      (reason) => { if (!abort.signal.aborted) { setError(message(reason)); setLoading(false); } },
    );
    return () => abort.abort();
    // `key` stands for the filter, the page and its size.
  }, [key, attempt]);

  // Says when something new has arrived, without moving the list under the reader.
  const newest = result?.rows[0]?.timestampUtc;
  useEffect(() => {
    if (page !== 1 || loading) return;
    const timer = window.setInterval(() => {
      listAudit(filter, 1, 25).then((found) => setNewer(!!found.rows[0] && found.rows[0].timestampUtc !== newest), () => undefined);
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [key, newest, loading]);

  // Keeps "5 min ago" true while the page stays open.
  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => localStorage.setItem(DENSITY, compact ? "compact" : "comfortable"), [compact]);

  // "/" goes to the search box; j and k move down and up the list.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (event.ctrlKey || event.metaKey || event.altKey || /INPUT|SELECT|TEXTAREA/.test(target.tagName) || target.closest("dialog")) return;
      if (event.key === "/") {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.key === "j" || event.key === "k") {
        const rows = [...(listRef.current?.querySelectorAll<HTMLButtonElement>("button[data-row]") ?? [])];
        const at = rows.indexOf(target as HTMLButtonElement);
        rows[event.key === "j" ? Math.min(rows.length - 1, at + 1) : Math.max(0, at - 1)]?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /** Changes some filters, keeping the rest, and goes back to the first page. */
  function apply(change: Record<string, string>, reset = false) {
    const next = new URLSearchParams(reset ? undefined : params);
    for (const [name, value] of Object.entries(change)) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    if (!("page" in change)) next.delete("page");
    setParams(next);
    setOpen(null);
  }

  async function download(format: "xlsx" | "csv") {
    setExporting(true);
    setError(null);
    try {
      const url = URL.createObjectURL(await exportAudit(filter, format));
      const link = document.createElement("a");
      link.href = url;
      link.download = `Audit_log.${format}`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (reason) {
      setError(message(reason));
    } finally {
      setExporting(false);
    }
  }

  const yesterday = uaeDay(new Date(), 1);
  const filtered = Object.values(values).some(Boolean) || !!period.from;
  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;
  const roleOf = (name: string | null) => options?.users.find((u) => u.username === name)?.role ?? null;

  return (
    <div>
      <PageHeader
        title="Audit Log"
        description="Who changed what, and when (UAE time). Append-only: entries cannot be edited or removed here."
        actions={can(user, "audit.export") && (
          <>
            <Button variant="secondary" icon={Download} disabled={exporting} onClick={() => void download("xlsx")}>{exporting ? "Preparing…" : `Export ${(result?.total ?? 0).toLocaleString("en-GB")} lines to Excel`}</Button>
            <Button variant="secondary" icon={FileDown} disabled={exporting} onClick={() => void download("csv")}>CSV</Button>
          </>
        )}
      />

      {summary && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <Tile label="Actions today" value={summary.today} onClick={() => apply({ range: "today" }, true)} />
          <Tile label="Failed sign-ins, 24 h" value={summary.failedSignIns} tone={summary.failedSignIns >= 5 ? "danger" : undefined}
            onClick={() => apply({ q: "LoginFailed", from: yesterday }, true)} />
          <Tile label="Accounts locked now" value={summary.lockedAccounts} tone={summary.lockedAccounts > 0 ? "warn" : undefined}
            onClick={() => apply({ q: "AccountLocked", range: "all" }, true)} />
          <Tile label="Records changed, 24 h" value={summary.valueChanges} onClick={() => apply({ source: "Change", from: yesterday }, true)} />
          <Tile label="System entries, 24 h" value={summary.systemEntries} onClick={() => apply({ category: "system" }, true)} />
        </div>
      )}

      <AuditFilters values={values} options={options} searchRef={searchRef} apply={apply} />

      {error && <LoadError message={error} onRetry={() => setAttempt((value) => value + 1)} />}
      {loading && <LoadingState label="Loading the audit log..." rows={8} />}

      {!loading && !error && result && (
        <>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm text-ink-600">
            <p>{result.total.toLocaleString("en-GB")} log lines · newest first</p>
            <div className="flex gap-2">
              {newer && <Button size="sm" onClick={() => setAttempt((value) => value + 1)}>New activity, refresh</Button>}
              <Button variant="ghost" size="sm" onClick={() => setCompact((value) => !value)}>{compact ? "Comfortable view" : "Compact view"}</Button>
            </div>
          </div>
          <div ref={listRef} className="overflow-hidden rounded-card border border-line bg-white shadow-card">
            {result.rows.length === 0 ? (
              <EmptyState icon={ScrollText} title="No entries match" description={filtered ? "Widen the dates or clear the filters." : "Entries appear here as people use the app."}
                action={<Button variant="secondary" onClick={() => apply({ range: "all" }, true)}>Show all time</Button>} />
            ) : (
              <AuditList items={groupAudit(result.rows)} compact={compact} expanded={expanded} roleOf={roleOf}
                onToggle={(id) => setExpanded((now) => ({ ...now, [id]: !now[id] }))} onOpen={setOpen} />
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-ink-600">
            <label className="inline-flex items-center gap-2">
              Lines per page
              <select value={pageSize} onChange={(e) => apply({ size: e.target.value })} className="select-control min-h-9 rounded-lg border border-ink-300 bg-white pl-3 pr-8">
                {[25, 50, 100].map((size) => <option key={size}>{size}</option>)}
              </select>
            </label>
            {options && (
              <details>
                <summary className="cursor-pointer">Storage</summary>
                <p>Database {options.dataSizeMb.toLocaleString("en-GB")} MB of 50 GB. Log entries are never deleted automatically.</p>
              </details>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => apply({ page: "" })}>First</Button>
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => apply({ page: String(page - 1) })}>Newer</Button>
              <form className="flex items-center gap-1" onSubmit={(e) => {
                e.preventDefault();
                const to = Math.min(pages, Math.max(1, Math.trunc(Number(jump)) || page));
                setJump("");
                apply({ page: to > 1 ? String(to) : "" });
              }}>
                Page
                <input aria-label="Go to page" inputMode="numeric" value={jump} placeholder={String(result.page)} onChange={(e) => setJump(e.target.value)}
                  className="min-h-9 w-14 rounded-lg border border-ink-300 bg-white text-center placeholder:text-ink-900" />
                of {pages}
              </form>
              <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => apply({ page: String(page + 1) })}>Older</Button>
              <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => apply({ page: String(pages) })}>Last</Button>
            </div>
          </div>
        </>
      )}

      <AuditDrawer entry={open} role={roleOf(open?.lead.user ?? null)} onClose={() => setOpen(null)}
        onUser={(name) => apply({ user: name }, true)}
        onRecord={(type, id) => apply({ entityType: type, entityId: id }, true)} />
    </div>
  );
}

function Tile({ label, value, tone, onClick }: { label: string; value: number; tone?: "danger" | "warn"; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className={cx("rounded-card border bg-white px-4 py-3 text-left shadow-card hover:border-brand-600 focus-visible:outline-2 focus-visible:outline-brand-600",
        tone === "danger" ? "border-red-300" : tone === "warn" ? "border-amber-300" : "border-line")}>
      <span className="block text-xs text-ink-600">{label}</span>
      <span className={cx("flex items-center gap-2 text-2xl font-bold tabular-nums", tone === "danger" ? "text-red-700" : tone === "warn" ? "text-amber-800" : "text-ink-900")}>
        {value.toLocaleString("en-GB")}
        {tone && <TriangleAlert aria-label="Needs attention" size={18} />}
      </span>
    </button>
  );
}
