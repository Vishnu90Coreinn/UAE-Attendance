import { useMemo, useState } from "react";
import { ArrowLeft, ChevronDown, Copy, Info, Lock, Save, Smartphone, Trash2, Undo2, Wallet } from "lucide-react";
import type { PermissionInfo, RoleDetail, SaveRoleInput } from "../../api/roles";
import { NAV_GROUPS, NAV_ICONS } from "../../components/navIcons";
import { NAV_ITEMS } from "../../components/navItems";
import { UnsavedChangesGuard } from "../../components/UnsavedChangesGuard";
import { roleLabel } from "../../permissions";
import { Button, Card, Input, Select, cx } from "../../ui";
import { PageAccessRow, checkClass } from "./PageAccessRow";
import { PAY_KEY, byPage, levelOf, levelsFor, setLevel, tick, untick, withoutDeniedSalaryAccess, type Catalogue, type Level } from "./roleEditing";

interface Props {
  /** The stored role, or null while a new one is being written. */
  role: RoleDetail | null;
  /** Where a new role starts from. */
  start: SaveRoleInput;
  /** Roles a new one can be started from. */
  templates: readonly RoleDetail[];
  catalogue: readonly PermissionInfo[];
  /** The signed-in user. Anyone but the Administrator changes only what they hold themselves. */
  isAdministrator: boolean;
  own: ReadonlySet<string>;
  pending: boolean;
  errors?: Record<string, string[]>;
  onSave: (input: SaveRoleInput) => void;
  onCopy: () => void;
  onDelete: () => void;
  /** Phones show one role at a time. */
  onBack: () => void;
  onDirty: (dirty: boolean) => void;
}

const PAGE_NAMES = new Map(NAV_ITEMS.map((item) => [item.key, item.label]));

export function RoleEditor({ role, start: originalStart, templates, catalogue, isAdministrator, own, pending, errors, onSave, onCopy, onDelete, onBack, onDirty }: Props) {
  const byKey: Catalogue = useMemo(() => new Map(catalogue.map((p) => [p.key, p])), [catalogue]);
  const start = useMemo(() => ({ ...originalStart, permissions: [...withoutDeniedSalaryAccess(new Set(originalStart.permissions), byKey)] }), [originalStart, byKey]);
  const [draft, setDraft] = useState<SaveRoleInput>(start);
  const [from, setFrom] = useState("");
  /** Pages that changed along with the last choice, because they depend on it. */
  const [alsoChanged, setAlsoChanged] = useState<{ on: string[]; off: string[] }>({ on: [], off: [] });
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set(["Finance"]));
  const pages = useMemo(() => byPage(catalogue), [catalogue]);
  const held = useMemo(() => new Set(draft.permissions), [draft.permissions]);
  const before = useMemo(() => new Set(start.permissions), [start.permissions]);
  const locked = !!role && !role.canEdit;
  const mayChange = (key: string) => isAdministrator || (own.has(key) && key !== "roles.manage");
  const builtIn = role?.isBuiltIn ?? false;
  const disabled = pending || locked;

  const differs = (page: readonly PermissionInfo[], a: ReadonlySet<string>, b: ReadonlySet<string>) => page.some((p) => a.has(p.key) !== b.has(p.key));
  const changedPages = [...pages.values()].filter((page) => differs(page, held, before)).length;
  const payChanged = held.has(PAY_KEY) !== before.has(PAY_KEY);
  // Self-service eligibility belongs to each account, not to a permission key. A role must still be able to hide those pages.
  const selfService = new Set(NAV_ITEMS.filter((item) => !item.permissions && !item.notForRoles?.includes(draft.name)).map((item) => item.key));
  const openable = NAV_GROUPS.flatMap((group) => group.keys).filter((key) => selfService.has(key) || (pages.has(key) && levelOf(held, pages.get(key)!) !== "none"));
  const hidden = new Set(draft.hiddenOnPhone);
  const phoneChanged = draft.hiddenOnPhone.length !== start.hiddenOnPhone.length || draft.hiddenOnPhone.some((key) => !start.hiddenOnPhone.includes(key));
  const dirty = !locked && (!role || changedPages > 0 || payChanged || phoneChanged || draft.name !== start.name || draft.description !== start.description
    || draft.isReadOnly !== start.isReadOnly || draft.assignableByUserManagers !== start.assignableByUserManagers);

  function change(next: SaveRoleInput) {
    setDraft(next);
    onDirty(true);
  }

  /** Applies a choice made on one page and says which other pages moved with it. */
  function setKeys(chosen: Set<string>, madeOn: string) {
    // What this user may not change stays, with whatever it needs.
    const next = tick(chosen, [...held].filter((key) => !mayChange(key)), byKey);
    const moved = [...pages].filter(([page, items]) => page !== madeOn && differs(items, next, held));
    const names = (gained: boolean) => moved
      .filter(([, items]) => items.some((p) => next.has(p.key) !== held.has(p.key) && next.has(p.key) === gained))
      .map(([page]) => PAGE_NAMES.get(page) ?? page);
    const payOn = madeOn !== PAY_KEY && next.has(PAY_KEY) && !held.has(PAY_KEY) ? ["Salaries and bank details"] : [];
    setAlsoChanged({ on: [...names(true), ...payOn], off: names(false) });
    change({ ...draft, permissions: [...next].sort() });
  }

  function startFrom(id: string) {
    setFrom(id);
    const template = templates.find((t) => String(t.id) === id);
    setAlsoChanged({ on: [], off: [] });
    change({
      ...draft, isReadOnly: template?.isReadOnly ?? false, permissions: [...withoutDeniedSalaryAccess(new Set((template?.permissions ?? []).filter((k) => byKey.has(k) && mayChange(k))), byKey)],
      hiddenOnPhone: template?.hiddenOnPhone ?? [],
    });
  }

  /** Every page of a menu group at once. */
  function setGroup(keys: readonly string[], level: Exclude<Level, "custom">) {
    let next: Set<string> = new Set(held);
    for (const page of keys) {
      const items = pages.get(page)!;
      const offered = levelsFor(items, draft.isReadOnly);
      next = setLevel(next, items.filter((p) => mayChange(p.key)), offered.includes(level) ? level : offered[offered.length - 1], byKey);
    }
    setKeys(next, "");
  }

  const groups = NAV_GROUPS.map((group) => ({ label: group.label, keys: group.keys.filter((key) => pages.has(key)) })).filter((group) => group.keys.length > 0);

  return (
    <form className="min-w-0 space-y-4" aria-label={role ? `Role ${roleLabel(role.name)}` : "New role"}
      onSubmit={(event) => { event.preventDefault(); onSave({ ...draft, hiddenOnPhone: draft.hiddenOnPhone.filter((key) => PAGE_NAMES.has(key)) }); }}>
      <UnsavedChangesGuard dirty={dirty} pending={pending} subject="role changes" />
      <Button variant="ghost" size="sm" icon={ArrowLeft} className="lg:hidden" onClick={onBack}>All roles</Button>

      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-lg font-semibold text-ink-900">{role ? roleLabel(role.name) : "New role"}</h3>
          {role && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" icon={Copy} disabled={pending} onClick={onCopy}>Copy</Button>
              {!builtIn && !locked && <Button variant="secondary" size="sm" icon={Trash2} disabled={pending} onClick={onDelete}>Delete</Button>}
            </div>
          )}
        </div>
        {locked && (
          <p className="flex items-start gap-2 rounded-lg bg-ink-50 px-3 py-2 text-sm text-ink-700">
            <Lock aria-hidden="true" size={16} className="mt-0.5 shrink-0" />
            {role!.name === "Administrator" ? "The Administrator can always do everything. This cannot be changed."
              : role!.isLocked ? "This role covers only a person's own attendance, leave and letters. It cannot be changed."
                : "Only the Administrator can change this role. You can copy it to make your own."}
          </p>
        )}
        {!locked && (
          <div className="grid gap-4 md:grid-cols-2">
            <Input label="Role name" value={builtIn ? roleLabel(draft.name) : draft.name} maxLength={50} required disabled={pending || builtIn}
              error={errors?.name?.[0]} placeholder="For example, Billing clerk"
              onChange={(e) => change({ ...draft, name: e.target.value })} />
            <Input label="What is this role for?" value={draft.description} maxLength={200} disabled={pending}
              onChange={(e) => change({ ...draft, description: e.target.value })} />
            {!role && (
              <Select label="Start from" value={from} disabled={pending} onChange={(e) => startFrom(e.target.value)}>
                <option value="">Nothing ticked</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{`The same access as ${roleLabel(t.name)}`}</option>)}
              </Select>
            )}
          </div>
        )}
        {!locked && !isAdministrator && (
          <p className="text-sm text-ink-600">You can add or remove only what you can do yourself. Anything greyed out stays as it is.</p>
        )}
        {errors?.permissions && <p role="alert" className="text-sm text-danger">{errors.permissions[0]}</p>}
      </Card>

      {!locked && (
        <>
          <Card className="p-4">
            <label className="flex items-start gap-3">
              <input type="checkbox" className={checkClass} checked={held.has(PAY_KEY)} disabled={disabled || !mayChange(PAY_KEY)}
                onChange={(e) => setKeys(e.target.checked ? tick(held, [PAY_KEY], byKey) : untick(held, [PAY_KEY], byKey), PAY_KEY)} />
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-semibold text-ink-900">Can see salaries and bank details</span>
                <span className="text-ink-600">Rates, daily pay, payroll reports, bank accounts and card numbers. Payroll access needs this permission.</span>
              </span>
              <Wallet aria-hidden="true" size={18} className="shrink-0 text-ink-400" />
            </label>
          </Card>

          <div role="status" aria-live="polite">
            {(alsoChanged.on.length > 0 || alsoChanged.off.length > 0) && (
              <p className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
                <Info aria-hidden="true" size={16} className="mt-0.5 shrink-0" />
                <span>
                  {alsoChanged.on.length > 0 && `Also turned on, because they are needed: ${alsoChanged.on.join(", ")}. `}
                  {alsoChanged.off.length > 0 && `Also reduced, because they depend on it: ${alsoChanged.off.join(", ")}.`}
                </span>
              </p>
            )}
          </div>

          {groups.map((group) => {
            const open = !closed.has(group.label);
            const used = group.keys.filter((key) => levelOf(held, pages.get(key)!) !== "none").length;
            return (
              <Card key={group.label} className="overflow-hidden">
                <div className={cx("flex flex-wrap items-center gap-2 bg-ink-50 px-4 py-1.5", open && "border-b border-line")}>
                  <button type="button" aria-expanded={open}
                    onClick={() => setClosed((c) => { const next = new Set(c); if (!next.delete(group.label)) next.add(group.label); return next; })}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600">
                    <ChevronDown aria-hidden="true" size={16} className={cx("shrink-0 text-ink-500 transition-transform duration-150", !open && "-rotate-90")} />
                    <span className="min-w-0">
                    <span className="mr-2 text-sm font-semibold text-ink-900">{group.label}</span>
                    <span className="inline-block whitespace-nowrap text-[13px] text-ink-600">
                      {used === 0 ? "No access" : group.keys.length === 1 ? "Has access" : `${used} of ${group.keys.length} pages`}
                    </span>
                    </span>
                  </button>
                  {group.keys.length > 1 && (
                    <select aria-label={`Set all ${group.label} pages`} value="" disabled={disabled}
                      onChange={(e) => e.target.value && setGroup(group.keys, e.target.value as Exclude<Level, "custom">)}
                      className="select-control min-h-11 rounded-lg border border-ink-300 bg-white pl-3 pr-8 text-sm font-medium text-ink-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 md:min-h-9">
                      <option value="">Set all…</option>
                      <option value="none">No access</option>
                      <option value="view">View</option>
                      {!draft.isReadOnly && <option value="full">Full</option>}
                    </select>
                  )}
                </div>
                {open && (
                  <ul className="divide-y divide-line">
                    {group.keys.map((key) => (
                      <PageAccessRow key={key} name={PAGE_NAMES.get(key) ?? key} icon={NAV_ICONS[key]} permissions={pages.get(key)!} held={held}
                        catalogue={byKey} readOnly={draft.isReadOnly} disabled={disabled} mayChange={mayChange} changed={!!role && differs(pages.get(key)!, held, before)}
                        onChange={(next) => setKeys(next, key)} />
                    ))}
                  </ul>
                )}
              </Card>
            );
          })}

          <Card className="p-4">
            <fieldset disabled={disabled}>
              <legend className="float-left flex w-full items-center gap-2 text-sm font-semibold text-ink-900">
                <Smartphone aria-hidden="true" size={18} className="text-ink-500" />On phones
              </legend>
              <p className="clear-both pt-1 text-sm text-ink-600">
                Untick a page to leave it out on phones. This tidies the phone's menu; to stop someone using a page at all, choose No access above.
              </p>
              <p className="mt-1 text-sm text-ink-600">My work pages appear only for eligible accounts. My Expenses also needs expense submission enabled for the person.</p>
              {openable.length === 0 ? (
                <p className="mt-2 text-sm text-ink-600">Give this role access to a page first.</p>
              ) : (
                <ul className="mt-2 grid gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
                  {openable.map((key) => {
                    const Icon = NAV_ICONS[key];
                    return (
                      <li key={key}>
                        <label className="flex min-h-11 items-center gap-3 text-sm text-ink-800 md:min-h-9">
                          <input type="checkbox" className={checkClass} checked={!hidden.has(key)}
                            onChange={(e) => change({ ...draft, hiddenOnPhone: e.target.checked ? draft.hiddenOnPhone.filter((k) => k !== key) : [...draft.hiddenOnPhone, key] })} />
                          <Icon aria-hidden="true" size={16} className="shrink-0 text-ink-500" />
                          <span className={cx("min-w-0 flex-1", hidden.has(key) && "text-ink-500")}>{PAGE_NAMES.get(key) ?? key}</span>
                          {hidden.has(key) && <span className="text-xs text-ink-600">Hidden</span>}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </fieldset>
          </Card>

          <details className="rounded-card border border-line bg-white px-4 shadow-card">
            <summary className="flex min-h-12 cursor-pointer items-center text-sm font-semibold text-ink-900">More options</summary>
            <fieldset className="space-y-2 pb-4" disabled={disabled}>
              <legend className="sr-only">More options</legend>
              <label className="flex min-h-11 items-start gap-3 text-sm text-ink-800">
                <input type="checkbox" className={checkClass} checked={draft.isReadOnly} disabled={!isAdministrator && builtIn}
                  onChange={(e) => change({
                    ...draft, isReadOnly: e.target.checked,
                    permissions: e.target.checked ? draft.permissions.filter((k) => byKey.get(k)?.onlyReads) : draft.permissions,
                  })} />
                <span><span className="font-semibold">Read only</span><span className="block text-ink-600">Can look and download, never save anything.</span></span>
              </label>
              {isAdministrator && draft.name !== "Manager" && <label className="flex min-h-11 items-start gap-3 text-sm text-ink-800">
                <input type="checkbox" className={checkClass} checked={draft.assignableByUserManagers}
                  onChange={(e) => change({ ...draft, assignableByUserManagers: e.target.checked })} />
                <span><span className="font-semibold">Managers can give and change this role</span><span className="block text-ink-600">Otherwise only the Administrator can.</span></span>
              </label>}
            </fieldset>
          </details>
        </>
      )}

      {dirty && (
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-end gap-2 rounded-card border border-line bg-white/95 px-4 py-3 shadow-pop backdrop-blur max-md:bottom-20">
          {role && (
            <p className="mr-auto text-sm text-ink-700">
              {changedPages > 0 ? `${changedPages} ${changedPages === 1 ? "page" : "pages"} changed` : phoneChanged ? "Phone menu changed" : "Unsaved changes"}
              {role.userCount > 0 && ` · applies to ${role.userCount} ${role.userCount === 1 ? "person" : "people"}`}
            </p>
          )}
          {role && <Button variant="secondary" icon={Undo2} disabled={pending} onClick={() => { setDraft(start); setAlsoChanged({ on: [], off: [] }); onDirty(false); }}>Discard</Button>}
          <Button type="submit" icon={Save} disabled={pending || draft.name.trim().length < 2}>{role ? "Save changes" : "Create role"}</Button>
        </div>
      )}
    </form>
  );
}
