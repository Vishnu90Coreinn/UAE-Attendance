import { useEffect, useState, type RefObject } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { DateBox } from "./DateBox";
import type { AuditOptions } from "../../api/audit";
import { Button, Input, Select, cx, segmentClass, segmentGroupClass } from "../../ui";
import { uaeDay, words } from "./auditText";

const CATEGORIES = [["", "All"], ["security", "Security"], ["data", "Data changes"], ["system", "System"]] as const;
const RANGES = [["today", "Today", 0], ["", "Last 7 days", 6], ["30", "Last 30 days", 29], ["all", "All time", null]] as const;

/** The dates a range stands for; the last 7 days when none is chosen. */
export function rangeDates(range: string): { from: string; to: string } {
  const back = RANGES.find(([value]) => value === range)?.[2] ?? null;
  return back === null ? { from: "", to: "" } : { from: uaeDay(new Date(), back), to: uaeDay() };
}

const MODULES: [string, RegExp][] = [
  ["Finance", /^(Fin|Ledger|Journal|Recurring|SalaryPayment)/],
  ["Invoices", /^(Invoice|DocumentSettings)/],
  ["Payroll", /^(Payroll|WorkerDeduction|Deduction|StaffPayroll)/],
  ["Office staff", /^(Staff|PublicHoliday)/],
  ["Workforce", /^(Worker|Attendance|Leave|Site|IssuedLetter|Certificate)/],
  ["Users and access", /^(User|AccessRole)/],
];

function byModule(types: string[]): [string, string[]][] {
  const groups = new Map<string, string[]>();
  for (const type of types) {
    const name = MODULES.find(([, pattern]) => pattern.test(type))?.[0] ?? "Other";
    groups.set(name, [...(groups.get(name) ?? []), type]);
  }
  return [...MODULES.map(([name]) => name), "Other"].filter((name) => groups.has(name)).map((name) => [name, groups.get(name)!]);
}
const VIEWS: Record<string, Record<string, string>> = {
  "Security events": { category: "security" },
  "Payroll settings": { entityType: "PayrollSettings" },
  "Worker changes": { entityType: "Worker" },
  "System activity": { category: "system" },
};
const LABELS: Record<string, string> = {
  q: "Search", category: "Type", from: "From", to: "To", user: "User", source: "Show", entityType: "Record", entityId: "Record id",
  correlationId: "One request", sys: "System events shown", range: "Period",
};

interface FiltersProps {
  values: Record<string, string>;
  options: AuditOptions | null;
  searchRef: RefObject<HTMLInputElement | null>;
  /** Changes some filters; `reset` drops the others first. */
  apply: (change: Record<string, string>, reset?: boolean) => void;
}

export function AuditFilters({ values, options, searchRef, apply }: FiltersProps) {
  const [search, setSearch] = useState(values.q);
  const [more, setMore] = useState(false);
  const [name, setName] = useState(values.user);
  useEffect(() => setName(values.user), [values.user]);
  useEffect(() => setSearch(values.q), [values.q]);
  useEffect(() => {
    if (search.trim() === values.q) return;
    const timer = window.setTimeout(() => apply({ q: search.trim() }), 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  const active = Object.entries(values).filter(([key, value]) => value && key !== "range");
  return (
    <div className="mb-3 space-y-3 rounded-card border border-line bg-white p-3 shadow-card">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">Search the audit log</span>
          <Search aria-hidden="true" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
          <input ref={searchRef} type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search user, name, number or text ( / )"
            className="min-h-11 w-full rounded-lg border border-ink-300 bg-white pl-9 pr-3 text-base text-ink-900 focus-visible:border-brand-500 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/20 md:min-h-10 md:text-sm" />
        </label>
        <div role="group" aria-label="Event type" className={segmentGroupClass}>
          {CATEGORIES.map(([value, label]) => (
            <button key={label} type="button" aria-pressed={values.category === value} className={segmentClass(values.category === value)} onClick={() => apply({ category: value })}>{label}</button>
          ))}
        </div>
        <select aria-label="Period" value={values.from || values.to ? "custom" : values.range} onChange={(e) => apply({ range: e.target.value, from: "", to: "" })}
          className="select-control min-h-11 rounded-lg border border-ink-300 bg-white pl-3 pr-8 text-sm md:min-h-10">
          {(values.from || values.to) && <option value="custom">Chosen dates</option>}
          {RANGES.map(([value, label]) => <option key={label} value={value}>{label}</option>)}
        </select>
        <Button variant="secondary" size="sm" icon={SlidersHorizontal} aria-expanded={more} onClick={() => setMore((open) => !open)}>More filters</Button>
      </div>

      {more && (
        <div className="grid grid-cols-2 items-start gap-3 md:grid-cols-3 xl:grid-cols-5">
          <DateBox label="From" value={values.from} onChange={(from) => apply({ from })} />
          <DateBox label="To" value={values.to} onChange={(to) => apply({ to })} />
          <div>
            <Input label="User" list="audit-users" placeholder="All users" value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (!e.target.value || options?.users.some((u) => u.username === e.target.value)) apply({ user: e.target.value });
              }} />
            <datalist id="audit-users">
              {[...(options?.users ?? [])].sort((a, b) => Number(!a.role) - Number(!b.role))
                .map((u) => <option key={u.username} value={u.username}>{u.role ?? "Removed account"}</option>)}
            </datalist>
          </div>
          <Select label="Record type" value={values.entityType} onChange={(e) => apply({ entityType: e.target.value, entityId: "" })}>
            <option value="">All records</option>
            {byModule(options?.entityTypes ?? []).map(([module, types]) => (
              <optgroup key={module} label={module}>{types.map((type) => <option key={type} value={type}>{words(type)}</option>)}</optgroup>
            ))}
          </Select>
          <Select label="Saved views" value="" onChange={(e) => VIEWS[e.target.value] && apply(VIEWS[e.target.value], true)}>
            <option value="">Choose…</option>
            {Object.keys(VIEWS).map((view) => <option key={view} value={view}>{view}</option>)}
          </Select>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="mr-2 inline-flex min-h-9 items-center gap-2 text-ink-700">
          <input type="checkbox" className="size-4 accent-brand-600" checked={!!values.sys} onChange={(e) => apply({ sys: e.target.checked ? "1" : "" })} />
          Show system events
        </label>
        {active.map(([name, value]) => (
          <button key={name} type="button" aria-label={`Remove filter ${LABELS[name]}`} onClick={() => apply({ [name]: "" })}
            className="min-h-9 rounded-full bg-brand-50 px-3 font-medium text-brand-800 hover:bg-brand-100">
            {LABELS[name]}{!["sys", "correlationId"].includes(name) && `: ${name === "entityType" ? words(value) : value}`} ×
          </button>
        ))}
        {active.length > 0 && <Button variant="ghost" size="sm" onClick={() => apply({}, true)}>Clear all</Button>}
      </div>
    </div>
  );
}
