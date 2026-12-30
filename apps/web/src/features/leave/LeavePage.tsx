import { useEffect, useRef, useState } from "react";
import { clearNewParam, hasNewParam } from "../../utils/startParam";
import { Button, LoadingState } from "../../ui";
import { FileText, Plus } from "lucide-react";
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
  SuccessRegion,
} from "../workers/WorkersFeedback";
import { LeaveFormDialog } from "./LeaveFormDialog";
import { LeaveTable } from "./LeaveTable";
import { LeavePhotoDialog } from "./LeavePhotoDialog";
import { LeaveReport } from "./LeaveReport";
import { LeaveFormSheet } from "./LeaveFormSheet";
import { dubaiDate } from "../dashboard/helpers";
import "./leave.css";
import { announceDecision } from "../today/useDecisionTick";
import { LeaveList } from "./LeavePhone";
import { can } from "../../permissions";

function message(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : "Something went wrong. Please try again.";
}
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
  const [decision, setDecision] = useState<{ kind: "approve" | "reject"; row: LeaveRequest } | null>(null);
  const [reason, setReason] = useState("");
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
  }, [workerId, attempt]);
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
          ? rejectLeave(row.id, reason.trim() || undefined)
          : deleteLeave(row.id));
      if (mounted.current) {
        setSuccess(
          kind === "approve"
            ? "Leave approved."
            : kind === "reject"
              ? "Leave rejected."
              : "Leave request deleted.",
        );
        setDecision(null);
        announceDecision();
        setAttempt((value) => value + 1);
      }
    } catch (reason) {
      if (mounted.current) {
        setError(message(reason));
        setDecision(null);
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
  const busy = pending || formOpen || !!confirmation || !!photoRow || !!decision;
  const count = (kind: LeaveStatus) => rows.filter((r) => r.status === kind).length;
  const shown = (chip ? rows.filter((r) => r.status === chip) : [...rows]).sort((a, b) =>
    Number(b.status === "Pending") - Number(a.status === "Pending") || (a.status === "Pending" ? a.startDate.localeCompare(b.startDate) : b.startDate.localeCompare(a.startDate)));
  const openForm = () => { setFormError(null); setFieldErrors(undefined); setError(null); setSuccess(null); setFormOpen(true); };
  const askDecision = (kind: "approve" | "reject", row: LeaveRequest) => { setError(null); setReason(""); setDecision({ kind, row }); };
  const actions = {
    rows: shown, rights, username: user?.username, busy,
    onApprove: (row: LeaveRequest) => askDecision("approve", row),
    onReject: (row: LeaveRequest) => askDecision("reject", row),
    onViewPhoto: setPhotoRow,
    onDelete: (row: LeaveRequest) => { setError(null); setSuccess(null); setConfirmation(row); },
  };
  return (
    <section className="leave-workspace">
      <header className="leave-header">
        <div className="leave-heading"><h1>Leave</h1><span>Worker requests & balances</span></div>
        <div className="leave-header-actions">
          {canExport && <Button variant="secondary" size="sm" icon={FileText} disabled={pending} onClick={() => setReportOpen(true)}>Monthly report</Button>}
          {rights.create && <Button size="sm" icon={Plus} disabled={busy || !workersReady || !workers.some((w) => w.isActive)} onClick={openForm}>{desktop ? "New Leave Request" : "New request"}</Button>}
        </div>
      </header>
      <div className="leave-toolbar">
        <div role="group" aria-label="Filter leave" className="leave-tabs">
          {(["", "Pending", "Approved", "Rejected"] as const).map((kind) => <button type="button" key={kind} aria-pressed={chip === kind} disabled={pending} onClick={() => setChip(kind)}>
            {kind || "All requests"}{" "}<span className={`leave-count leave-count--${kind || "All"}`}>{kind ? count(kind) : rows.length}</span>
          </button>)}
        </div>
        <label className="leave-worker"><span className="sr-only">Filter by worker</span><select value={workerId} disabled={busy || !workersReady} onChange={(e) => setWorkerId(e.target.value)}>
          <option value="">All workers</option>{workers.map((w) => <option key={w.id} value={w.id}>{w.fullName} ({w.workerCode}){!w.isActive && " · Inactive"}</option>)}
        </select></label>
      </div>
      {workersError && <LoadError message={`Worker options could not be loaded. ${workersError}`} onRetry={() => setWorkersAttempt((n) => n + 1)} />}
      {workersReady && !workers.some((w) => w.isActive) && <p className="text-sm text-ink-600">Add an active worker before requesting leave.</p>}
      {desktop ? <SuccessRegion message={success} /> : <PhoneToast message={success} onDone={() => setSuccess(null)} />}
      {error && <ActionFailure message={error} />}
      {loading ? <LoadingState label="Loading leave requests..." /> : loadError ? <LoadError message={loadError} onRetry={() => setAttempt((n) => n + 1)} /> : shown.length ? <>
        <div className="leave-list-caption"><span>{shown.length} {shown.length === 1 ? "request" : "requests"}{!chip && count("Pending") > 0 ? " · Pending first" : ""}</span><span>Duration includes start and end dates</span></div>
        {desktop ? <LeaveTable {...actions} /> : <LeaveList {...actions} />}
      </> : <p className="leave-empty">No leave requests match these filters.</p>}
      <LeaveBalances compact refreshKey={attempt} workerId={workerId ? Number(workerId) : undefined} />
      <Dialog open={reportOpen} onClose={() => setReportOpen(false)} title="Monthly leave report" variant={desktop ? "center" : "sheet"}>
        <p className="my-3 text-sm text-ink-600">Download requests for {workers.find((w) => String(w.id) === workerId)?.fullName ?? "all workers"}. Status tabs do not limit the report.</p>
        <LeaveReport bare workers={workers} workerId={workerId} disabled={pending || !workersReady} onDone={(m) => { setReportOpen(false); setSuccess(m); }} onError={(m) => { setReportOpen(false); setError(m); }} />
      </Dialog>
      {user && formOpen && (desktop ? <LeaveFormDialog workers={workers} pending={pending} error={formError} fieldErrors={fieldErrors} onSubmit={submit} onClose={() => setFormOpen(false)} /> : <LeaveFormSheet workers={workers} pending={pending} error={formError} fieldErrors={fieldErrors} onSubmit={submit} onClose={() => setFormOpen(false)} />)}
      {photoRow && <LeavePhotoDialog row={photoRow} onClose={() => setPhotoRow(null)} />}
      <Dialog open={!!decision} onClose={() => { if (!pending) setDecision(null); }} title={decision?.kind === "approve" ? "Approve leave request" : "Reject leave request"} variant={desktop ? "center" : "sheet"}>
        {decision && <div className="leave-decision-content">
          <p className="font-semibold">{decision.row.workerName} <span className="text-sm font-normal text-ink-600">{decision.row.workerCode}</span></p>
          <p>{decision.row.leaveType} · {formatDisplayDate(decision.row.startDate)} – {formatDisplayDate(decision.row.endDate)}</p>
          <p><strong>{decision.row.days} {decision.row.days === 1 ? "day" : "days"}</strong> · Current status: {decision.row.status}</p>
          {decision.row.endDate < dubaiDate() && <p className="leave-past-date">These leave dates have already passed.</p>}
          {decision.kind === "reject" && <label className="block text-sm font-medium">Reason <span className="font-normal text-ink-600">(optional)</span><textarea className="mt-1 w-full rounded-md border border-ink-300 p-3" rows={3} maxLength={1000} value={reason} disabled={pending} onChange={(e) => setReason(e.target.value)} /><span className="block text-xs font-normal text-ink-600">Saved in the decision audit record.</span></label>}
          <div className="flex justify-end gap-2"><Button variant="secondary" disabled={pending} onClick={() => setDecision(null)}>Cancel</Button><Button variant={decision.kind === "reject" ? "danger" : "primary"} disabled={pending} onClick={() => void act(decision.kind, decision.row)}>{pending ? "Saving..." : decision.kind === "approve" ? "Approve" : "Reject"}</Button></div>
        </div>}
      </Dialog>
      <ConfirmDialog open={!!confirmation} title="Delete leave request" message={confirmation ? `Delete ${confirmation.leaveType} for ${confirmation.workerName} (${formatDisplayDate(confirmation.startDate)} to ${formatDisplayDate(confirmation.endDate)}) permanently? This cannot be undone.` : ""} confirmLabel="Delete" pending={pending} onConfirm={() => { if (confirmation) void act("delete", confirmation); }} onCancel={() => setConfirmation(null)} />
    </section>
  );
}
