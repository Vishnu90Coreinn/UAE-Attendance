import { useEffect, useRef, useState } from "react";
import { clearNewParam, hasNewParam } from "../../utils/startParam";
import { LoadingState, PageHeader, RowMenu, StatCard } from "../../ui";
import { CalendarCheck, CalendarPlus, CalendarX, FileText, Hourglass, Plus } from "lucide-react";
import {
  approveLeave,
  createLeave,
  deleteLeave,
  listLeave,
  rejectLeave,
  type LeaveInput,
  type LeaveRequest,
  type LeaveStatus,
} from "../../api/leave";
import { listWorkers, type Worker } from "../../api/workers";
import { ApiError } from "../../api/client";
import { useAuth } from "../../contexts/AuthContext";
import { formatDisplayDate } from "../../utils/date";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { Dialog } from "../../components/Dialog";
import { PhoneToast } from "../../components/PhoneToast";
import { LeaveBalances } from "./LeaveBalances";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import {
  ActionFailure,
  LoadError,
  primaryButtonClass,
  SuccessRegion,
} from "../workers/WorkersFeedback";
import { LeaveFormDialog } from "./LeaveFormDialog";
import { LeaveTable } from "./LeaveTable";
import { LeavePhotoDialog } from "./LeavePhotoDialog";
import { LeaveReport } from "./LeaveReport";
import { LeaveFormSheet } from "./LeaveFormSheet";
import { Chip, ChipRow, chipClass, Fab, PAGE_GAP, PhoneTitle } from "../../components/phoneUi";
import { LeaveList } from "./LeavePhone";
import { can } from "../../permissions";

function message(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : "Something went wrong. Please try again.";
}
const selectClass =
  "mt-1 min-h-11 max-w-full rounded-lg border border-ink-300 bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-60";
export function LeavePage() {
  const { user } = useAuth();
  const rights = { create: can(user, "leave.create"), decide: can(user, "leave.approve"), deleteAny: can(user, "leave.delete") };
  const canExport = can(user, "leave.export");
  const desktop = useIsDesktop();
  /** Phone only: which status the chips are showing; the list is filtered here so every chip keeps its count. */
  const [chip, setChip] = useState<LeaveStatus | "">("");
  const [reportOpen, setReportOpen] = useState(false);
  const [rows, setRows] = useState<LeaveRequest[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [workersReady, setWorkersReady] = useState(false);
  const [workersError, setWorkersError] = useState<string | null>(null);
  const [workersAttempt, setWorkersAttempt] = useState(0);
  const [status, setStatus] = useState<LeaveStatus | "">("");
  const [workerId, setWorkerId] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(() => hasNewParam() && can(user, "leave.create"));
  useEffect(clearNewParam, []);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Record<string, string[]> | undefined
  >();
  const [confirmation, setConfirmation] = useState<LeaveRequest | null>(null);
  const [pending, setPending] = useState(false);
  const [photoRow, setPhotoRow] = useState<LeaveRequest | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    let cancelled = false;
    setWorkersReady(false);
    setWorkersError(null);
    listWorkers(true)
      .then((value) => {
        if (!cancelled) {
          setWorkers(value);
          setWorkersReady(true);
        }
      })
      .catch((reason) => {
        if (!cancelled) setWorkersError(message(reason));
      });
    return () => {
      cancelled = true;
    };
  }, [workersAttempt]);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    listLeave({
      ...(status ? { status } : {}),
      ...(workerId ? { workerId: Number(workerId) } : {}),
    })
      .then((value) => {
        if (!cancelled) {
          setRows(value);
          setLoading(false);
        }
      })
      .catch((reason) => {
        if (!cancelled) {
          setLoadError(message(reason));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [status, workerId, attempt]);
  async function submit(input: LeaveInput) {
    if (pending) return;
    setPending(true);
    setFormError(null);
    setFieldErrors(undefined);
    try {
      await createLeave(input);
      if (mounted.current) {
        setFormOpen(false);
        setSuccess("Leave request created.");
        setAttempt((value) => value + 1);
      }
    } catch (reason) {
      if (mounted.current) {
        setFormError(message(reason));
        if (reason instanceof ApiError) setFieldErrors(reason.fieldErrors);
      }
    } finally {
      if (mounted.current) setPending(false);
    }
  }
  async function act(kind: "approve" | "reject" | "delete", row: LeaveRequest) {
    if (pending) return;
    setPending(true);
    setError(null);
    setSuccess(null);
    try {
      await (kind === "approve"
        ? approveLeave(row.id)
        : kind === "reject"
          ? rejectLeave(row.id)
          : deleteLeave(row.id));
      if (mounted.current) {
        setSuccess(
          kind === "approve"
            ? "Leave approved."
            : kind === "reject"
              ? "Leave rejected."
              : "Leave request deleted.",
        );
        setAttempt((value) => value + 1);
      }
    } catch (reason) {
      if (mounted.current) {
        setError(message(reason));
        if (
          reason instanceof ApiError &&
          [403, 404, 409].includes(reason.status)
        )
          setAttempt((value) => value + 1);
      }
    } finally {
      if (mounted.current) {
        setPending(false);
        setConfirmation(null);
      }
    }
  }
  const busy = pending || formOpen || !!confirmation || !!photoRow;
  if (!desktop) {
    const canCreate = rights.create;
    const count = (kind: LeaveStatus) => rows.filter((r) => r.status === kind).length;
    const shown = chip ? rows.filter((r) => r.status === chip) : rows;
    const chosenWorker = workers.find((w) => String(w.id) === workerId);
    const canRequest = workersReady && workers.some((w) => w.isActive);
    return (
      <section className={`min-w-0 ${PAGE_GAP} pb-20`}>
        <PhoneTitle
          title="Leave"
          actions={canExport ? <RowMenu label="More actions" className="shrink-0" items={[{ label: "Monthly report", icon: FileText, onSelect: () => setReportOpen(true) }]} /> : undefined}
        />

        {(rows.length > 0 || chip !== "" || workerId !== "") && (
          <ChipRow label="Filter leave">
            <Chip on={chip === ""} count={rows.length} onClick={() => setChip("")}>
              All
            </Chip>
            {(["Pending", "Approved", "Rejected"] as const).map((kind) => (
              <Chip key={kind} on={chip === kind} count={count(kind)} onClick={() => setChip(chip === kind ? "" : kind)}>
                {kind}
              </Chip>
            ))}
            <label htmlFor="leave-worker-filter" className="sr-only">
              Filter by worker
            </label>
            <select
              id="leave-worker-filter"
              value={workerId}
              disabled={busy || !workersReady}
              onChange={(e) => setWorkerId(e.target.value)}
              className={chipClass(workerId !== "", "max-w-44 appearance-auto pr-2")}
            >
              <option value="">All workers</option>
              {workers.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.fullName} ({w.workerCode}){!w.isActive && " · Inactive"}
                </option>
              ))}
            </select>
          </ChipRow>
        )}

        {workersError && <LoadError message={`Worker options could not be loaded. ${workersError}`} onRetry={() => setWorkersAttempt((n) => n + 1)} />}
        {user && workersReady && !workers.some((w) => w.isActive) && (
          <p className="text-sm text-ink-600">Add an active worker before requesting leave.</p>
        )}
        {error && <ActionFailure message={error} />}
        {loading ? (
          <LoadingState label="Loading leave requests..." />
        ) : loadError ? (
          <LoadError message={loadError} onRetry={() => setAttempt((n) => n + 1)} />
        ) : shown.length ? (
          <LeaveList
            rows={shown}
            rights={rights}
            username={user?.username}
            busy={busy}
            onApprove={(row) => act("approve", row)}
            onReject={(row) => act("reject", row)}
            onViewPhoto={setPhotoRow}
            onDelete={(row) => {
              setError(null);
              setSuccess(null);
              setConfirmation(row);
            }}
          />
        ) : (
          <p className="rounded-3xl border border-line bg-white px-4 py-10 text-center text-ink-600 shadow-card">
            {rows.length === 0 && !chip && !workerId ? "No leave requests yet." : "No leave requests match these filters."}
          </p>
        )}

        <LeaveBalances compact refreshKey={attempt} />

        {canCreate && (
          <Fab
            label="New request"
            icon={Plus}
            disabled={busy || !canRequest}
            onClick={() => {
              setFormError(null);
              setFieldErrors(undefined);
              setError(null);
              setSuccess(null);
              setFormOpen(true);
            }}
          />
        )}

        <PhoneToast message={success} onDone={() => setSuccess(null)} />

        <Dialog open={reportOpen} onClose={() => setReportOpen(false)} title="Monthly leave report" variant="sheet">
          <div className="mt-2 space-y-3">
            <p className="text-sm text-ink-600">
              Download the leave requests of a month for {chosenWorker ? chosenWorker.fullName : "all workers"}.
              {!chosenWorker && " Pick a worker in the filter to get one person."}
            </p>
            <LeaveReport
              bare
              workers={workers}
              workerId={workerId}
              disabled={busy || !workersReady}
              onDone={(message) => {
                setReportOpen(false);
                setError(null);
                setSuccess(message);
              }}
              onError={(message) => {
                setSuccess(null);
                setError(message);
                setReportOpen(false);
              }}
            />
          </div>
        </Dialog>

        {user && formOpen && (
          <LeaveFormSheet workers={workers} pending={pending} error={formError} fieldErrors={fieldErrors} onSubmit={submit} onClose={() => setFormOpen(false)} />
        )}
        {photoRow && <LeavePhotoDialog row={photoRow} onClose={() => setPhotoRow(null)} />}
        <ConfirmDialog
          open={!!confirmation}
          title="Delete leave request"
          message={
            confirmation
              ? `Delete ${confirmation.leaveType} for ${confirmation.workerName} (${formatDisplayDate(confirmation.startDate)} to ${formatDisplayDate(confirmation.endDate)}) permanently? This cannot be undone.`
              : ""
          }
          confirmLabel="Delete"
          pending={pending}
          onConfirm={() => {
            if (confirmation) void act("delete", confirmation);
          }}
          onCancel={() => setConfirmation(null)}
        />
      </section>
    );
  }

  return (
    <section className="min-w-0 space-y-4">
      <PageHeader
        title="Leave Management"
        description="Manage leave requests and decisions. Days include both start and end dates."
        actions={
          rights.create && (
          <button
            type="button"
            disabled={busy || !workersReady || !workers.some((w) => w.isActive)}
            onClick={() => {
              setFormError(null);
              setFieldErrors(undefined);
              setError(null);
              setSuccess(null);
              setFormOpen(true);
            }}
            className={`${primaryButtonClass} disabled:opacity-60`}
          >
            <CalendarPlus aria-hidden="true" size={16} />
            New Leave Request
          </button>
          )
        }
      />
      {rows.length > 0 && (
        <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
          <StatCard compact label="Pending requests" value={rows.filter((r) => r.status === "Pending").length} icon={Hourglass} tone="warning" />
          <StatCard compact label="Approved days" value={rows.filter((r) => r.status === "Approved").reduce((sum, r) => sum + r.days, 0)} icon={CalendarCheck} tone="success" />
          <StatCard compact label="Rejected requests" value={rows.filter((r) => r.status === "Rejected").length} icon={CalendarX} tone="danger" />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:gap-4">
        <label className="flex min-w-0 max-w-full flex-col text-sm font-medium">
          Filter by status
          <select
            value={status}
            disabled={busy}
            onChange={(e) => setStatus(e.target.value as LeaveStatus | "")}
            className={selectClass}
          >
            <option value="">All statuses</option>
            {["Pending", "Approved", "Rejected"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 max-w-full flex-col text-sm font-medium">
          Filter by worker
          <select
            value={workerId}
            disabled={busy || !workersReady}
            onChange={(e) => setWorkerId(e.target.value)}
            className={selectClass}
          >
            <option value="">All workers</option>
            {workers.map((w) => (
              <option key={w.id} value={w.id}>
                {w.fullName} ({w.workerCode}){!w.isActive && " · Inactive"}
              </option>
            ))}
          </select>
        </label>
      </div>
      {canExport && <LeaveReport
        workers={workers}
        workerId={workerId}
        disabled={busy || !workersReady}
        onDone={(message) => {
          setError(null);
          setSuccess(message);
        }}
        onError={(message) => {
          setSuccess(null);
          setError(message);
        }}
      />}
      {workersError && (
        <LoadError
          message={`Worker options could not be loaded. ${workersError}`}
          onRetry={() => setWorkersAttempt((n) => n + 1)}
        />
      )}
      {user && workersReady && !workers.some((w) => w.isActive) && (
        <p className="text-sm text-ink-600">
          Add an active worker before requesting leave.
        </p>
      )}
      <SuccessRegion message={success} />
      {error && <ActionFailure message={error} />}
      {loading ? (
        <LoadingState label="Loading leave requests..." />
      ) : loadError ? (
        <LoadError
          message={loadError}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      ) : rows.length ? (
        <LeaveTable
          rows={rows}
          rights={rights}
          username={user?.username}
          busy={busy}
          onApprove={(row) => act("approve", row)}
          onReject={(row) => act("reject", row)}
          onViewPhoto={setPhotoRow}
          onDelete={(row) => {
            setError(null);
            setSuccess(null);
            setConfirmation(row);
          }}
        />
      ) : (
        <p className="rounded-card border border-line bg-white p-8 text-center text-ink-600">
          No leave requests match these filters.
        </p>
      )}
      {user && formOpen && (
        <LeaveFormDialog
          workers={workers}
          pending={pending}
          error={formError}
          fieldErrors={fieldErrors}
          onSubmit={submit}
          onClose={() => setFormOpen(false)}
        />
      )}
      {photoRow && (
        <LeavePhotoDialog row={photoRow} onClose={() => setPhotoRow(null)} />
      )}
      <ConfirmDialog
        open={!!confirmation}
        title="Delete leave request"
        message={
          confirmation
            ? `Delete ${confirmation.leaveType} for ${confirmation.workerName} (${formatDisplayDate(confirmation.startDate)} to ${formatDisplayDate(confirmation.endDate)}) permanently? This cannot be undone.`
            : ""
        }
        confirmLabel="Delete"
        pending={pending}
        onConfirm={() => {
          if (confirmation) void act("delete", confirmation);
        }}
        onCancel={() => setConfirmation(null)}
      />
      <LeaveBalances refreshKey={attempt} />
    </section>
  );
}
