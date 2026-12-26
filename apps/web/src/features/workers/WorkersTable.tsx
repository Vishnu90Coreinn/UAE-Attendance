import {
  KeyRound,
  Pencil,
  Printer,
  Trash2,
  UserCheck,
  UserX,
  type LucideIcon,
} from "lucide-react";
import type { Worker } from "../../api/workers";
import { formatRate } from "../../utils/money";
import { Link, useInRouterContext } from "react-router-dom";
import { Pager, RowMenu, SortTh, usePaging, useSort, type RowMenuItem } from "../../ui";
import { WorkerStatusBadge } from "./WorkerStatusBadge";

export interface RowActions {
  onEdit?: (worker: Worker) => void;
  /** Deactivate, activate and delete are for Managers and Administrators only; HR can edit but not remove. */
  onDeactivate?: (worker: Worker) => void;
  onActivate?: (worker: Worker) => void;
  onDelete?: (worker: Worker) => void;
  /** Office employees only: give them a login or link an account. */
  onLogin?: (worker: Worker) => void;
}

interface WorkersTableProps {
  workers: Worker[];
  /** Wage columns; Supervisors never receive wages, so they are not shown. */
  showRates: boolean;
  /** Present only for roles that may change workers; Supervisors get a read-only table. */
  actions?: RowActions;
  /** Downloads the worker's record as a PDF; offered to HR as well as to people who can edit. */
  onPrint?: (worker: Worker) => void;
  /** Id of the worker whose activation is in flight, so its buttons are disabled. */
  busyId: number | null;
}

/** On phones each worker is a labelled card; from md up it is an ordinary table row. */
const cellClass =
  "flex items-center justify-between gap-3 px-4 py-2 before:content-[attr(data-label)] before:text-xs before:font-semibold before:uppercase before:text-ink-600 md:table-cell md:px-2.5 md:py-2.5 md:before:content-none";
/** On phones the name leads the card as its title with the worker ID beneath it; the other fields follow as label/value rows. */
const titleCellClass =
  "max-md:order-[-2] max-md:justify-start max-md:pb-0 max-md:pt-3 max-md:text-base max-md:before:hidden";
const subtitleCellClass =
  "max-md:order-[-1] max-md:justify-start max-md:py-0 max-md:pb-2 max-md:text-xs max-md:before:hidden";

const actionClass =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-transparent px-3 text-sm font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60 max-md:border-ink-300 md:min-h-9 md:min-w-9 md:px-2";

function ActionButton({
  icon: Icon,
  label,
  worker,
  tone,
  disabled,
  iconOnlyOnPhone = false,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  worker: Worker;
  tone: string;
  disabled: boolean;
  iconOnlyOnPhone?: boolean;
  onClick: (worker: Worker) => void;
}) {
  return (
    <button
      type="button"
      aria-label={`${label} ${worker.fullName}`}
      title={`${label} ${worker.fullName}`}
      disabled={disabled}
      onClick={() => onClick(worker)}
      className={`${actionClass} ${tone}`}
    >
      <Icon aria-hidden="true" size={16} />
      {/* Shown in the phone card layout; icon-only from md up; the aria-label above keeps the accessible name. */}
      <span className={iconOnlyOnPhone ? "hidden" : "md:hidden"}>{label}</span>
    </button>
  );
}

/** The worker's name as a link to their profile; plain text where there is no router (isolated tests). */
function WorkerName({ worker }: { worker: Worker }) {
  const inRouter = useInRouterContext();
  return inRouter ? (
    <Link to={`/workers/${worker.id}`} className="rounded hover:text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
      {worker.fullName}
    </Link>
  ) : (
    <>{worker.fullName}</>
  );
}

function overtimeText(worker: Worker): string {
  if (worker.overtimeRate !== null) return formatRate(worker.overtimeRate);
  return worker.effectiveOvertimeRate === null
    ? "Company rate"
    : `Company rate (${formatRate(worker.effectiveOvertimeRate)})`;
}

const NOT_RECORDED = "—";
/** Empty values are hidden on phones so a card only shows what is recorded. */
const emptyOnPhone = (empty: boolean) => (empty ? " max-md:hidden" : "");

export function onboardingProgress(worker: Worker): {
  done: number;
  total: number;
} {
  const items = [
    worker.contractSigned,
    worker.visaMedicalCleared,
    worker.safetyGearIssued,
    worker.siteOrientationDone,
    worker.wpsRegistered,
    worker.badgeIssued,
  ];
  return { done: items.filter(Boolean).length, total: items.length };
}

/** How long a new joiner with nothing ticked yet is worth chasing. */
const NEW_JOINER_DAYS = 90;

/** Whether somebody needs to act: an unfinished checklist that has been started, or that belongs to a new joiner. */
export function onboardingDue(worker: Worker, now = Date.now()): boolean {
  const { done, total } = onboardingProgress(worker);
  if (!worker.isActive || done === total) return false;
  return done > 0 || (!!worker.joinDate && now - Date.parse(worker.joinDate) <= NEW_JOINER_DAYS * 86_400_000);
}

function OnboardingCell({ worker }: { worker: Worker }) {
  const { done, total } = onboardingProgress(worker);
  const complete = done === total;
  if (!complete && !onboardingDue(worker)) return <span className="text-ink-500">{NOT_RECORDED}</span>;
  return (
    <div
      className="flex items-center gap-2"
      title={`Onboarding checklist: ${done} of ${total} complete`}
    >
      <div
        aria-hidden="true"
        className="h-1.5 w-8 overflow-hidden rounded-full bg-ink-200"
      >
        <div
          className={`h-full ${complete ? "bg-success" : "bg-brand-600"}`}
          style={{ width: `${(done / total) * 100}%` }}
        />
      </div>
      <span
        className={`text-xs font-medium ${complete ? "text-green-800" : "text-ink-700"}`}
      >
        {done}/{total}
        <span className="sr-only"> onboarding tasks complete</span>
      </span>
    </div>
  );
}

/** The "more" actions for one worker, shared by the desktop row and the phone list. Delete is always last and red. */
export function workerMenuItems(
  worker: Worker,
  actions: RowActions | undefined,
  onPrint: ((worker: Worker) => void) | undefined,
  busy: boolean,
): RowMenuItem[] {
  return [
    ...(worker.category === "Employee" && actions?.onLogin
      ? [{ label: worker.userId ? "Login details" : "Give a login", icon: KeyRound, disabled: busy, onSelect: () => actions.onLogin!(worker) }]
      : []),
    ...(onPrint ? [{ label: "Download record", icon: Printer, disabled: busy, onSelect: () => onPrint(worker) }] : []),
    ...(worker.isActive && actions?.onDeactivate
      ? [{ label: "Deactivate", icon: UserX, disabled: busy, onSelect: () => actions.onDeactivate!(worker) }]
      : []),
    ...(!worker.isActive && actions?.onActivate
      ? [{ label: "Activate", icon: UserCheck, disabled: busy, onSelect: () => actions.onActivate!(worker) }]
      : []),
    ...(actions?.onDelete ? [{ label: "Delete", icon: Trash2, danger: true, disabled: busy, onSelect: () => actions.onDelete!(worker) }] : []),
  ];
}

function WorkerRow({
  worker,
  actions,
  onPrint,
  busy,
  showRates,
}: {
  worker: Worker;
  actions?: RowActions;
  onPrint?: (worker: Worker) => void;
  busy: boolean;
  showRates: boolean;
}) {
  const menuItems = workerMenuItems(worker, actions, onPrint, busy);
  const place = [worker.department, worker.workLocation]
    .filter(Boolean)
    .join(" · ");
  return (
    <tr className="block rounded-card border border-line bg-white py-1 shadow-card hover:bg-brand-50/40 max-md:flex max-md:flex-col md:table-row md:rounded-none md:border-0 md:py-0 md:shadow-none">
      <td
        data-label="ID"
        className={`${cellClass} ${subtitleCellClass} font-mono font-medium text-ink-600 md:max-2xl:hidden md:whitespace-nowrap`}
      >
        {worker.workerCode}
      </td>
      <td
        data-label="Name"
        className={`${cellClass} ${titleCellClass} text-ink-800 md:max-2xl:!pl-4`}
      >
        <div className="flex items-center gap-3">
          <div>
            <div className="font-semibold">
              <WorkerName worker={worker} />
              {worker.category === "Employee" && (
                <span className="ml-2 rounded-md bg-sky-50 px-1.5 py-0.5 align-middle text-xs font-medium text-sky-800">Office</span>
              )}
            </div>
            {/* Narrower than 2xl the ID and Status columns fold in here. */}
            <div className="hidden whitespace-nowrap font-mono text-xs font-normal text-ink-600 md:block 2xl:hidden">
              {worker.workerCode}{!worker.isActive && " · Inactive"}
            </div>
            {worker.emiratesId && (
              <div className="whitespace-nowrap font-mono text-xs font-normal text-ink-600" title={`EID ${worker.emiratesId}`}>
                EID {worker.emiratesId}
              </div>
            )}
          </div>
        </div>
      </td>
      <td
        data-label="Role"
        className={`${cellClass} text-ink-600 max-md:text-right`}
      >
        <div className="md:whitespace-nowrap">
          <div className="font-medium text-ink-800">{worker.designation}</div>
          {place && <div className="max-w-[14rem] break-words text-xs" title={place}>{place}</div>}
        </div>
      </td>
      <td
        data-label="Contact"
        className={`${cellClass} text-ink-600${emptyOnPhone(!worker.phone && !worker.email)}`}
      >
        {worker.phone || worker.email ? (
          <div className="max-md:text-right">
            {worker.phone && (
              <a
                href={`tel:${worker.phone.replace(/[^+\d]/g, "")}`}
                className="font-medium text-brand-700 hover:underline"
              >
                {worker.phone}
              </a>
            )}
            {worker.email && (
              <div
                className="max-w-[16rem] break-all text-xs"
                title={worker.email}
              >
                {worker.email}
              </div>
            )}
          </div>
        ) : (
          NOT_RECORDED
        )}
      </td>
      {showRates && (
        <td
          data-label="Pay (AED)"
          className={`${cellClass} text-ink-800`}
        >
          <div className="max-md:text-right md:whitespace-nowrap">
            <div>
              Salary{" "}
              <span className="font-medium">
                {formatRate(worker.monthlySalary ?? 0)}
              </span>
            </div>
            <div className="text-xs text-ink-600">
              {formatRate(worker.hourlyRate ?? 0)}/hr
            </div>
            <div className="text-xs text-ink-600">
              OT <span>{overtimeText(worker)}</span>
            </div>
          </div>
        </td>
      )}
      <td data-label="Onboarding" className={cellClass}>
        <OnboardingCell worker={worker} />
      </td>
      <td data-label="Status" className={`${cellClass} md:max-2xl:hidden`}>
        <WorkerStatusBadge isActive={worker.isActive} />
      </td>
      {(actions || onPrint) && (
        <td className="px-4 py-2 md:sticky md:right-0 md:table-cell md:bg-white md:px-2 md:py-3 md:shadow-[-8px_0_8px_-8px_rgb(19_38_42/0.12)]">
          {/* Edit is the everyday action and stays in view; the rest sit behind the menu so Delete is never one slip away. */}
          <div className="flex items-center justify-end gap-1">
            {actions?.onEdit && (
              <ActionButton
                icon={Pencil}
                label="Edit"
                worker={worker}
                disabled={busy}
                onClick={actions.onEdit!}
                tone="text-ink-600 hover:bg-ink-100 hover:text-ink-900"
              />
            )}
            {menuItems.length > 0 && <RowMenu label={`More actions for ${worker.fullName}`} items={menuItems} />}
          </div>
        </td>
      )}
    </tr>
  );
}

export function WorkersTable({
  workers,
  showRates,
  actions,
  onPrint,
  busyId,
}: WorkersTableProps) {
  const { sorted, sort, toggle } = useSort(workers, {
    id: (w) => w.workerCode,
    name: (w) => w.fullName,
    role: (w) => w.designation,
    pay: (w) => w.monthlySalary,
    onboarding: (w) => onboardingProgress(w).done,
    status: (w) => (w.isActive ? 0 : 1),
  });
  const paging = usePaging(sorted);
  const th = "px-3 py-3";
  return (
    <div className="md:overflow-hidden md:rounded-card md:border md:border-line md:bg-white md:shadow-card">
      {/* Below md rows are cards; from md the table scrolls inside this container so the page itself never scrolls sideways. */}
      <div className="md:overflow-x-auto">
        <table className="block w-full border-collapse text-left text-sm md:table md:max-2xl:[&_td]:px-1.5 md:max-2xl:[&_th]:px-1.5">
          <thead className="sr-only md:not-sr-only md:table-header-group">
            <tr className="border-b border-line bg-ink-50/80 text-[0.6875rem] font-semibold uppercase tracking-wider text-ink-500">
              <SortTh label="ID" sortKey="id" sort={sort} onToggle={toggle} className={`${th} md:max-2xl:hidden`} />
              <SortTh label="Worker" sortKey="name" sort={sort} onToggle={toggle} className={`${th} md:max-2xl:!pl-4`} />
              <SortTh label="Role" sortKey="role" sort={sort} onToggle={toggle} className={th} />
              <th scope="col" className="px-3 py-3">
                Contact
              </th>
              {showRates && (
                <SortTh label="Pay (AED)" sortKey="pay" sort={sort} onToggle={toggle} className={`${th} xl:whitespace-nowrap`} />
              )}
              <SortTh label="Onboarding" sortKey="onboarding" sort={sort} onToggle={toggle} className={th} />
              <SortTh label="Status" sortKey="status" sort={sort} onToggle={toggle} className={`${th} md:max-2xl:hidden`} />
              {(actions || onPrint) && (
                <th scope="col" className="p-3 text-right md:sticky md:right-0 md:bg-ink-50">
                  Actions
                </th>
              )}
            </tr>
          </thead>
          <tbody className="block space-y-3 md:table-row-group md:space-y-0 md:divide-y md:divide-line">
            {paging.pageRows.map((worker) => (
              <WorkerRow
                key={worker.id}
                worker={worker}
                actions={actions}
                onPrint={onPrint}
                busy={busyId === worker.id}
                showRates={showRates}
              />
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...paging} onPage={paging.setPage} className="border-t border-line px-4 pb-3" />
    </div>
  );
}
