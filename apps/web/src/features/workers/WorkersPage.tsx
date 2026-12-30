import { useEffect, useMemo, useState } from "react";
import { clearNewParam, hasNewParam } from "../../utils/startParam";
import { ClipboardList, Search, Trash2, UserCheck, UserPlus, UsersRound, UserX } from "lucide-react";
import { ApiError } from "../../api/client";
import { activateWorker, deactivateWorker, deleteWorker, getWorkerProfilePdf, listDocumentAttention, type Worker } from "../../api/workers";
import { Button, Card, PageHeader, StatCard, cx, inputClass } from "../../ui";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { can } from "../../permissions";
import { useAuth } from "../../contexts/AuthContext";
import { saveBlob } from "../payroll/downloadPdf";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { Chip, ChipRow, chipClass, PAGE_GAP, phoneButton, PhoneTitle } from "../../components/phoneUi";
import { useWorkerList } from "./useWorkerList";
import { WorkerFormDialog } from "./WorkerFormDialog";
import { ActionFailure, EmptyState, LoadError, LoadingNotice, primaryButtonClass, SuccessRegion } from "./WorkersFeedback";
import { onboardingDue, WorkersTable } from "./WorkersTable";
import { WorkersPhoneList } from "./WorkersPhoneList";
import { EmployeeLoginDialog } from "../staff/EmployeeLoginDialog";

type Confirmation = { kind: "deactivate" | "delete"; worker: Worker };

const CONFIRM_COPY = {
  deactivate: {
    title: "Deactivate worker",
    label: "Deactivate",
    icon: UserX,
    message: (w: Worker) =>
      `Deactivate ${w.fullName} (${w.workerCode})? They are hidden from the directory unless "Show inactive workers" is ticked, and their records are kept.`,
  },
  delete: {
    title: "Delete worker",
    label: "Delete",
    icon: Trash2,
    message: (w: Worker) =>
      `Delete ${w.fullName} (${w.workerCode}) permanently? This cannot be undone. A worker who already has records cannot be deleted and should be deactivated instead.`,
  },
} as const;

/** For example EMP-001_Employee1_Information.pdf; matches the name the API suggests. */
function profileFileName(worker: Worker): string {
  const clean = (text: string) => text.trim().replace(/[^A-Za-z0-9-]+/g, "_").replace(/^_+|_+$/g, "");
  return `${clean(worker.workerCode)}_${clean(worker.fullName) || "Worker"}_Information.pdf`;
}

function failureMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}

export function WorkersPage() {
  const { user } = useAuth();
  const seesPay = can(user, "workers.pay.view");
  const canDeactivate = can(user, "workers.deactivate");
  const canDelete = can(user, "workers.delete");
  const canManageLogins = can(user, "workers.login.manage");
  const canLinkLogin = can(user, "workers.login.link", "workers.login.manage");
  // HR adds and edits workers but cannot deactivate or delete them.
  const canEdit = can(user, "workers.edit");
  // A new worker needs a salary and rates, which HR may not set, so only management adds workers.
  const canAdd = can(user, "workers.create");

  const isDesktop = useIsDesktop();
  const [includeInactive, setIncludeInactive] = useState(false);
  const list = useWorkerList(includeInactive);

  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("");
  const [category, setCategory] = useState<"" | "Worker" | "Employee">("");
  // Null while the filter is off; the ids to show while it is on.
  const [attention, setAttention] = useState<Set<number> | null>(null);
  async function toggleAttention() {
    if (attention) return setAttention(null);
    try {
      setAttention(new Set(await listDocumentAttention()));
    } catch (error) {
      setFailure(failureMessage(error));
    }
  }
  const [loginFor, setLoginFor] = useState<Worker | null>(null);
  const [formOpen, setFormOpen] = useState(() => canAdd && hasNewParam());
  useEffect(clearNewParam, []);
  const [editing, setEditing] = useState<Worker | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [confirmPending, setConfirmPending] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  function clearMessages() {
    setSuccess(null);
    setFailure(null);
  }

  function openForm(worker: Worker | null) {
    clearMessages();
    setEditing(worker);
    setFormOpen(true);
  }

  function ask(kind: Confirmation["kind"], worker: Worker) {
    clearMessages();
    setConfirmation({ kind, worker });
  }

  function handleSaved() {
    setFormOpen(false);
    setSuccess(editing ? "Worker updated." : "Worker added.");
    list.refresh();
  }

  async function runConfirmed() {
    if (!confirmation) {
      return;
    }
    const { kind, worker } = confirmation;
    clearMessages();
    setConfirmPending(true);
    try {
      await (kind === "delete" ? deleteWorker(worker.id) : deactivateWorker(worker.id));
      setSuccess(kind === "delete" ? "Worker deleted." : "Worker deactivated.");
      list.refresh();
    } catch (error) {
      setFailure(failureMessage(error));
    } finally {
      setConfirmPending(false);
      setConfirmation(null);
    }
  }

  async function activate(worker: Worker) {
    clearMessages();
    setBusyId(worker.id);
    try {
      await activateWorker(worker.id);
      setSuccess("Worker activated.");
      list.refresh();
    } catch (error) {
      setFailure(failureMessage(error));
    } finally {
      setBusyId(null);
    }
  }

  async function printProfile(worker: Worker) {
    clearMessages();
    setBusyId(worker.id);
    try {
      saveBlob(await getWorkerProfilePdf(worker.id), profileFileName(worker));
      setSuccess(`Record for ${worker.fullName} downloaded.`);
    } catch (error) {
      setFailure(failureMessage(error));
    } finally {
      setBusyId(null);
    }
  }

  const departments = useMemo(
    () => [...new Set(list.workers.map((w) => w.department).filter((d): d is string => !!d))].sort(),
    [list.workers],
  );
  const visible = useMemo(() => {
    const text = query.trim().toLowerCase();
    return list.workers.filter((w) => {
      if (department && w.department !== department) return false;
      if (category && (w.category ?? "Worker") !== category) return false;
      if (attention && !attention.has(w.id)) return false;
      if (!text) return true;
      return [w.fullName, w.workerCode, w.designation, w.emiratesId, w.phone, w.department]
        .some((value) => value?.toLowerCase().includes(text));
    });
  }, [list.workers, query, department, category, attention]);
  const filtering = query.trim() !== "" || department !== "" || category !== "" || attention !== null;
  const activeCount = list.workers.filter((w) => w.isActive).length;
  const onboardingOpen = list.workers.filter((w) => onboardingDue(w)).length;

  const copy = CONFIRM_COPY[confirmation?.kind ?? "delete"];
  const inactiveToggle = (
  <label className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ink-700">
    <input
      type="checkbox"
      checked={includeInactive}
      onChange={(event) => setIncludeInactive(event.target.checked)}
      className="h-5 w-5 rounded border-ink-300 accent-brand-600 focus-visible:border-brand-500 focus-visible:outline-2 focus-visible:outline-brand-500/30"
    />
    Show inactive workers
  </label>
  );
  const showEmpty = list.status === "ready" && list.workers.length === 0;

  const dialogs = (
    <>
      {loginFor && (
        <EmployeeLoginDialog
          worker={loginFor}
          canCreate={canManageLogins}
          canRemove={canManageLogins}
          onClose={() => setLoginFor(null)}
          onDone={(message) => {
            setLoginFor(null);
            setSuccess(message);
            list.refresh();
          }}
        />
      )}

      {(canEdit || canAdd || canDeactivate || canDelete) && (
        <>
          <WorkerFormDialog open={formOpen} worker={editing} hidePay={!can(user, "workers.pay.edit")} onClose={() => setFormOpen(false)} onSaved={handleSaved} />
          <ConfirmDialog
            open={confirmation !== null}
            title={copy.title}
            message={confirmation ? copy.message(confirmation.worker) : ""}
            confirmLabel={copy.label}
            confirmIcon={copy.icon}
            pending={confirmPending}
            onConfirm={runConfirmed}
            onCancel={() => setConfirmation(null)}
          />
        </>
      )}
    </>
  );

  if (!isDesktop) {
    const siteCount = list.workers.filter((w) => (w.category ?? "Worker") === "Worker").length;
    const officeCount = list.workers.length - siteCount;
    const hasOffice = officeCount > 0;
    const hasWorkers = list.status === "ready" && list.workers.length > 0;
    const inactiveChip = (
      <Chip on={includeInactive} onClick={() => setIncludeInactive((value) => !value)}>
        Show inactive<span className="sr-only"> workers</span>
      </Chip>
    );
    return (
      <section className={`min-w-0 ${PAGE_GAP}`}>
        <PhoneTitle
          title="Workers"
          subtitle={
            hasWorkers
              ? `${list.workers.length} ${list.workers.length === 1 ? "person" : "people"}${seesPay && onboardingOpen > 0 ? ` · ${onboardingOpen} onboarding open` : ""}`
              : undefined
          }
          actions={
            canAdd && !showEmpty ? (
              <button type="button" onClick={() => openForm(null)} className={phoneButton("primary", "sm")}>
                <UserPlus aria-hidden="true" size={18} />
                Add
              </button>
            ) : undefined
          }
        />

        {hasWorkers ? (
          <div className="space-y-3">
            <div className="relative">
              <label htmlFor="worker-search" className="sr-only">
                Search workers
              </label>
              <Search aria-hidden="true" size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-500" />
              <input
                id="worker-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search name, role or phone"
                autoComplete="off"
                enterKeyHint="search"
                className="block min-h-12 w-full rounded-2xl border border-line bg-white pl-11 pr-4 text-base text-ink-900 shadow-card placeholder:text-ink-500 focus-visible:border-brand-500 focus-visible:outline-2 focus-visible:outline-brand-500/30"
              />
            </div>
            <ChipRow label="Filter workers">
              {hasOffice && (
                <>
                  <Chip on={category === ""} count={list.workers.length} onClick={() => setCategory("")}>
                    All
                  </Chip>
                  <Chip on={category === "Worker"} count={siteCount} onClick={() => setCategory(category === "Worker" ? "" : "Worker")}>
                    Site
                  </Chip>
                  <Chip on={category === "Employee"} count={officeCount} onClick={() => setCategory(category === "Employee" ? "" : "Employee")}>
                    Office
                  </Chip>
                </>
              )}
              {departments.length > 0 && (
                <>
                  <label htmlFor="worker-department" className="sr-only">
                    Department
                  </label>
                  <select
                    id="worker-department"
                    value={department}
                    onChange={(event) => setDepartment(event.target.value)}
                    className={chipClass(department !== "", "appearance-auto pr-2")}
                  >
                    <option value="">All departments</option>
                    {departments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </>
              )}
              {canEdit && (
                <Chip on={attention !== null} onClick={() => void toggleAttention()}>
                  Documents due
                </Chip>
              )}
              {inactiveChip}
            </ChipRow>
          </div>
        ) : (
          <div>{inactiveChip}</div>
        )}

        <SuccessRegion message={success} />
        {failure && <ActionFailure message={failure} />}

        {list.status === "loading" && <LoadingNotice />}
        {list.status === "error" && <LoadError message={list.error} onRetry={list.retry} />}
        {showEmpty && <EmptyState onAdd={canAdd ? () => openForm(null) : undefined} />}
        {hasWorkers && visible.length === 0 && (
          <p role="status" className="rounded-3xl border border-line bg-white px-4 py-10 text-center text-ink-600 shadow-card">
            No workers match{filtering ? " your search or filter" : ""}.{" "}
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setDepartment("");
                setCategory("");
                setAttention(null);
              }}
              className="font-semibold text-brand-700 underline focus-visible:outline-2 focus-visible:outline-brand-500"
            >
              Clear search
            </button>
          </p>
        )}
        {list.status === "ready" && visible.length > 0 && (
          <WorkersPhoneList
            workers={visible}
            showOnboarding={seesPay}
            onPrint={can(user, "workers.export") ? printProfile : undefined}
            busyId={busyId}
            actions={
              canEdit || canLinkLogin || canDeactivate || canDelete
                ? {
                    ...(canEdit && { onEdit: openForm }),
                    ...(canLinkLogin && { onLogin: setLoginFor }),
                    ...(canDeactivate && {
                      onDeactivate: (worker: Worker) => ask("deactivate", worker),
                      onActivate: activate,
                    }),
                    ...(canDelete && { onDelete: (worker: Worker) => ask("delete", worker) }),
                  }
                : undefined
            }
          />
        )}
        {dialogs}
      </section>
    );
  }

  return (
    <section>
      <PageHeader
        title="Worker Directory"
        description={
          canEdit
            ? "Manage employee profiles, designations, and base pay rates."
            : "View worker profiles and designations."
        }
        actions={
          canAdd &&
          !showEmpty && (
            <Button icon={UserPlus} onClick={() => openForm(null)}>
              Add New Worker
            </Button>
          )
        }
      />

      {list.status === "ready" && list.workers.length > 0 && (
        <>
          <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
            <StatCard compact label="Total workers" value={list.workers.length} icon={UsersRound} />
            <StatCard compact label="Active" value={activeCount} icon={UserCheck} />
            <StatCard compact label="Onboarding open" value={onboardingOpen} icon={ClipboardList} />
          </div>

        </>
      )}

      {list.status === "ready" && list.workers.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-card border border-line bg-white p-3 shadow-card">
          <div className="min-w-0 flex-1 basis-64">
            <label htmlFor="worker-search" className="sr-only">
              Search workers
            </label>
            <div className="relative">
              <Search aria-hidden="true" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
              <input
                id="worker-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search by name, ID, Emirates ID, phone or role"
                autoComplete="off"
                className={cx(inputClass, "w-full !border-transparent !bg-ink-100 pl-9")}
              />
            </div>
          </div>
          {list.workers.some((w) => w.category === "Employee") && (
            <div className="max-sm:w-full sm:min-w-44">
              <label htmlFor="worker-category-filter" className="sr-only">
                Type
              </label>
              <select
                id="worker-category-filter"
                value={category}
                onChange={(event) => setCategory(event.target.value as "" | "Worker" | "Employee")}
                className={cx(inputClass, "w-full")}
              >
                <option value="">Workers and office staff</option>
                <option value="Worker">Site workers</option>
                <option value="Employee">Office employees</option>
              </select>
            </div>
          )}
          {departments.length > 0 && (
            <div className="max-sm:w-full sm:min-w-52">
              <label htmlFor="worker-department" className="sr-only">
                Department
              </label>
              <select
                id="worker-department"
                value={department}
                onChange={(event) => setDepartment(event.target.value)}
                className={cx(inputClass, "w-full")}
              >
                <option value="">All departments</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          )}
          {canEdit && (
            <label className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ink-700">
              <input
                type="checkbox"
                checked={attention !== null}
                onChange={() => void toggleAttention()}
                className="h-5 w-5 rounded border-ink-300 accent-brand-600 focus-visible:border-brand-500 focus-visible:outline-2 focus-visible:outline-brand-500/30"
              />
              Missing or expiring documents
            </label>
          )}
          {inactiveToggle}
        </div>
      )}

      {!(list.status === "ready" && list.workers.length > 0) && <div className="mb-4">{inactiveToggle}</div>}

      <SuccessRegion message={success} />
      {failure && <ActionFailure message={failure} />}

      {list.status === "loading" && <LoadingNotice />}
      {list.status === "error" && <LoadError message={list.error} onRetry={list.retry} />}
      {showEmpty && <EmptyState onAdd={canAdd ? () => openForm(null) : undefined} />}
      {list.status === "ready" && list.workers.length > 0 && visible.length === 0 && (
        <p role="status" className="rounded-card border border-line bg-white px-4 py-8 text-center text-sm text-ink-600 shadow-card">
          No workers match{filtering ? " your search or filter" : ""}.{" "}
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setDepartment("");
              setCategory("");
              setAttention(null);
            }}
            className="font-medium text-brand-700 underline focus-visible:border-brand-500 focus-visible:outline-2 focus-visible:outline-brand-500/30"
          >
            Clear search
          </button>
        </p>
      )}
      {list.status === "ready" && visible.length > 0 && (
        <WorkersTable
          workers={visible}
          showRates={seesPay}
          onPrint={can(user, "workers.export") ? printProfile : undefined}
          busyId={busyId}
          actions={
            canEdit || canLinkLogin || canDeactivate || canDelete
              ? {
                  ...(canEdit && { onEdit: openForm }),
                  ...(canLinkLogin && { onLogin: setLoginFor }),
                  ...(canDeactivate && {
                    onDeactivate: (worker: Worker) => ask("deactivate", worker),
                    onActivate: activate,
                  }),
                  ...(canDelete && { onDelete: (worker: Worker) => ask("delete", worker) }),
                }
              : undefined
          }
        />
      )}

      {dialogs}
    </section>
  );
}
