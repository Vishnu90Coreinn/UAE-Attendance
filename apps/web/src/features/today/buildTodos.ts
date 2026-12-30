import type { CurrentUser } from "../../api/auth";
import type { StaffLeave } from "../../api/staff";
import { can } from "../../permissions";
import { dayMonth, daysBetween, dubaiDate, invoiceTotals, money, nothingRecorded, plural, shortDay, siteClosed } from "../dashboard/helpers";
import type { DashboardData } from "../dashboard/useDashboardData";

export type TodoGroup = "late" | "due" | "soon";
export type TodoKind = "Approvals" | "Money" | "Payroll" | "People";

/** A decision that can be taken on the row itself. */
export type TodoDecision =
  | { type: "leave"; id: number; name: string }
  | { type: "staffLeave"; request: StaffLeave }
  | { type: "attendance"; date: string };

export interface Todo {
  key: string;
  group: TodoGroup;
  kind: TodoKind;
  title: string;
  detail?: string;
  amount?: string;
  /** The screen that deals with it, and what the button that goes there says. */
  to: string;
  open: string;
  decision?: TodoDecision;
}

const aed = (n: number) => `AED ${money.format(n)}`;

/** Everything waiting on the signed-in manager, from the figures the dashboard already loads. */
export function buildTodos(data: DashboardData, user: CurrentUser | null | undefined): Todo[] {
  const { trend, waiting, leave, staffLeave, staff, invoices, attention, payroll } = data;
  const todayDate = dubaiDate();
  const today = trend.status === "ready" ? trend.value[trend.value.length - 1] : null;
  const office = staff.status === "ready" ? staff.value : null;
  const unmarked = !!today && today.total > 0 && !siteClosed(today) && nothingRecorded(today);
  const owed = invoices.status === "ready" ? invoiceTotals(invoices.value) : null;
  const fin = attention.status === "ready" ? attention.value : null;
  const todos: Todo[] = [];

  if (owed && owed.overdueCount > 0) {
    const oldest = daysBetween(owed.unpaid[0].dueDate, owed.today);
    todos.push({ key: "invoices", group: "late", kind: "Money", title: `${plural(owed.overdueCount, "invoice", "invoices")} overdue`, detail: `${owed.overdueCount > 1 ? "Oldest " : ""}${plural(oldest, "day", "days")} late`, amount: aed(owed.overdue), to: "/invoices", open: "View invoices" });
  }
  if (fin && fin.overdueBills.count > 0) todos.push({ key: "bills", group: "late", kind: "Money", title: `${plural(fin.overdueBills.count, "supplier bill", "supplier bills")} overdue`, detail: "To pay", amount: aed(fin.overdueBills.amount), to: "/finance/bills", open: "View bills" });
  const cheque = (key: string, group: TodoGroup, item: { count: number; amount: number } | undefined, title: (cheques: string) => string, detail?: string) => {
    if (item && item.count > 0) todos.push({ key, group, kind: "Money", title: title(plural(item.count, "cheque", "cheques")), detail, amount: aed(item.amount), to: "/finance/cheques", open: "View cheques" });
  };
  cheque("cheques", "late", fin?.notCleared, (n) => `${n} past date and not cleared`);
  cheque("deposit", "due", fin?.toDeposit, (n) => `${n} to deposit`, "Received, dated today or earlier");

  const overdrawn = payroll.status === "ready" && payroll.value.status === "Draft" ? payroll.value.lines.filter((l) => l.netPay < 0) : [];
  if (overdrawn.length > 0) {
    todos.push({ key: "overdrawn", group: "due", kind: "Payroll", title: "Payroll cannot be finalised", detail: overdrawn.length === 1 ? `${overdrawn[0].workerName}: deductions are ${aed(-overdrawn[0].netPay)} more than pay` : `${overdrawn.length} workers have deductions larger than their pay`, to: "/deductions", open: "Fix deductions" });
  }
  if (unmarked) todos.push({ key: "unmarked", group: "due", kind: "People", title: "Attendance not marked today", detail: plural(today!.total, "site worker", "site workers"), to: "/attendance", open: "Mark attendance" });

  const range = (a: string, b: string) => (a === b ? dayMonth(a) : `${dayMonth(a)} – ${dayMonth(b)}`);
  const age = (since: string) => (daysBetween(since, todayDate) > 2 ? ` · waiting ${daysBetween(since, todayDate)} days` : "");
  if (waiting.status === "ready") {
    for (const d of waiting.value.submitted) {
      todos.push({ key: `d-${d.date}`, group: "due", kind: "Approvals", title: `Attendance for ${shortDay(d.date)} to approve`, detail: `${plural(d.count, "entry", "entries")}${age(d.date)}`, to: "/attendance", open: "Review", decision: can(user, "attendance.approve") ? { type: "attendance", date: d.date } : undefined });
    }
  }
  const requests = [
    ...(leave.status === "ready" ? leave.value.map((r) => ({ r, name: r.workerName, key: `l-${r.id}`, to: "/leave", decision: can(user, "leave.approve") ? ({ type: "leave", id: r.id, name: r.workerName } as TodoDecision) : undefined })) : []),
    ...(staffLeave.status === "ready" ? staffLeave.value.map((r) => ({ r, name: r.name, key: `s-${r.id}`, to: "/staff-leave", decision: can(user, "staffLeave.approve") ? ({ type: "staffLeave", request: r } as TodoDecision) : undefined })) : []),
  ]
    .map((x) => ({ ...x, since: (x.r.createdUtc ?? todayDate).slice(0, 10) }))
    .sort((a, b) => a.since.localeCompare(b.since));
  for (const { r, name, key, to, since, decision } of requests) {
    const passed = r.endDate < todayDate;
    todos.push({ key, group: passed ? "late" : "due", kind: "Approvals", title: `Leave request from ${name}`, detail: `${r.leaveType} · ${range(r.startDate, r.endDate)}${passed ? " · dates have passed" : age(since)}`, to, open: "View", decision });
  }

  if (office && office.missingSignOut + office.outsideOffice > 0) todos.push({ key: "office", group: "due", kind: "People", title: `${plural(office.missingSignOut + office.outsideOffice, "office sign-in", "office sign-ins")} to check`, to: "/staff", open: "Check" });
  if (fin) {
    if (fin.pendingApprovals > 0) todos.push({ key: "expenses", group: "due", kind: "Approvals", title: `${plural(fin.pendingApprovals, "staff expense", "staff expenses")} to approve`, to: "/finance/expenses?view=pending&period=all", open: "Review" });
    if (fin.openMonth && can(user, "finance.setup.monthLock")) todos.push({ key: "month", group: "soon", kind: "Money", title: `Lock ${fin.openMonth}`, detail: "The month is over", to: "/finance/setup#month-lock", open: "Lock month" });
    if (fin.billsDueSoon.count > 0) todos.push({ key: "soon", group: "soon", kind: "Money", title: `${plural(fin.billsDueSoon.count, "bill", "bills")} due in the next 7 days`, amount: aed(fin.billsDueSoon.amount), to: "/finance/bills", open: "View bills" });
    cheque("cheques-fund", "due", fin.issuedDueSoon, (n) => `${n} to fund within 7 days`, "You wrote these; keep funds in the bank");
    cheque("cheques-soon", "soon", fin.receivedDueSoon, (n) => `${n} received, dated in the next 7 days`);
    if (fin.vatPeriodConfirmed !== false && fin.vatDaysLeft <= 45) todos.push({ key: "vat", group: fin.vatDaysLeft <= 14 ? "due" : "soon", kind: "Money", title: `VAT return for ${fin.vatPeriod}`, detail: `Estimated deadline ${dayMonth(fin.vatDue)} · ${plural(fin.vatDaysLeft, "day", "days")} left`, to: "/finance/vat", open: "Open VAT" });
  }
  return todos;
}
