import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { ApiError } from "../../api/client";
import { createRole, deleteRole, getPermissionCatalogue, listRoles, updateRole, type PermissionInfo, type RoleDetail, type SaveRoleInput } from "../../api/roles";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { roleLabel } from "../../permissions";
import { Button, Card, LoadingState, cx, notify } from "../../ui";
import { LoadError } from "../workers/WorkersFeedback";
import { RoleEditor } from "./RoleEditor";

const message = (reason: unknown) => reason instanceof ApiError ? reason.message : "Something went wrong. Please try again.";

type Selection = { kind: "none" } | { kind: "role"; id: number } | { kind: "new"; start: SaveRoleInput };

const blank: SaveRoleInput = { name: "", description: "", isReadOnly: false, assignableByUserManagers: false, permissions: [] };

const inputOf = (role: RoleDetail): SaveRoleInput => ({
  name: role.name, description: role.description, isReadOnly: role.isReadOnly,
  assignableByUserManagers: role.assignableByUserManagers, permissions: role.permissions,
});

/** The roles and what each may do. Only the Administrator sees this. */
export function RolesPanel() {
  const [roles, setRoles] = useState<RoleDetail[]>([]);
  const [catalogue, setCatalogue] = useState<PermissionInfo[]>([]);
  const [status, setStatus] = useState<{ loading: boolean; error: string | null }>({ loading: true, error: null });
  const [attempt, setAttempt] = useState(0);
  const [selection, setSelection] = useState<Selection>({ kind: "none" });
  /** Goes up after a save or discard, so the editor starts again from what is stored. */
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>();
  const [dirty, setDirty] = useState(false);
  const [leavingFor, setLeavingFor] = useState<Selection | null>(null);
  const [deleting, setDeleting] = useState<RoleDetail | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus({ loading: true, error: null });
    Promise.all([listRoles(), getPermissionCatalogue()]).then(([found, keys]) => {
      if (cancelled) return;
      setRoles(found);
      setCatalogue(keys);
      setStatus({ loading: false, error: null });
    }).catch((reason) => {
      if (!cancelled) setStatus({ loading: false, error: message(reason) });
    });
    return () => { cancelled = true; };
  }, [attempt]);

  const selected = selection.kind === "role" ? roles.find((r) => r.id === selection.id) ?? null : null;

  function open(next: Selection) {
    setSelection(next);
    setErrors(undefined);
    setDirty(false);
    setRevision((v) => v + 1);
  }
  const go = (next: Selection) => (dirty ? setLeavingFor(next) : open(next));

  async function save(input: SaveRoleInput) {
    if (pending) return;
    setPending(true);
    setErrors(undefined);
    try {
      const saved = selected ? await updateRole(selected.id, input) : await createRole(input);
      setRoles(await listRoles());
      open({ kind: "role", id: saved.id });
      notify.success(selected ? `${roleLabel(saved.name)} saved. The change applies at once.` : `${saved.name} created.`);
    } catch (reason) {
      if (reason instanceof ApiError && reason.fieldErrors) setErrors(reason.fieldErrors);
      notify.error(message(reason));
    } finally { setPending(false); }
  }

  async function remove() {
    if (!deleting || pending) return;
    setPending(true);
    try {
      await deleteRole(deleting.id);
      setRoles((existing) => existing.filter((r) => r.id !== deleting.id));
      notify.success(`${deleting.name} deleted.`);
      open({ kind: "none" });
    } catch (reason) {
      notify.error(message(reason));
    } finally {
      setPending(false);
      setDeleting(null);
    }
  }

  if (status.loading) return <LoadingState label="Loading roles..." />;
  if (status.error) return <LoadError message={status.error} onRetry={() => setAttempt((v) => v + 1)} />;

  const total = catalogue.length;
  const editing = selection.kind !== "none" && (selection.kind === "new" || !!selected);
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <div className={cx("space-y-3", editing && "max-lg:hidden")}>
        <Button icon={Plus} className="w-full" onClick={() => go({ kind: "new", start: blank })}>New role</Button>
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line" aria-label="Roles">
            {roles.map((role) => {
              const current = selected?.id === role.id;
              // The Administrator's list includes managing roles, which is not one of the keys on offer.
              const held = Math.min(role.permissions.length, total);
              const tags = [role.isLocked ? "Locked" : role.isBuiltIn ? "Built-in" : null, role.isReadOnly ? "Read only" : null].filter(Boolean).join(" · ");
              return (
                <li key={role.id}>
                  <button type="button" aria-current={current ? "true" : undefined} onClick={() => go({ kind: "role", id: role.id })}
                    className={cx("block w-full px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600",
                      current ? "bg-brand-50" : "hover:bg-ink-50")}>
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 truncate text-sm font-semibold text-ink-900">{roleLabel(role.name)}</span>
                      <span className="shrink-0 text-xs tabular-nums text-ink-600">{role.userCount} {role.userCount === 1 ? "account" : "accounts"}</span>
                    </span>
                    {/* How much of the app the role reaches, said in words beside the bar. */}
                    <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-ink-100">
                      <span className="block h-full rounded-full bg-brand-600" style={{ width: `${total ? (held / total) * 100 : 0}%` }} />
                    </span>
                    <span className="mt-1 flex justify-between gap-2 text-xs text-ink-600">
                      <span className="tabular-nums">{held} of {total}</span>
                      {tags && <span>{tags}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      {editing ? (
        <RoleEditor
          key={`${selected?.id ?? "new"}-${revision}`}
          role={selected}
          start={selected ? inputOf(selected) : (selection as Extract<Selection, { kind: "new" }>).start}
          catalogue={catalogue}
          pending={pending}
          errors={errors}
          onDirty={setDirty}
          onSave={(input) => void save(input)}
          onCopy={() => selected && go({
            kind: "new",
            start: {
              ...inputOf(selected), name: `${roleLabel(selected.name)} copy`.slice(0, 50), assignableByUserManagers: false,
              // Only keys on offer: a copy of the Administrator leaves managing roles behind.
              permissions: selected.permissions.filter((k) => catalogue.some((p) => p.key === k)),
            },
          })}
          onDelete={() => selected && setDeleting(selected)}
          onBack={() => go({ kind: "none" })}
        />
      ) : (
        <p className="rounded-card border border-dashed border-ink-300 p-8 text-center text-sm text-ink-600 max-lg:hidden">
          Choose a role to see what it can do, or create a new one.
        </p>
      )}

      <ConfirmDialog open={!!leavingFor} title="Discard unsaved changes?" message="Your role changes have not been saved."
        confirmLabel="Discard changes" onCancel={() => setLeavingFor(null)}
        onConfirm={() => { const next = leavingFor; setLeavingFor(null); if (next) open(next); }} />
      <ConfirmDialog open={!!deleting} title="Delete role" pending={pending}
        message={deleting ? `Delete the role ${deleting.name}? This cannot be undone.` : ""}
        confirmLabel="Delete" onCancel={() => setDeleting(null)} onConfirm={() => void remove()} />
    </div>
  );
}
