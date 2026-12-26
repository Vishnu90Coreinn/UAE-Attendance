import { useEffect, useRef, useState } from "react";
import { LoadingState, PageHeader, buttonClass, segmentClass, segmentGroupClass } from "../../ui";
import { RotateCcwKey, UserPlus } from "lucide-react";
import { ApiError } from "../../api/client";
import {
  cancelPasswordChange,
  createUser,
  deleteUser,
  listAssignableRoles,
  listUsers,
  requireAllPasswordChanges,
  requirePasswordChange,
  resetUserPassword,
  updateUser,
  type CreateUserInput,
  type ManagedUser,
} from "../../api/users";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Dialog } from "../../components/Dialog";
import { useAuth } from "../../contexts/AuthContext";
import { can, roleLabel } from "../../permissions";
import { ActionFailure, LoadError, primaryButtonClass, SuccessRegion } from "../workers/WorkersFeedback";
import { AccountFilters, AccountTable, filterAccounts, type AccountFilter } from "./AccountTable";
import { AccountPanel, type AccountActions } from "./AccountPanel";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { RolesPanel } from "./RolesPanel";
import { AddUserDialog, ResetPasswordDialog } from "./UserDialogs";
import type { Role } from "../../api/auth";

const message = (reason: unknown) => reason instanceof ApiError ? reason.message : "Something went wrong. Please try again.";

export function UserPage() {
  const { user: current } = useAuth();
  const [rows, setRows] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [resetUser, setResetUser] = useState<ManagedUser | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ManagedUser | null>(null);
  const [forceTarget, setForceTarget] = useState<ManagedUser | "all" | null>(null);
  const [roleChange, setRoleChange] = useState<{ row: ManagedUser; role: ManagedUser["role"] } | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]> | undefined>();
  const desktop = useIsDesktop();
  const [filter, setFilter] = useState<AccountFilter>("all");
  const [roleFilter, setRoleFilter] = useState("");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  /** Goes up after a change to an account, so its activity is read again. */
  const [version, setVersion] = useState(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const [tab, setTab] = useState<"users" | "roles">("users");
  const [assignable, setAssignable] = useState<Role[]>([]);
  const readOnly = !can(current, "users.manage");
  const managesRoles = can(current, "roles.manage");

  // Read again after the Roles tab, where the list may have changed.
  useEffect(() => {
    if (readOnly || tab !== "users") return;
    let cancelled = false;
    Promise.resolve().then(listAssignableRoles).then(
      (names) => { if (!cancelled) setAssignable(names ?? []); },
      (reason) => { if (!cancelled) setError(message(reason)); },
    );
    return () => { cancelled = true; };
  }, [readOnly, tab, attempt]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    listUsers().then((users) => {
      if (!cancelled) { setRows(users); setLoading(false); }
    }).catch((reason) => {
      if (!cancelled) { setLoadError(message(reason)); setLoading(false); }
    });
    return () => { cancelled = true; };
  }, [attempt]);

  function clearFeedback() { setError(null); setSuccess(null); }
  function reloadOnConflict(reason: unknown) {
    if (reason instanceof ApiError && [403, 404, 409].includes(reason.status)) setAttempt((value) => value + 1);
  }
  async function mutate(run: () => Promise<ManagedUser>, successMessage: string) {
    if (pending) return;
    setPending(true); clearFeedback();
    try {
      const updated = await run();
      if (mounted.current) {
        setRows((existing) => existing.map((row) => row.id === updated.id ? updated : row));
        setSuccess(successMessage);
        setVersion((value) => value + 1);
      }
    } catch (reason) {
      if (mounted.current) { setError(message(reason)); reloadOnConflict(reason); }
    } finally { if (mounted.current) setPending(false); }
  }
  async function add(input: CreateUserInput) {
    if (pending) return;
    setPending(true); setDialogError(null); setFieldErrors(undefined);
    try {
      const created = await createUser(input);
      if (mounted.current) {
        setRows((existing) => [...existing, created].sort((a, b) => a.username.localeCompare(b.username)));
        setAddOpen(false); setSuccess("User created.");
      }
    } catch (reason) {
      if (mounted.current) {
        setDialogError(message(reason));
        if (reason instanceof ApiError) setFieldErrors(reason.fieldErrors);
      }
    } finally { if (mounted.current) setPending(false); }
  }
  async function reset(password: string) {
    if (!resetUser || pending) return;
    setPending(true); setDialogError(null); setFieldErrors(undefined);
    try {
      await resetUserPassword(resetUser.id, password);
      if (mounted.current) {
        // A reset also lifts a lockout.
        setRows((existing) => existing.map((row) => row.id === resetUser.id ? { ...row, lockedUntilUtc: null } : row));
        setResetUser(null); setSuccess("Password reset."); setVersion((value) => value + 1);
      }
    } catch (reason) {
      if (mounted.current) {
        setDialogError(message(reason));
        if (reason instanceof ApiError) setFieldErrors(reason.fieldErrors);
        reloadOnConflict(reason);
      }
    } finally { if (mounted.current) setPending(false); }
  }
  async function remove() {
    if (!deleteTarget || pending) return;
    const id = deleteTarget.id;
    setPending(true); clearFeedback();
    try {
      await deleteUser(id);
      if (mounted.current) { setRows((existing) => existing.filter((row) => row.id !== id)); setSuccess("User deleted."); setDeleteTarget(null); setSelectedId(null); }
    } catch (reason) {
      if (mounted.current) { setError(message(reason)); setDeleteTarget(null); reloadOnConflict(reason); }
    } finally { if (mounted.current) setPending(false); }
  }

  // Forcing a password change is for the Administrator and Managers, whatever else a custom role may manage.
  const canForce = !readOnly && (current?.role === "Administrator" || current?.role === "Manager");
  const unasked = rows.filter((row) => row.id !== current?.id && row.isActive && !row.mustChangePassword).length;
  const accounts = (count: number) => `${count} ${count === 1 ? "account" : "accounts"}`;

  async function force() {
    const target = forceTarget;
    if (!target || pending) return;
    if (target !== "all") {
      await mutate(() => requirePasswordChange(target.id), `${target.username} must set a new password.`);
      if (mounted.current) setForceTarget(null);
      return;
    }
    setPending(true); clearFeedback();
    try {
      const { count } = await requireAllPasswordChanges();
      if (mounted.current) {
        setSuccess(`${accounts(count)} must set a new password.`);
        setAttempt((value) => value + 1);
      }
    } catch (reason) {
      if (mounted.current) { setError(message(reason)); reloadOnConflict(reason); }
    } finally { if (mounted.current) { setPending(false); setForceTarget(null); } }
  }

  const employeeLocked = (row: ManagedUser) => row.role === "Employee" && current?.role !== "Administrator";
  function actionsFor(row: ManagedUser): AccountActions {
    if (readOnly) return {};
    const self = row.id === current?.id;
    // Your own password is changed from the account menu, and an inactive account cannot sign in to change anything.
    const forcible = canForce && !self && (row.isActive || !!row.mustChangePassword);
    return {
      resetPassword: () => { clearFeedback(); setDialogError(null); setFieldErrors(undefined); setResetUser(row); },
      forcePasswordChange: forcible && !row.mustChangePassword ? () => { clearFeedback(); setForceTarget(row); } : undefined,
      cancelPasswordChange: forcible && row.mustChangePassword
        ? () => void mutate(() => cancelPasswordChange(row.id), `${row.username} no longer has to change their password.`) : undefined,
      setActive: self ? undefined
        : (active) => void mutate(() => updateUser(row.id, { role: row.role, active }), active ? "User activated." : "User deactivated."),
      setEmail: (email) => void mutate(() => updateUser(row.id, { role: row.role, active: row.isActive, email }), email ? "Email saved." : "Email removed."),
      // Only the Administrator deletes an Employee login or moves it to another role.
      remove: self || employeeLocked(row) ? undefined : () => { clearFeedback(); setDeleteTarget(row); },
    };
  }
  const offered = assignable.map(roleLabel);
  const offeredText = offered.length > 1 ? `${offered.slice(0, -1).join(", ")} and ${offered[offered.length - 1]}` : offered[0] ?? "other";
  const busy = pending || addOpen || !!resetUser || !!deleteTarget || !!roleChange || !!forceTarget;
  const visible = filterAccounts(rows, filter, roleFilter, query);
  const selected = rows.find((row) => row.id === selectedId) ?? null;
  const panel = selected && <AccountPanel user={selected} roles={assignable} busy={busy} version={version} actions={actionsFor(selected)}
    roleDisabled={selected.id === current?.id || readOnly || employeeLocked(selected)}
    onRole={(role) => { clearFeedback(); setRoleChange({ row: selected, role }); }} />;
  const feedback = <><SuccessRegion message={success} />{error && <ActionFailure message={error} />}</>;
  const panelOpen = !!selected && tab === "users";
  return (
    <section className="min-w-0 space-y-4">
      <PageHeader
        title="User Manager"
        description={readOnly ? "Accounts and their roles, for viewing only." : current?.role === "Administrator" ? "Manage access roles and account status." : `Manage ${offeredText} accounts.`}
        actions={
          readOnly || tab !== "users" ? undefined : <>
            {canForce && <button type="button" disabled={busy || loading || unasked === 0} className={`${buttonClass("secondary")} disabled:opacity-60 max-md:w-full`}
              onClick={() => { clearFeedback(); setForceTarget("all"); }}>
              <RotateCcwKey aria-hidden="true" size={16} />Force password change for all
            </button>}
            <button type="button" disabled={busy || assignable.length === 0} className={`${primaryButtonClass} disabled:opacity-60 ${canForce ? "max-md:w-full" : ""}`}
              onClick={() => { clearFeedback(); setDialogError(null); setFieldErrors(undefined); setAddOpen(true); }}>
              <UserPlus aria-hidden="true" size={16} />Add User
            </button>
          </>
        }
      />
      {managesRoles && (
        <div className={segmentGroupClass} role="group" aria-label="User Manager view">
          {(["users", "roles"] as const).map((value) => (
            <button key={value} type="button" aria-pressed={tab === value} className={segmentClass(tab === value)}
              onClick={() => { clearFeedback(); setTab(value); }}>{value === "users" ? "Users" : "Roles"}</button>
          ))}
        </div>
      )}
      {tab === "roles" ? <RolesPanel /> : <>
      {!panelOpen && feedback}
      {loading ? <LoadingState label="Loading users..." />
        : loadError ? <LoadError message={loadError} onRetry={() => setAttempt((value) => value + 1)} />
        : rows.length === 0 ? <p className="rounded-lg border bg-white p-8 text-center text-ink-600">No users found.</p>
        : <>
          <AccountFilters users={rows} query={query} role={roleFilter} filter={filter} onQuery={setQuery} onRole={setRoleFilter} onFilter={setFilter} />
          {visible.length > 0 ? <AccountTable users={visible} currentId={current?.id} onOpen={(row) => { clearFeedback(); setSelectedId(row.id); }} />
            : <div className="rounded-card border border-line bg-white px-4 py-8 text-center text-sm text-ink-600 shadow-card">
              <p>No accounts match your search or filter.</p>
              <button type="button" className={`${buttonClass("secondary")} mt-3`} onClick={() => { setFilter("all"); setRoleFilter(""); setQuery(""); }}>Show all accounts</button>
            </div>}
          {panelOpen && (
            <Dialog open framed title={selected.username} variant={desktop ? "drawer" : "sheet"} onClose={() => { clearFeedback(); setSelectedId(null); }}>
              {feedback}{panel}
            </Dialog>
          )}
        </>}
      {addOpen && <AddUserDialog open roles={assignable} pending={pending} error={dialogError} fieldErrors={fieldErrors} onSubmit={(input) => void add(input)} onClose={() => setAddOpen(false)} />}
      {!!resetUser && <ResetPasswordDialog user={resetUser} pending={pending} error={dialogError} fieldErrors={fieldErrors} onSubmit={(password) => void reset(password)} onClose={() => setResetUser(null)} />}
      <ConfirmDialog open={!!forceTarget} title="Force password change"
        message={!forceTarget ? "" : forceTarget === "all"
          ? `Make ${accounts(unasked)} set a new password? Until they do, they can use nothing else, including anyone signed in now. Your own account is not included.`
          : `Make ${forceTarget.username} set a new password? Until they do, they can use nothing else, even if signed in now.`}
        confirmLabel="Force change" confirmIcon={RotateCcwKey} tone="primary" pending={pending}
        onConfirm={() => void force()} onCancel={() => setForceTarget(null)} />
      <ConfirmDialog open={!!roleChange} title="Change role"
        message={roleChange ? `Change ${roleChange.row.username} from ${roleLabel(roleChange.row.role)} to ${roleLabel(roleChange.role)}? Their access changes at once.` : ""}
        confirmLabel="Change role" confirmIcon={undefined} pending={pending}
        onConfirm={() => { const change = roleChange; setRoleChange(null); if (change) void mutate(() => updateUser(change.row.id, { role: change.role, active: change.row.isActive }), "User role updated."); }}
        onCancel={() => setRoleChange(null)} />
      </>}
      <ConfirmDialog open={!!deleteTarget} title="Delete user" message={deleteTarget ? `Delete ${deleteTarget.username} permanently? This cannot be undone.` : ""}
        confirmLabel="Delete" pending={pending} onConfirm={() => void remove()} onCancel={() => setDeleteTarget(null)} />
    </section>
  );
}
