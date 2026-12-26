import { Search } from "lucide-react";
import type { ManagedUser } from "../../api/users";
import { roleLabel } from "../../permissions";
import { StatusBadge, Table, TableScroll, THead, Th, TRow, Td, buttonClass, cx, inputClass } from "../../ui";
import { isQuiet, lastSignInText, QUIET_DAYS, statusOf } from "./accountText";

export type AccountFilter = "all" | "active" | "inactive" | "due" | "locked" | "quiet";

const FILTERS: readonly { key: AccountFilter; label: string; match: (user: ManagedUser) => boolean }[] = [
  { key: "all", label: "All statuses", match: () => true },
  { key: "active", label: "Active", match: (user) => user.isActive },
  { key: "inactive", label: "Inactive", match: (user) => !user.isActive },
  { key: "due", label: "Password change due", match: (user) => !!user.mustChangePassword },
  { key: "locked", label: "Locked out", match: (user) => !!user.lockedUntilUtc },
  { key: "quiet", label: `Not signed in for ${QUIET_DAYS} days`, match: (user) => isQuiet(user) },
];

export function filterAccounts(users: ManagedUser[], filter: AccountFilter, role: string, query: string): ManagedUser[] {
  const match = FILTERS.find((item) => item.key === filter)!.match;
  const words = query.trim().toLocaleLowerCase();
  return users.filter((user) => match(user) && (!role || user.role === role)
    && (!words || `${user.username} ${user.email ?? ""} ${roleLabel(user.role)}`.toLocaleLowerCase().includes(words)));
}

/** Search, role and status, laid out like the filter bar on the other list screens. */
export function AccountFilters({ users, query, role, filter, onQuery, onRole, onFilter }: {
  users: ManagedUser[];
  query: string;
  role: string;
  filter: AccountFilter;
  onQuery: (query: string) => void;
  onRole: (role: string) => void;
  onFilter: (filter: AccountFilter) => void;
}) {
  const roles = [...new Set(users.map((user) => user.role))].sort((a, b) => roleLabel(a).localeCompare(roleLabel(b)));
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-white p-3 shadow-card">
      <div className="relative min-w-0 flex-1 basis-64">
        <Search aria-hidden="true" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
        <input type="search" aria-label="Search accounts" placeholder="Search by username, email or role" autoComplete="off" value={query}
          onChange={(event) => onQuery(event.target.value)} className={cx(inputClass, "w-full !border-transparent !bg-ink-100 pl-9")} />
      </div>
      <div className="max-sm:w-full sm:w-44">
        <select aria-label="Role" value={role} onChange={(event) => onRole(event.target.value)} className={cx(inputClass, "w-full")}>
        <option value="">All roles</option>
        {roles.map((name) => <option key={name} value={name}>{roleLabel(name)}</option>)}
        </select>
      </div>
      <div className="max-sm:w-full sm:w-60">
        <select aria-label="Status" value={filter} onChange={(event) => onFilter(event.target.value as AccountFilter)} className={cx(inputClass, "w-full")}>
        {FILTERS.map(({ key, label, match }) => <option key={key} value={key}>{key === "all" ? label : `${label} (${users.filter(match).length})`}</option>)}
        </select>
      </div>
    </div>
  );
}

export function AccountTable({ users, currentId, onOpen }: {
  users: ManagedUser[];
  currentId: number | undefined;
  onOpen: (user: ManagedUser) => void;
}) {
  return (
    <div className="overflow-hidden rounded-card border border-line bg-white shadow-card">
      <TableScroll>
        <Table aria-label="Accounts">
          <THead>
            <tr>
              <Th>Username</Th>
              <Th className="max-md:hidden">Role</Th>
              <Th className="max-md:hidden">Status</Th>
              <Th className="max-md:hidden">Last sign-in</Th>
              <Th align="right"><span className="sr-only">Actions</span></Th>
            </tr>
          </THead>
          <tbody>
            {users.map((user) => {
              const status = statusOf(user);
              const badge = <StatusBadge tone={status.tone}>{status.label}</StatusBadge>;
              return (
                <TRow key={user.id}>
                  <Td className="break-words font-medium text-ink-900">
                    {user.username}{user.id === currentId && <span className="ml-2 text-xs font-normal text-ink-500">You</span>}
                    {user.email && <span className="block break-all text-xs font-normal text-ink-500">{user.email}</span>}
                    {/* On a phone the other columns sit under the name. */}
                    <span className="mt-1 flex flex-wrap items-center gap-2 text-xs font-normal text-ink-600 md:hidden">{roleLabel(user.role)}{badge}</span>
                  </Td>
                  <Td className="max-md:hidden">{roleLabel(user.role)}</Td>
                  <Td className="max-md:hidden">{badge}</Td>
                  <Td className="max-md:hidden">{lastSignInText(user)}</Td>
                  <Td className="text-right">
                    <button type="button" aria-label={`Manage ${user.username}`} onClick={() => onOpen(user)} className={buttonClass("secondary")}>Manage</button>
                  </Td>
                </TRow>
              );
            })}
          </tbody>
        </Table>
      </TableScroll>
    </div>
  );
}
