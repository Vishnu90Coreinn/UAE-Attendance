import { Check, ChevronRight, Cog, FileDown, Lock, Pencil, Plus, ShieldAlert, Trash2, TriangleAlert, type LucideIcon } from "lucide-react";
import { cx } from "../../ui";
import { isGroup, type AuditEntry, type AuditGroup, type AuditItem, type Tone } from "./auditGroups";
import { ago, clock, dayTitle } from "./auditText";

const TONES: Record<Tone, { stripe: string; soft: string }> = {
  danger: { stripe: "border-l-red-600", soft: "bg-red-50 text-red-800" },
  warn: { stripe: "border-l-amber-500", soft: "bg-amber-50 text-amber-900" },
  ok: { stripe: "border-l-green-600", soft: "bg-green-50 text-green-800" },
  info: { stripe: "border-l-blue-500", soft: "bg-blue-50 text-blue-800" },
  neutral: { stripe: "border-l-ink-300", soft: "bg-ink-100 text-ink-700" },
};

const ICONS: Record<string, LucideIcon> = {
  Security: ShieldAlert, "Sign-in": Lock, Removed: Trash2, Review: TriangleAlert, Download: FileDown,
  Created: Plus, Approved: Check, Changed: Pencil, System: Cog,
};

interface ListProps {
  items: AuditItem[];
  compact: boolean;
  expanded: Record<string, boolean>;
  roleOf: (user: string | null) => string | null;
  onToggle: (key: string) => void;
  onOpen: (entry: AuditEntry) => void;
}

/** The entries under a heading for each day, with grouped runs that open in place. */
export function AuditList({ items, compact, expanded, roleOf, onToggle, onOpen }: ListProps) {
  const days = new Map<string, AuditItem[]>();
  for (const item of items) {
    const day = dayTitle((isGroup(item) ? item.entries[0] : item).lead.timestampUtc);
    days.set(day, [...(days.get(day) ?? []), item]);
  }
  const row = (entry: AuditEntry, child?: boolean) => (
    <li key={entry.key}><Row entry={entry} role={entry.lead.actorRole ?? roleOf(entry.lead.user)} compact={compact} child={child} onOpen={() => onOpen(entry)} /></li>
  );
  return (
    <>
      {[...days].map(([day, list]) => (
        <section key={day} aria-label={day}>
          <h3 className="border-b border-line bg-ink-50 px-4 py-1.5 text-xs font-bold uppercase tracking-wide text-ink-600">{day}</h3>
          <ul>
            {list.map((item) => isGroup(item) ? (
              <li key={item.key}>
                <GroupRow group={item} role={roleOf(item.entries[0].lead.user)} open={!!expanded[item.key]} compact={compact} onToggle={() => onToggle(item.key)} />
                {expanded[item.key] && <ul>{item.entries.map((entry) => row(entry, true))}</ul>}
              </li>
            ) : row(item))}
          </ul>
        </section>
      ))}
    </>
  );
}

const rowClass = (tone: Tone, compact: boolean, extra?: string) => cx(
  "grid w-full grid-cols-[2rem_minmax(0,1fr)_auto_1rem] items-center gap-3 border-b border-l-4 border-b-line pl-3 pr-4 text-left text-sm hover:bg-ink-50",
  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600 lg:grid-cols-[2rem_minmax(0,1fr)_11rem_6.5rem_1rem]",
  compact ? "min-h-11 py-1" : "py-2.5",
  TONES[tone].stripe,
  extra,
);

function Icon({ badge, tone }: { badge: string; tone: Tone }) {
  const Glyph = ICONS[badge] ?? Pencil;
  return <span className={cx("grid size-8 place-items-center rounded-lg", TONES[tone].soft)}><Glyph aria-hidden="true" size={16} /></span>;
}

const Badge = ({ text, tone }: { text: string; tone: Tone }) => <span className={cx("rounded-full px-2 text-xs font-semibold", TONES[tone].soft)}>{text}</span>;

function Who({ name, role }: { name: string | null; role: string | null }) {
  return (
    <span className="hidden min-w-0 items-center gap-2 lg:flex">
      <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-600 text-xs font-semibold uppercase text-white">{(name ?? "?")[0]}</span>
      <span className="min-w-0">
        <span className="block truncate font-medium text-ink-900">{name ?? "Not signed in"}</span>
        <span className="block truncate text-xs text-ink-600">{name === "system" ? "Automatic" : role}</span>
      </span>
    </span>
  );
}

const When = ({ utc }: { utc: string }) => (
  <span className="whitespace-nowrap text-right">
    <span className="block text-ink-700">{ago(utc)}</span>
    <span className="block text-xs tabular-nums text-ink-600">{clock(utc)}</span>
  </span>
);

function Row({ entry, role, compact, child, onOpen }: { entry: AuditEntry; role: string | null; compact: boolean; child?: boolean; onOpen: () => void }) {
  return (
    <button type="button" data-row aria-haspopup="dialog" onClick={onOpen} className={rowClass(entry.tone, compact, child ? "bg-ink-50/60 !pl-10" : undefined)}>
      <Icon badge={entry.badge} tone={entry.tone} />
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-ink-900">{entry.title}</span>
          <Badge text={entry.badge} tone={entry.tone} />
        </span>
        {!compact && (
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-ink-600">
            {entry.subject && <span className="truncate font-medium text-ink-800">{entry.subject}</span>}
            {entry.reference && <code className="rounded bg-ink-100 px-1.5 text-xs">{entry.reference}</code>}
            {entry.fieldCount > 0 && <span>{entry.fieldCount} {entry.fieldCount === 1 ? "field" : "fields"}</span>}
            <span className="lg:hidden">by {entry.lead.user ?? "someone not signed in"}</span>
          </span>
        )}
      </span>
      <Who name={entry.lead.user} role={role} />
      <When utc={entry.lead.timestampUtc} />
      <ChevronRight aria-hidden="true" size={16} className="text-ink-500" />
    </button>
  );
}

function GroupRow({ group, role, open, compact, onToggle }: { group: AuditGroup; role: string | null; open: boolean; compact: boolean; onToggle: () => void }) {
  const newest = group.entries[0];
  const oldest = group.entries[group.entries.length - 1];
  return (
    <button type="button" data-row aria-expanded={open} onClick={onToggle} className={rowClass(group.tone, compact, group.tone === "danger" ? "bg-red-50/40" : undefined)}>
      <Icon badge={group.badge} tone={group.tone} />
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-ink-900">{group.title}</span>
          <Badge text={group.badge} tone={group.tone} />
          <Badge text={`${group.entries.length} entries`} tone="neutral" />
        </span>
        {!compact && <span className="mt-0.5 block text-ink-600">{clock(oldest.lead.timestampUtc)} – {clock(newest.lead.timestampUtc)} · {group.note}</span>}
      </span>
      <Who name={newest.lead.user} role={role} />
      <When utc={newest.lead.timestampUtc} />
      <ChevronRight aria-hidden="true" size={16} className={cx("text-ink-500 transition-transform", open && "rotate-90")} />
    </button>
  );
}
