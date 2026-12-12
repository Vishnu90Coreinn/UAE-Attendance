import { useEffect, useState, type ReactNode } from "react";
import { Link2, UserRound } from "lucide-react";
import { listAudit, type AuditRow } from "../../api/audit";
import { Dialog } from "../../components/Dialog";
import { Button, cx, segmentClass, segmentGroupClass } from "../../ui";
import { device, groupAudit, isGroup, type AuditEntry } from "./auditGroups";
import { parseDetails, shown, subjectOf, when, words } from "./auditText";

const TABS = [["changes", "Changes"], ["history", "Record history"], ["raw", "Raw JSON"]] as const;

interface Pivots {
  role: string | null;
  onClose: () => void;
  onUser: (user: string) => void;
  onRecord: (type: string, id: string) => void;
}

export function AuditDrawer({ entry, ...rest }: Pivots & { entry: AuditEntry | null }) {
  return (
    <Dialog variant="drawer" open={!!entry} onClose={rest.onClose} title={entry?.title ?? "Entry"}>
      {entry && <Body key={entry.key} entry={entry} {...rest} />}
    </Dialog>
  );
}

function Body({ entry, role, onClose, onUser, onRecord }: Pivots & { entry: AuditEntry }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("changes");
  const [copied, setCopied] = useState("");
  const { lead, rows } = entry;
  const record = rows.find((row) => row.source === "Change") ?? (lead.entityType && lead.entityId && lead.entityId !== "new" ? lead : null);

  async function copy() {
    const query = lead.correlationId ? `correlationId=${lead.correlationId}` : `entityType=${lead.entityType ?? ""}&entityId=${lead.entityId ?? ""}`;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/audit?${query}`);
      setCopied("Link copied");
    } catch {
      setCopied("The browser would not copy the link");
    }
  }

  return (
    <div className="mt-1 flex min-h-[calc(100dvh-6rem)] flex-col text-sm">
      {entry.subject && <p className="text-ink-600">{entry.subject}{entry.reference && ` · ${entry.reference}`}</p>}
      <dl className="mt-4 grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5">
        <Fact label="When">{when(lead.timestampUtc)} UAE time</Fact>
        <Fact label="Who">{lead.user ?? "Not signed in"}{lead.actorRole ? ` · ${lead.actorRole}` : role && ` · ${role} (role today)`}</Fact>
        <Fact label="From">{[lead.ipAddress, device(lead.userAgent)].filter(Boolean).join(" · ") || "Not recorded: older than source tracking"}</Fact>
        <Fact label="Request">{lead.correlationId ? <code className="break-all text-xs">{lead.correlationId}</code> : "Not recorded: older than source tracking"}</Fact>
      </dl>

      <div role="group" aria-label="Detail view" className={cx(segmentGroupClass, "my-4")}>
        {TABS.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={tab === value} className={segmentClass(tab === value)} onClick={() => setTab(value)}>{label}</button>
        ))}
      </div>

      {tab === "changes" && <div className="space-y-4">{rows.map((row) => <RowDetails key={`${row.source}-${row.id}`} row={row} />)}</div>}
      {tab === "history" && (record ? <History type={record.entityType!} id={record.entityId!} /> : <p className="text-ink-600">This entry is not about one record.</p>)}
      {tab === "raw" && (
        <pre className="overflow-auto rounded-lg bg-ink-900 p-3 text-xs text-white">
          {JSON.stringify(rows.map(({ detailsJson, ...rest }) => ({ ...rest, details: safeParse(detailsJson) })), null, 2)}
        </pre>
      )}

      <p role="status" className="mt-3 text-ink-600">{copied}</p>
      <div className="sticky -bottom-5 -mx-5 -mb-5 mt-auto flex flex-wrap justify-end gap-2 border-t border-line bg-white px-5 py-4">
        <Button variant="secondary" size="sm" icon={Link2} onClick={() => void copy()}>Copy link</Button>
        {lead.user && <Button variant="secondary" size="sm" icon={UserRound} onClick={() => onUser(lead.user!)}>All by {lead.user}</Button>}
        {record && <Button variant="secondary" size="sm" onClick={() => onRecord(record.entityType!, record.entityId!)}>Filter to this record</Button>}
        <Button size="sm" onClick={onClose}>Close</Button>
      </div>
    </div>
  );
}

function safeParse(json: string | null): unknown {
  if (!json) return null;
  try {
    return JSON.parse(json);
  } catch {
    return json;
  }
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-ink-600">{label}</dt>
      <dd className="min-w-0 break-words text-ink-900">{children}</dd>
    </>
  );
}

function RowDetails({ row }: { row: AuditRow }) {
  const { changes, facts } = parseDetails(row);
  // Events from before value tracking say who was touched but not what the figures were.
  const heading = row.source === "Change" ? `${words(row.entityType ?? "Record")} ${row.entityId} · ${row.action}` : words(row.action);
  const value = (text: string, kind: "old" | "new") =>
    text === "—" ? <span className="text-ink-500">—</span>
      : kind === "old" ? <del className="rounded bg-red-50 px-1 text-red-800">{text}</del>
        : <ins className="rounded bg-green-50 px-1 font-medium text-green-800 no-underline">{text}</ins>;
  return (
    <section>
      <h3 className="mb-1.5 font-semibold text-ink-900">{heading}{subjectOf(row) && <span className="font-normal text-ink-600"> · {subjectOf(row)}</span>}</h3>
      {changes.length > 0 && (
        <table className="w-full table-fixed border-collapse border border-line text-left">
          <caption className="sr-only">Old and new values</caption>
          <thead className="bg-ink-50 text-xs uppercase tracking-wide text-ink-600">
            <tr>{["Field", "Before", "After"].map((name) => <th key={name} scope="col" className="px-3 py-2 font-semibold">{name}</th>)}</tr>
          </thead>
          <tbody>
            {changes.map((change) => (
              <tr key={change.field} className="border-t border-line align-top">
                <th scope="row" className="break-words px-3 py-2 font-medium text-ink-700">{words(change.field)}</th>
                <td className="break-words px-3 py-2 tabular-nums">{value(shown(row, change.field, change.old), "old")}</td>
                <td className="break-words px-3 py-2 tabular-nums">{value(shown(row, change.field, change.new), "new")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {facts.length > 0 && (
        <dl className="mt-1.5 space-y-0.5">
          {facts.map((fact) => (
            <div key={fact.field} className="flex gap-2">
              <dt className="shrink-0 text-ink-600">{words(fact.field)}:</dt>
              <dd className="min-w-0 break-words text-ink-900">{shown(row, fact.field, fact.value)}</dd>
            </div>
          ))}
        </dl>
      )}
      {changes.length === 0 && facts.length === 0 && <p className="text-ink-600">No values were changed.</p>}
    </section>
  );
}

function History({ type, id }: { type: string; id: string }) {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    listAudit({ entityType: type, entityId: id }, 1, 100, abort.signal).then(
      (found) => setEntries(groupAudit(found.rows).flatMap((item) => (isGroup(item) ? item.entries : [item]))),
      () => { if (!abort.signal.aborted) setFailed(true); },
    );
    return () => abort.abort();
  }, [type, id]);

  if (failed) return <p role="alert" className="text-danger">The history could not be loaded.</p>;
  if (!entries) return <p role="status" className="text-ink-600">Loading the history...</p>;
  return (
    <ol className="ml-1.5 space-y-3 border-l-2 border-line pl-4">
      {entries.map((entry) => (
        <li key={entry.key}>
          <p className="font-medium text-ink-900">{entry.title} <span className="font-normal text-ink-600">by {entry.lead.user ?? "someone not signed in"}</span></p>
          <p className="text-xs text-ink-600">{when(entry.lead.timestampUtc)}</p>
        </li>
      ))}
    </ol>
  );
}
