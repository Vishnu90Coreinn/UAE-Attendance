import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, CheckCircle2, ChevronRight, RotateCw, X } from "lucide-react";
import { approveAttendance } from "../../api/attendance";
import { ApiError } from "../../api/client";
import { approveFinExpense, listFinEntries, rejectFinExpense, type FinEntry } from "../../api/finance";
import { approveLeave, rejectLeave } from "../../api/leave";
import { listExpiringDocuments, type ExpiringDocument } from "../../api/workers";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useAuth } from "../../contexts/AuthContext";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { can } from "../../permissions";
import { Button, Card, EmptyState, LoadingState, cx, notify } from "../../ui";
import { announceAttendanceSummaryChanged } from "../attendance/useAttendanceSummary";
import { useDashboardData } from "../dashboard/useDashboardData";
import { dayMonth, money } from "../dashboard/helpers";
import { VoidDialog } from "../finance/VoidDialog";
import { DecisionDialog } from "../staff/LeaveDecisions";
import { buildTodos, type Todo, type TodoGroup, type TodoKind } from "./buildTodos";
import { announceDecision } from "./useDecisionTick";
import { dubaiDate } from "../dashboard/helpers";
import "./today.css";

const GROUPS: { key: TodoGroup; label: string; description: string }[] = [
  { key: "late", label: "Overdue", description: "Past dates and unresolved requests" },
  { key: "due", label: "Action required", description: "Ready for review or follow-up" },
  { key: "soon", label: "Upcoming", description: "Dates to plan for" },
];
const KIND_LABELS = { All: "All items", Approvals: "Approvals", Money: "Finance", Payroll: "Payroll", People: "Workforce" };

/** A row on this page is either one of the shared to-dos or one staff expense with its own decision. */
type Row = Todo & { expense?: FinEntry };

/** Staff expenses one by one, so each can be decided here. Null until read, or if it cannot be read. */
function usePendingList(enabled: boolean, version: number): FinEntry[] | null {
  const [list, setList] = useState<FinEntry[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    Promise.resolve()
      .then(() => listFinEntries("Expense", { status: "Pending" }))
      .then((r) => !cancelled && setList(r?.items ?? null))
      .catch(() => !cancelled && setList(null));
    return () => {
      cancelled = true;
    };
  }, [enabled, version]);
  return list;
}

/** Identity documents expired or expiring within a month, for those who keep the records. */
function useExpiringDocuments(enabled: boolean): ExpiringDocument[] {
  const [list, setList] = useState<ExpiringDocument[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    Promise.resolve()
      .then(() => listExpiringDocuments())
      .then((r) => !cancelled && setList(r ?? []))
      .catch(() => !cancelled && setList([]));
    return () => {
      cancelled = true;
    };
  }, [enabled]);
  return list;
}

function documentRow(d: ExpiringDocument): Row {
  const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
  const when = d.daysLeft < 0 ? `expired ${days(-d.daysLeft)} ago` : d.daysLeft === 0 ? "expires today" : `expires in ${days(d.daysLeft)}`;
  return {
    key: `doc-${d.workerId}-${d.document}`,
    group: d.daysLeft < 0 ? "late" : d.daysLeft <= 7 ? "due" : "soon",
    kind: "People",
    title: `${d.document} of ${d.workerName} ${when}`,
    detail: `${d.workerCode} · ${dayMonth(d.expiry)} ${d.expiry.slice(0, 4)}`,
    to: `/workers/${d.workerId}?tab=documents`,
    open: "Open documents",
  };
}

/** Whether the row has buttons that decide it, not only one that opens it. */
const hasDecision = (row: Row) => !!(row.decision || row.expense);

/** Everything waiting on the signed-in manager, worst first, decided on the spot where it can be. */
export function TodayPage() {
  const { user } = useAuth();
  const desktop = useIsDesktop();
  const data = useDashboardData({ finance: can(user, "finance.overview.view") });
  const approvesExpenses = can(user, "finance.expenses.approve");
  const [version, setVersion] = useState(0);
  const pending = usePendingList(approvesExpenses, version);
  const [tab, setTab] = useState<TodoKind | "All">("All");
  const [busy, setBusy] = useState<{ key: string; approve: boolean } | null>(null);
  /** A decision that cannot be taken back from here, or covers many entries, is asked about first. */
  const [asking, setAsking] = useState<{ row: Row; approve: boolean; title: string; message: string; confirmLabel: string; action: () => Promise<unknown>; done: string } | null>(null);
  const [decided, setDecided] = useState<string[]>([]);
  const [rejecting, setRejecting] = useState<FinEntry | null>(null);
  const [staffAsking, setStaffAsking] = useState<{ row: Row; approve: boolean } | null>(null);

  const documents = useExpiringDocuments(can(user, "workers.edit"));
  const shared: Row[] = [...buildTodos(data, user), ...documents.map(documentRow)];
  const rows: Row[] = (approvesExpenses && pending
    ? [
        ...shared.filter((t) => t.key !== "expenses"),
        ...pending.map((e): Row => ({ key: `e-${e.id}`, group: "due", kind: "Approvals", title: `Expense from ${e.party}`, detail: `${e.categoryName} · ${dayMonth(e.entryDate)} · ${e.entryNo}`, amount: `AED ${money.format(e.amount)}`, to: "/finance/expenses?view=pending&period=all", open: "View", expense: e })),
      ]
    : shared
  ).filter((t) => !decided.includes(t.key));

  const sources = [data.trend, data.waiting, data.leave, data.staffLeave, data.staff, data.invoices, data.attention, data.payroll];
  const loading = sources.some((s) => s.status === "loading");
  const failed = sources.some((s) => s.status === "error");
  const kinds = (["Approvals", "Money", "Payroll", "People"] as const).filter((k) => rows.some((r) => r.kind === k));
  const current = tab !== "All" && kinds.includes(tab) ? tab : "All";
  const shown = rows.filter((r) => current === "All" || r.kind === current);
  // The same things the menu and the bell count, said here so the two numbers are not a puzzle.
  const toDecide = rows.filter((r) => r.decision || r.expense).length;

  const date = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dubai" }).format(new Date(`${dubaiDate()}T12:00:00+04:00`));

  /** The row has been decided: take it off at once, then bring the figures and menu counts up to date. */
  function settle(key: string, message: string) {
    setDecided((d) => [...d, key]);
    notify.success(message);
    announceDecision();
    setVersion((v) => v + 1);
    data.refresh();
  }

  async function run(row: Row, approve: boolean, action: () => Promise<unknown>, message: string) {
    setBusy({ key: row.key, approve });
    try {
      await action();
      settle(row.key, message);
    } catch (e) {
      notify.error(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
      // Someone else may have decided it first.
      data.refresh();
      setVersion((v) => v + 1);
    } finally {
      setBusy(null);
    }
  }

  function buttons(row: Row) {
    const off = busy !== null;
    const mine = busy?.key === row.key ? busy : null;
    const open = <Link to={row.to} className="today-open" aria-label={`${row.open}: ${row.title}`}>{row.open}<ChevronRight aria-hidden="true" size={15} /></Link>;
    const pair = (approve: () => void, reject: () => void, approveLabel = "Approve") => (
      <>
        <Button variant="ghost" size="sm" className="today-decision" disabled={off} aria-label={`Reject: ${row.title}`} onClick={reject}>{mine && !mine.approve ? "Rejecting..." : "Reject"}</Button>
        <Button size="sm" icon={Check} className="today-decision" disabled={off} aria-label={`${approveLabel}: ${row.title}`} onClick={approve}>{mine?.approve ? "Approving..." : approveLabel}</Button>
      </>
    );
    const expense = row.expense;
    if (expense) {
      return pair(() => void run(row, true, () => approveFinExpense(expense.id), `${expense.entryNo} approved.`), () => setRejecting(expense));
    }
    const d = row.decision;
    if (d?.type === "leave") {
      return pair(
        () => void run(row, true, () => approveLeave(d.id), `Leave for ${d.name} approved.`),
        () => setAsking({ row, approve: false, title: "Reject leave request", message: `Reject the request from ${d.name}? ${row.detail ?? ""}`, confirmLabel: "Reject", action: () => rejectLeave(d.id), done: `Leave for ${d.name} rejected.` }),
      );
    }
    if (d?.type === "staffLeave") return pair(() => setStaffAsking({ row, approve: true }), () => setStaffAsking({ row, approve: false }));
    if (d?.type === "attendance") {
      return (
        <>
          {open}
          <Button variant="secondary" size="sm" icon={Check} className="today-decision" disabled={off} aria-label={`Approve all: ${row.title}`}
            onClick={() => setAsking({ row, approve: true, title: "Approve all attendance", message: `Approve every waiting entry for ${dayMonth(d.date)}? ${row.detail ?? ""}`, confirmLabel: "Approve all", action: async () => { await approveAttendance(d.date); announceAttendanceSummaryChanged(); }, done: "Attendance approved." })}>
            {mine ? "Approving..." : "Approve all"}
          </Button>
        </>
      );
    }
    return open;
  }

  const rejectingKey = rejecting ? `e-${rejecting.id}` : "";

  return (
    <section className="today-workspace">
      <header className="today-header">
        <div className="today-heading-line">
          <h1>Today</h1>
          <p className="today-date">{date}</p>
        </div>
        <p className="today-summary" role="status">{loading ? "Loading items requiring attention..." : rows.length === 0 && !failed ? "No items requiring attention." : <><span className="today-total"><strong>{rows.length}</strong> {rows.length === 1 ? "item" : "items"} requiring attention</span><span aria-hidden="true" className="today-summary-divider">/</span><span className={cx("today-approval-total", toDecide > 0 && "today-approval-total--pending")}><strong>{toDecide}</strong> pending {toDecide === 1 ? "approval" : "approvals"}</span></>}</p>
      </header>
      {failed && (
        <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          Some of this list could not be loaded.
          <Button variant="secondary" icon={RotateCw} disabled={data.refreshing} onClick={() => { data.refresh(); setVersion((v) => v + 1); }}>
            {data.refreshing ? "Trying..." : "Try again"}
          </Button>
        </div>
      )}
      {kinds.length > 1 && (
        <div role="group" aria-label="Filter" className="today-filters">
          {(["All", ...kinds] as const).map((k) => (
            <button key={k} type="button" aria-pressed={k === current} onClick={() => setTab(k)}>
              {KIND_LABELS[k]} <span className={cx("today-filter-count", k === "Approvals" && "today-filter-count--approvals")}>{k === "All" ? rows.length : rows.filter((r) => r.kind === k).length}</span>
            </button>
          ))}
        </div>
      )}
      {loading && rows.length === 0 && <LoadingState label="Loading..." />}
      {!loading && rows.length === 0 && !failed && (
        <Card><EmptyState icon={CheckCircle2} title="All clear" description="New requests and due dates appear here by themselves." /></Card>
      )}
      {GROUPS.map((group) => {
        const items = shown.filter((r) => r.group === group.key);
        if (items.length === 0) return null;
        return (
          <section key={group.key} aria-label={group.label} className={`today-group today-group--${group.key}`}>
            <div className="today-group-heading">
              <h2><span className="today-priority-dot" aria-hidden="true" />{group.label}<span className="today-group-count">{items.length}</span></h2>
              <p>{group.description}</p>
            </div>
            <ul className="today-list">
              {items.map((row) => (
                <li key={row.key} aria-label={row.title} className="today-row">
                  <div className="today-item">
                    <span className="today-category">{KIND_LABELS[row.kind]}</span>
                    <Link to={row.to} className="today-title">{row.title}</Link>
                    {row.detail && <span className="today-detail">{row.detail}</span>}
                  </div>
                  <div className="today-value">{row.amount}</div>
                  <div className={cx("today-actions", hasDecision(row) && "today-actions--decision")}>{buttons(row)}</div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <ConfirmDialog
        open={!!asking}
        title={asking?.title ?? ""}
        message={asking?.message ?? ""}
        confirmLabel={asking?.confirmLabel ?? ""}
        confirmIcon={asking?.approve ? Check : X}
        tone={asking?.approve ? "primary" : "danger"}
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          if (!asking) return;
          setAsking(null);
          void run(asking.row, asking.approve, asking.action, asking.done);
        }}
      />
      {rejecting && (
        <VoidDialog
          title={`Reject ${rejecting.entryNo}?`}
          message={`AED ${money.format(rejecting.amount)} to ${rejecting.party}. The reason is kept with the expense.`}
          confirmLabel="Reject"
          confirmIcon={X}
          variant={desktop ? "center" : "sheet"}
          onClose={() => setRejecting(null)}
          onConfirm={async (reason) => {
            await rejectFinExpense(rejecting.id, reason);
            setRejecting(null);
            settle(rejectingKey, "Expense rejected.");
          }}
        />
      )}
      {staffAsking?.row.decision?.type === "staffLeave" && (
        <DecisionDialog
          request={staffAsking.row.decision.request}
          approve={staffAsking.approve}
          onClose={() => setStaffAsking(null)}
          onDone={(message) => { settle(staffAsking.row.key, message); setStaffAsking(null); }}
        />
      )}
    </section>
  );
}
