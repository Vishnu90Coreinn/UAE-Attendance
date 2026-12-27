import { useEffect, useState, type FormEvent } from "react";
import { KeyRound, Lock, Mail, RotateCcwKey, ShieldCheck, Trash2, UserCheck, UserX } from "lucide-react";
import type { Role } from "../../api/auth";
import { getUserActivity, type ManagedUser, type UserActivity } from "../../api/users";
import { roleLabel } from "../../permissions";
import { buttonClass, controlClass, cx } from "../../ui";
import { TextField } from "../../components/TextField";
import { activityText, clock, date, signInText, when } from "./accountText";

/** What the signed-in user may do with one account; a missing entry means the action is not offered. */
export interface AccountActions {
  resetPassword?: () => void;
  forcePasswordChange?: () => void;
  cancelPasswordChange?: () => void;
  setActive?: (active: boolean) => void;
  remove?: () => void;
  setEmail?: (email: string) => void;
}

export function AccountPanel({ user, roles, roleDisabled, busy, actions, version, onRole }: {
  user: ManagedUser;
  roles: readonly Role[];
  roleDisabled: boolean;
  busy: boolean;
  actions: AccountActions;
  /** Goes up after a change, so the activity is read again. */
  version: number;
  onRole: (role: Role) => void;
}) {
  const [activity, setActivity] = useState<{ id: number; rows: UserActivity[] | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    getUserActivity(user.id).then(
      (rows) => { if (!cancelled) setActivity({ id: user.id, rows: rows ?? [] }); },
      () => { if (!cancelled) setActivity({ id: user.id, rows: null }); },
    );
    return () => { cancelled = true; };
  }, [user.id, version]);
  const [email, setEmail] = useState(user.email ?? "");
  useEffect(() => setEmail(user.email ?? ""), [user.id, user.email]);
  function saveEmail(event: FormEvent) {
    event.preventDefault();
    actions.setEmail?.(email.trim());
  }
  const shown = activity?.id === user.id ? activity : null;
  const button = cx(buttonClass("secondary"), "w-full");

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-600">{signInText(user)}<br />Added {date(user.createdUtc)}</p>
      {user.lockedUntilUtc && (
        <p className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <Lock aria-hidden="true" size={16} className="mt-0.5 shrink-0" />
          Locked until {clock(user.lockedUntilUtc)} after too many wrong passwords.{actions.resetPassword && " Resetting the password unlocks it."}
        </p>
      )}
      {actions.setEmail ? (
        <form onSubmit={saveEmail} className="space-y-2">
          <TextField label="Email (optional)" type="email" value={email} maxLength={120} disabled={busy} autoComplete="off"
            hint="Used to sign in. After it is added, the username works one more time." onChange={(event) => setEmail(event.target.value)} />
          {email.trim() !== (user.email ?? "") && <button type="submit" disabled={busy} className={button}><Mail aria-hidden="true" size={16} />Save email</button>}
        </form>
      ) : user.email && <p className="break-all text-sm text-ink-600">{user.email}</p>}
      <div>
        <label className="block text-sm font-medium text-ink-800">Role
          <select aria-label={`Role for ${user.username}`} value={user.role} disabled={roleDisabled || busy}
            onChange={(event) => onRole(event.target.value)} className={cx(controlClass(), "w-full")}>
            {(roles.includes(user.role) ? roles : [user.role, ...roles]).map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}
          </select>
        </label>
        {user.roleDescription && <p className="mt-1 text-sm text-ink-600">{user.roleDescription}</p>}
      </div>
      {Object.values(actions).some(Boolean) && (
        <div className="grid gap-2">
          {actions.resetPassword && <button type="button" disabled={busy} onClick={actions.resetPassword} className={button}><KeyRound aria-hidden="true" size={16} />Reset password</button>}
          {actions.forcePasswordChange && <button type="button" disabled={busy} onClick={actions.forcePasswordChange} className={button}><RotateCcwKey aria-hidden="true" size={16} />Force password change</button>}
          {actions.cancelPasswordChange && <button type="button" disabled={busy} onClick={actions.cancelPasswordChange} className={button}><ShieldCheck aria-hidden="true" size={16} />Cancel password change</button>}
          {actions.setActive && <button type="button" disabled={busy} onClick={() => actions.setActive!(!user.isActive)} className={button}>
            {user.isActive ? <UserX aria-hidden="true" size={16} /> : <UserCheck aria-hidden="true" size={16} />}{user.isActive ? "Deactivate" : "Activate"}
          </button>}
          {actions.remove && <button type="button" disabled={busy} onClick={actions.remove} className={cx(button, "text-danger")}><Trash2 aria-hidden="true" size={16} />Delete account</button>}
        </div>
      )}
      <div className="border-t border-line pt-3">
        <h3 className="text-sm font-medium text-ink-800">Recent activity</h3>
        {!shown ? <p className="mt-2 text-sm text-ink-600">Loading...</p>
          : shown.rows === null ? <p className="mt-2 text-sm text-ink-600">Activity could not be loaded.</p>
          : shown.rows.length === 0 ? <p className="mt-2 text-sm text-ink-600">Nothing recorded yet.</p>
          : <ol className="mt-2 space-y-2">{shown.rows.map((entry, i) => (
            <li key={i} className="text-sm text-ink-800">{activityText(entry, user.username)}<span className="block text-xs text-ink-600">{when(entry.atUtc)}</span></li>
          ))}</ol>}
      </div>
    </div>
  );
}
