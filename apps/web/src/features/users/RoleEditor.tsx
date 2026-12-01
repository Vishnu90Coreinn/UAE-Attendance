import { useId, useMemo, useState } from "react";
import { ArrowLeft, Copy, Lock, Save, Search, ShieldAlert, Trash2, Undo2 } from "lucide-react";
import type { PermissionInfo, RoleDetail, SaveRoleInput } from "../../api/roles";
import { UnsavedChangesGuard } from "../../components/UnsavedChangesGuard";
import { roleLabel } from "../../permissions";
import { Button, Card, Input, Textarea, cx, inputClass } from "../../ui";
import { tick, untick, type Catalogue } from "./roleEditing";

interface Props {
  /** The stored role, or null while a new one is being written. */
  role: RoleDetail | null;
  /** Where a new role starts from. */
  start: SaveRoleInput;
  catalogue: readonly PermissionInfo[];
  pending: boolean;
  errors?: Record<string, string[]>;
  onSave: (input: SaveRoleInput) => void;
  onCopy: () => void;
  onDelete: () => void;
  /** Phones show one role at a time. */
  onBack: () => void;
  onDirty: (dirty: boolean) => void;
}

const checkClass = "size-5 shrink-0 rounded border-ink-400 accent-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-50";

export function RoleEditor({ role, start, catalogue, pending, errors, onSave, onCopy, onDelete, onBack, onDirty }: Props) {
  const [draft, setDraft] = useState<SaveRoleInput>(start);
  const [search, setSearch] = useState("");
  const [sensitiveOnly, setSensitiveOnly] = useState(false);
  const listId = useId();
  const byKey: Catalogue = useMemo(() => new Map(catalogue.map((p) => [p.key, p])), [catalogue]);
  const held = useMemo(() => new Set(draft.permissions), [draft.permissions]);
  const before = useMemo(() => new Set(start.permissions), [start.permissions]);
  const locked = role?.isLocked ?? false;
  const builtIn = role?.isBuiltIn ?? false;

  const added = draft.permissions.filter((k) => !before.has(k));
  const removed = start.permissions.filter((k) => !held.has(k));
  const dirty = !locked && (!role || added.length > 0 || removed.length > 0 || draft.name !== start.name || draft.description !== start.description
    || draft.isReadOnly !== start.isReadOnly || draft.assignableByUserManagers !== start.assignableByUserManagers);

  function change(next: SaveRoleInput) {
    setDraft(next);
    onDirty(true);
  }
  const setKeys = (keys: Set<string>) => change({ ...draft, permissions: [...keys].sort() });
  const allowed = (p: PermissionInfo) => !draft.isReadOnly || p.onlyReads;

  const query = search.trim().toLowerCase();
  const modules = useMemo(() => {
    const groups = new Map<string, PermissionInfo[]>();
    for (const p of catalogue) groups.set(p.module, [...(groups.get(p.module) ?? []), p]);
    return [...groups];
  }, [catalogue]);
  const shown = modules
    .map(([module, items]) => [module, items, items.filter((p) =>
      (!sensitiveOnly || p.sensitive) && (!query || `${module} ${p.label} ${p.key}`.toLowerCase().includes(query)))] as const)
    .filter(([, , visible]) => visible.length > 0);
  const name = (key: string) => {
    const p = byKey.get(key);
    return p ? `${p.module}: ${p.label}` : key;
  };

  return (
    <form
      className="min-w-0 space-y-4"
      aria-label={role ? `Role ${roleLabel(role.name)}` : "New role"}
      onSubmit={(event) => { event.preventDefault(); onSave(draft); }}
    >
      <UnsavedChangesGuard dirty={dirty} pending={pending} subject="role changes" />
      <Button variant="ghost" size="sm" icon={ArrowLeft} className="lg:hidden" onClick={onBack}>All roles</Button>

      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h3 className="font-display text-lg font-semibold text-ink-900">{role ? roleLabel(role.name) : "New role"}</h3>
          {role && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" icon={Copy} disabled={pending} onClick={onCopy}>Copy</Button>
              {!builtIn && <Button variant="secondary" size="sm" icon={Trash2} disabled={pending} onClick={onDelete}>Delete</Button>}
            </div>
          )}
        </div>
        {locked && (
          <p className="flex items-start gap-2 rounded-lg bg-ink-50 px-3 py-2 text-sm text-ink-700">
            <Lock aria-hidden="true" size={16} className="mt-0.5 shrink-0" />
            {role!.name === "Administrator" ? "The Administrator always has every permission and cannot be changed." : "The app relies on this role as it is: it covers only a person's own attendance, leave and letters."}
          </p>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          <Input label="Role name" value={builtIn ? roleLabel(draft.name) : draft.name} maxLength={50} required disabled={pending || builtIn}
            error={errors?.name?.[0]} hint={builtIn && !locked ? "A built-in role keeps its name." : undefined}
            onChange={(e) => change({ ...draft, name: e.target.value })} />
          <Textarea label="Description" rows={2} maxLength={200} value={draft.description} disabled={pending || locked}
            onChange={(e) => change({ ...draft, description: e.target.value })} />
        </div>
        <fieldset className="grid gap-2 md:grid-cols-2" disabled={pending || locked}>
          <legend className="sr-only">Role settings</legend>
          <label className="flex min-h-11 items-start gap-3 text-sm text-ink-800">
            <input type="checkbox" className={checkClass} checked={draft.isReadOnly}
              onChange={(e) => change({
                ...draft, isReadOnly: e.target.checked,
                permissions: e.target.checked ? draft.permissions.filter((k) => byKey.get(k)?.onlyReads) : draft.permissions,
              })} />
            <span><span className="font-semibold">Read only</span><span className="block text-ink-600">Can look and download, never save anything.</span></span>
          </label>
          <label className="flex min-h-11 items-start gap-3 text-sm text-ink-800">
            <input type="checkbox" className={checkClass} checked={draft.assignableByUserManagers}
              onChange={(e) => change({ ...draft, assignableByUserManagers: e.target.checked })} />
            <span><span className="font-semibold">User managers can assign it</span><span className="block text-ink-600">Not only the Administrator.</span></span>
          </label>
        </fieldset>
        {errors?.permissions && <p role="alert" className="text-sm text-danger">{errors.permissions[0]}</p>}
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 basis-56">
          <Search aria-hidden="true" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
          <input type="search" aria-label="Search permissions" aria-controls={listId} placeholder="Search permissions" value={search}
            onChange={(e) => setSearch(e.target.value)} className={cx(inputClass, "w-full pl-9")} />
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm text-ink-800">
          <input type="checkbox" className={checkClass} checked={sensitiveOnly} onChange={(e) => setSensitiveOnly(e.target.checked)} />
          Sensitive only
        </label>
        <p className="ml-auto text-sm tabular-nums text-ink-600" role="status">{held.size} of {catalogue.length} permissions</p>
      </div>

      <div id={listId} className="grid items-start gap-3 xl:grid-cols-2">
        {shown.length === 0 && <p className="rounded-card border border-line bg-white p-6 text-center text-sm text-ink-600">No permission matches.</p>}
        {shown.map(([module, items, visible]) => {
          const count = items.filter((p) => held.has(p.key)).length;
          const possible = items.filter(allowed);
          const all = possible.length > 0 && possible.every((p) => held.has(p.key));
          return (
            <Card key={module} className="overflow-hidden">
              <label className="flex min-h-12 items-center gap-3 border-b border-line bg-ink-50 px-4">
                <input type="checkbox" className={checkClass} aria-label={`All of ${module}`} checked={all} disabled={pending || locked || possible.length === 0}
                  ref={(box) => { if (box) box.indeterminate = !all && count > 0; }}
                  onChange={(e) => setKeys(e.target.checked ? tick(held, possible.map((p) => p.key), byKey) : untick(held, items.map((p) => p.key), byKey))} />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink-900">{module}</span>
                <span className="text-xs tabular-nums text-ink-600">{count}/{items.length}</span>
              </label>
              <ul className="divide-y divide-line">
                {visible.map((p) => {
                  const changed = held.has(p.key) !== before.has(p.key);
                  return (
                    <li key={p.key} className={cx(changed && role && "bg-brand-50")}>
                      <label className={cx("flex min-h-11 items-center gap-3 px-4 py-2 text-sm", allowed(p) ? "text-ink-800" : "text-ink-400")}>
                        <input type="checkbox" className={checkClass} checked={held.has(p.key)} disabled={pending || locked || !allowed(p)}
                          onChange={(e) => setKeys(e.target.checked ? tick(held, [p.key], byKey) : untick(held, [p.key], byKey))} />
                        <span className="min-w-0 flex-1">{p.label}</span>
                        {p.sensitive && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">
                            <ShieldAlert aria-hidden="true" size={12} />Sensitive
                          </span>
                        )}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </Card>
          );
        })}
      </div>

      {dirty && (
        <div className="sticky bottom-3 z-10 space-y-2 rounded-card border border-line bg-white/95 px-4 py-3 shadow-pop backdrop-blur max-md:bottom-20">
          {role && (added.length > 0 || removed.length > 0) && (
            <details className="text-sm text-ink-700">
              <summary className="min-h-9 cursor-pointer font-semibold tabular-nums">
                <span className="text-green-800">+{added.length} added</span>, <span className="text-red-800">−{removed.length} removed</span>
                {role.userCount > 0 && <span className="font-normal text-ink-600"> · affects {role.userCount} {role.userCount === 1 ? "account" : "accounts"}</span>}
              </summary>
              <ul className="mt-1 max-h-40 overflow-y-auto">
                {added.map((k) => <li key={k} className="text-green-800">+ {name(k)}</li>)}
                {removed.map((k) => <li key={k} className="text-red-800">− {name(k)}</li>)}
              </ul>
            </details>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {role && <Button variant="secondary" icon={Undo2} disabled={pending} onClick={() => { setDraft(start); onDirty(false); }}>Discard</Button>}
            <Button type="submit" icon={Save} disabled={pending || draft.name.trim().length < 2}>{role ? "Save role" : "Create role"}</Button>
          </div>
        </div>
      )}
    </form>
  );
}
