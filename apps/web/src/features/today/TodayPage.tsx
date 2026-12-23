import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, CheckCircle2, X } from "lucide-react";
import { approveAttendance } from "../../api/attendance";
import { ApiError } from "../../api/client";
import { approveFinExpense, listFinEntries, rejectFinExpense, type FinEntry } from "../../api/finance";
import { approveLeave, rejectLeave } from "../../api/leave";
import { useAuth } from "../../contexts/AuthContext";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { can } from "../../permissions";
import { Button, Card, EmptyState, LoadingState, PageHeader, buttonClass, cx, notify } from "../../ui";
import { announceAttendanceSummaryChanged } from "../attendance/useAttendanceSummary";
import { useDashboardData } from "../dashboard/useDashboardData";
import { dayMonth, money } from "../dashboard/helpers";
import { VoidDialog } from "../finance/VoidDialog";
import { DecisionDialog } from "../staff/LeaveDecisions";
import { buildTodos, type Todo, type TodoGroup, type TodoKind } from "./buildTodos";
import { announceDecision } from "./useDecisionTick";

const GROUPS: { key: TodoGroup; label: string; mark: string }[] = [
  { key: "late", label: "Late", mark: "bg-red-700" },
  { key: "due", label: "Needs you today", mark: "bg-amber-500" },
  { key: "soon", label: "Coming up", mark: "bg-ink-300" },
];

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

/** Everything waiting on the signed-in manager, worst first, decided on the spot where it can be. */
export function TodayPage() {
  const { user } = useAuth();
  const desktop = useIsDesktop();
  const data = useDashboardData({ finance: can(user, "finance.overview.view") });
  const approvesExpenses = can(user, "finance.expenses.approve");
  const [version, setVersion] = useState(0);
  const pending = usePendingList(approvesExpenses, version);
  const [tab, setTab] = useState<TodoKind | "All">("All");
  const [busy, setBusy] = useState<string | null>(null);
  const [decided, setDecided] = useState<string[]>([]);
  const [rejecting, setRejecting] = useState<FinEntry | null>(null);
  const [staffAsking, setStaffAsking] = useState<{ row: Row; approve: boolean } | null>(null);

  const shared: Row[] = buildTodos(data, user);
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

  /** The row has been decided: take it off at once, then bring the figures and menu counts up to date. */
  function settle(key: string, message: string) {
    setDecided((d) => [...d, key]);
    notify.success(message);
    announceDecision();
    setVersion((v) => v + 1);
    data.refresh();
  }

  async function run(row: Row, action: () => Promise<unknown>, message: string) {
    setBusy(row.key);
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
    const open = <Link to={row.to} className={buttonClass("secondary", "md", "max-sm:flex-1")} aria-label={`${row.open}: ${row.title}`}>{row.open}</Link>;
    const pair = (approve: () => void, reject: () => void, approveLabel = "Approve") => (
      <>
        <Button variant="secondary" icon={X} className="max-sm:flex-1" disabled={off} aria-label={`Reject: ${row.title}`} onClick={reject}>Reject</Button>
        <Button icon={Check} className="max-sm:flex-1" disabled={off} aria-label={`${approveLabel}: ${row.title}`} onClick={approve}>{approveLabel}</Button>
      </>
    );
    const expense = row.expense;
    if (expense) {
      return pair(() => void run(row, () => approveFinExpense(expense.id), `${expense.entryNo} approved.`), () => setRejecting(expense));
    }
    const d = row.decision;
    if (d?.type === "leave") {
      return pair(
        () => void run(row, () => approveLeave(d.id), `Leave for ${d.name} approved.`),
        () => void run(row, () => rejectLeave(d.id), `Leave for ${d.name} rejected.`),
      );
    }
    if (d?.type === "staffLeave") return pair(() => setStaffAsking({ row, approve: true }), () => setStaffAsking({ row, approve: false }));
    if (d?.type === "attendance") {
      return (
        <>
          {open}
          <Button icon={Check} className="max-sm:flex-1" disabled={off} aria-label={`Approve all: ${row.title}`}
            onClick={() => void run(row, async () => { await approveAttendance(d.date); announceAttendanceSummaryChanged(); }, "Attendance approved.")}>
            Approve all
          </Button>
        </>
      );
    }
    return open;
  }

  const rejectingKey = rejecting ? `e-${rejecting.id}` : "";

  return (
    <section className="min-w-0">
      <PageHeader
        title="Today"
        description={loading ? "Checking what is waiting." : rows.length === 0 ? "Nothing is waiting for you." : `${rows.length} ${rows.length === 1 ? "thing needs" : "things need"} you.`}
      />
      {failed && <p role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">Some of this list could not be loaded. Reload the page to try again.</p>}
      {kinds.length > 1 && (
        <div role="group" aria-label="Filter" className="mb-3 flex flex-wrap gap-2">
          {(["All", ...kinds] as const).map((k) => (
            <button key={k} type="button" aria-pressed={k === current} onClick={() => setTab(k)}
              className={cx("min-h-11 rounded-full border px-4 text-sm font-semibold md:min-h-9", k === current ? "border-brand-600 bg-brand-600 text-white" : "border-ink-300 bg-white text-ink-700 hover:bg-ink-50")}>
              {k} {k === "All" ? rows.length : rows.filter((r) => r.kind === k).length}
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
          <section key={group.key} aria-label={group.label} className="mb-5">
            <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-ink-600">{group.label} · {items.length}</h2>
            <Card className="overflow-hidden">
              <ul className="divide-y divide-line">
                {items.map((row) => (
                  <li key={row.key} aria-label={row.title} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 pr-3 sm:flex-nowrap">
                    <span aria-hidden="true" className={cx("w-1 self-stretch rounded-r", group.mark)} />
                    <span className="min-w-0 flex-1">
                      <Link to={row.to} className="block font-semibold text-ink-900 hover:underline">{row.title}</Link>
                      {row.detail && <span className="block text-[13px] text-ink-600">{row.detail}</span>}
                    </span>
                    {row.amount && <span className="shrink-0 font-semibold tabular-nums text-ink-900">{row.amount}</span>}
                    <span className="flex shrink-0 justify-end gap-2 max-sm:w-full max-sm:pl-5 sm:min-w-[14rem]">{buttons(row)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        );
      })}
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
