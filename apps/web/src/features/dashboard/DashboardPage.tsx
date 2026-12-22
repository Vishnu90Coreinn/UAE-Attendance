import { isHiddenOnPhone } from "../../components/navItems";
import { useState, type ReactNode } from "react";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { Banknote, CalendarPlus, ClipboardCheck, FilePlus2, FileText, HardHat, Landmark, UserPlus } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { can } from "../../permissions";
import { useDashboardData } from "./useDashboardData";
import { AttendanceChart, KpiRow, MoneyChart, PageHeader, SpendingDonut, TodoList, type Figure, type Todo } from "./panels";
import { dayMonth, daysBetween, dubaiDate, invoiceTotals, money, monthName, nothingRecorded, plural, type QuickAction, shortDay, siteClosed } from "./helpers";

/** `count` months ending with `month`, newest first. */
function recentMonths(month: string, count: number): string[] {
  const [y, m] = month.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7));
}

function greeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Dubai",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date()),
  );
  if (hour < 12) return "Good morning";
  return hour < 18 ? "Good afternoon" : "Good evening";
}

/**
 * Manager and Administrator home: four headline figures, money charts, then attendance beside the short to-do list.
 */
export function DashboardPage() {
  const { user } = useAuth();
  const desktop = useIsDesktop();
  const seesFinance = can(user, "finance.overview.view");
  const seesInvoices = can(user, "invoices.view");
  const seesPayroll = can(user, "payroll.view");
  const { trend, waiting, leave, payroll, staffPayroll, prevPayroll, prevStaffPayroll, staff, staffLeave, invoices, finance, attention, updatedAt, refreshing, refresh } =
    useDashboardData({ finance: seesFinance });
  const canRecord = can(user, "attendance.edit");
  const [period, setPeriod] = useState(() => dubaiDate().slice(0, 7));
  const canPickPeriod = can(user, "finance.reports.view");

  const todayDate = dubaiDate();
  const today = trend.status === "ready" ? trend.value[trend.value.length - 1] : null;
  const office = staff.status === "ready" ? staff.value : null;
  const closed = !!today && siteClosed(today);
  const unmarked = !!today && today.total > 0 && !closed && nothingRecorded(today);
  /** Everybody on the site list has a mark for today. */
  const marked = !!today && today.total > 0 && today.notRecorded === 0;
  const owed = invoices.status === "ready" ? invoiceTotals(invoices.value) : null;
  const fin = attention.status === "ready" ? attention.value : null;

  /* ---- what needs you ---- */
  const todos: Todo[] = [];
  if (owed && owed.overdueCount > 0) {
    const oldest = daysBetween(owed.unpaid[0].dueDate, owed.today);
    todos.push({ key: "invoices", tone: "bad", title: `${plural(owed.overdueCount, "invoice", "invoices")} overdue`, detail: `AED ${money.format(owed.overdue)} · ${owed.overdueCount > 1 ? "oldest " : ""}${plural(oldest, "day", "days")} late`, to: "/invoices" });
  }
  if (fin && fin.overdueBills.count > 0) todos.push({ key: "bills", tone: "bad", title: `${plural(fin.overdueBills.count, "supplier bill", "supplier bills")} overdue`, detail: `AED ${money.format(fin.overdueBills.amount)} to pay`, to: "/finance/bills" });
  if (fin && fin.overdueCheques.count > 0) todos.push({ key: "cheques", tone: "bad", title: `${plural(fin.overdueCheques.count, "cheque", "cheques")} past date and not cleared`, detail: `AED ${money.format(fin.overdueCheques.amount)}`, to: "/finance/cheques" });
  if (unmarked) todos.push({ key: "unmarked", tone: "warn", title: "Attendance not marked today", detail: `${plural(today!.total, "site worker", "site workers")}`, to: "/attendance" });

  const range = (a: string, b: string) => (a === b ? dayMonth(a) : `${dayMonth(a)} – ${dayMonth(b)}`);
  const waited = (since: string, ends?: string) => (ends && ends < todayDate ? "bad" : "warn") as Todo["tone"];
  const age = (since: string) => (daysBetween(since, todayDate) > 2 ? ` · waiting ${daysBetween(since, todayDate)} days` : "");
  const requests = [
    ...(leave.status === "ready" ? leave.value.map((r) => ({ r, name: r.workerName, key: `l-${r.id}`, to: "/leave" })) : []),
    ...(staffLeave.status === "ready" ? staffLeave.value.map((r) => ({ r, name: r.name, key: `s-${r.id}`, to: "/staff-leave" })) : []),
  ]
    .map((x) => ({ ...x, since: (x.r.createdUtc ?? todayDate).slice(0, 10) }))
    .sort((a, b) => a.since.localeCompare(b.since));
  if (waiting.status === "ready") {
    for (const d of waiting.value.submitted) {
      todos.push({ key: `d-${d.date}`, tone: "warn", title: `Attendance for ${shortDay(d.date)} to approve`, detail: `${plural(d.count, "entry", "entries")}${age(d.date)}`, to: "/attendance" });
    }
  }
  for (const { r, name, key, to, since } of requests) {
    todos.push({ key, tone: waited(since, r.endDate), title: `Leave request from ${name}`, detail: `${r.leaveType} · ${range(r.startDate, r.endDate)}${r.endDate < todayDate ? " · dates have passed" : age(since)}`, to });
  }
  if (office && office.missingSignOut + office.outsideOffice > 0) todos.push({ key: "office", tone: "warn", title: `${plural(office.missingSignOut + office.outsideOffice, "office sign-in", "office sign-ins")} to check`, to: "/staff" });
  if (fin) {
    if (fin.pendingApprovals > 0) todos.push({ key: "expenses", tone: "warn", title: `${plural(fin.pendingApprovals, "staff expense", "staff expenses")} to approve`, to: "/finance/expenses?view=pending&period=all" });
    if (fin.openMonth && can(user, "finance.setup.monthLock")) todos.push({ key: "month", tone: "info", title: `Lock ${fin.openMonth}`, detail: "The month is over", to: "/finance/setup#month-lock" });
    if (fin.billsDueSoon.count > 0) todos.push({ key: "soon", tone: "info", title: `${plural(fin.billsDueSoon.count, "bill", "bills")} due in the next 7 days`, detail: `AED ${money.format(fin.billsDueSoon.amount)}`, to: "/finance/bills" });
    if (fin.chequesDueSoon.count > 0) todos.push({ key: "cheques-soon", tone: "info", title: `${plural(fin.chequesDueSoon.count, "cheque", "cheques")} dated in the next 7 days`, detail: `AED ${money.format(fin.chequesDueSoon.amount)}`, to: "/finance/cheques" });
    if (fin.vatPeriodConfirmed !== false && fin.vatDaysLeft <= 45) todos.push({ key: "vat", tone: fin.vatDaysLeft <= 14 ? "warn" : "info", title: `VAT return for ${fin.vatPeriod}`, detail: `Estimated deadline ${dayMonth(fin.vatDue)} · ${plural(fin.vatDaysLeft, "day", "days")} left`, to: "/finance/vat" });
  }
  const todoSources = [trend, waiting, leave, staffLeave, staff, invoices, attention];

  /* ---- people, today ---- */
  const siteText = !today ? "" : closed ? (today.holiday ? "Holiday" : "Sunday off") : unmarked ? "Not marked yet" : `${today.present} of ${today.total} on site`;
  /** Site and office side by side, so neither reads as the whole head-count. */
  const count = (value: ReactNode, total: number | undefined, label: string) => (
    <span className="block">
      <span className="block">
        {value}
        {total !== undefined && <span className="text-base font-medium text-ink-500"> / {total}</span>}
      </span>
      <span className="block font-sans text-sm font-normal text-ink-600">{label}</span>
    </span>
  );
  const officeClosed = !!office?.dayType && office.signedIn === 0;
  const headcount = (
    <span className="grid grid-cols-2 gap-3">
      {!today ? null : closed ? count("Off", undefined, today.holiday ? "Site holiday" : "Site, Sunday") : unmarked ? count("–", today.total, "Site not marked") : count(today.present, today.total, "On site")}
      {!office || office.total === 0 ? null : officeClosed ? count("Off", undefined, "Office closed") : count(office.signedIn, office.total, "In office")}
    </span>
  );

  /* ---- headline figures ---- */
  const whole = (n: number) => `${n < 0 ? "−" : ""}${money.format(Math.abs(n))}`;
  const figures: Figure[] = [];
  if (seesFinance) {
    const f = finance.status === "ready" ? finance.value : null;
    const of = (kind: string) => f?.accounts.filter((x) => x.kind === kind).reduce((t, x) => t + x.balance, 0) ?? 0;
    figures.push({ key: "cash", label: "Cash and bank", to: "/finance/accounts", icon: Landmark, tone: f && f.totalBalance < 0 ? "bad" : "plain", state: finance.status, unit: "AED", value: whole(f?.totalBalance ?? 0), note: f ? `Bank ${whole(of("Bank"))} · cash ${whole((f.totalBalance ?? 0) - of("Bank"))}` : undefined });
  }
  if (seesInvoices) {
    const late = owed && owed.overdueCount > 0 ? daysBetween(owed.unpaid[0].dueDate, owed.today) : 0;
    figures.push({ key: "owed", label: "Owed to you", to: "/invoices", icon: FileText, tone: late > 0 ? "warn" : "plain", state: invoices.status, unit: "AED", value: whole(owed?.outstanding ?? 0), note: late > 0 ? <span className="font-medium text-red-800">{plural(late, "day", "days")} overdue</span> : owed ? plural(owed.openCount, "open invoice", "open invoices") : undefined });
  }
  figures.push({ key: "today", label: "On the job today", to: "/attendance", icon: HardHat, tone: unmarked ? "warn" : "plain", state: trend.status, value: headcount });
  if (seesPayroll) {
    const states = [payroll.status, staffPayroll.status];
    const net = payroll.status === "ready" ? payroll.value.totals.netPay + (staffPayroll.status === "ready" ? staffPayroll.value.totalNet : 0) : 0;
    const before = prevPayroll.status === "ready" ? prevPayroll.value.totals.netPay + (prevStaffPayroll.status === "ready" ? prevStaffPayroll.value.totalNet : 0) : 0;
    let note: string | undefined;
    if (payroll.status === "ready") {
      const last = prevPayroll.status === "ready" && before > 0 ? { name: monthName(prevPayroll.value.period), draft: prevPayroll.value.status === "Draft" } : null;
      // A percentage is only fair between two finished payrolls; a draft still moves.
      const change = last && !last.draft && payroll.value.status !== "Draft" ? ` · ${net >= before ? "up" : "down"} ${Math.abs(((net - before) / before) * 100).toFixed(1)}% on ${last.name}` : last ? ` · ${last.name}: ${money.format(before)}` : "";
      note = `${payroll.value.status}${change}`;
    }
    figures.push({ key: "payroll", label: "Net payroll", to: "/payroll", icon: Banknote, state: states.includes("loading") ? "loading" : states.includes("error") ? "error" : "ready", unit: "AED", value: whole(net), note });
  }
  const allActions: QuickAction[] = [
    ...(canRecord ? [{ to: "/attendance", label: marked ? "Attendance marked" : "Mark attendance", icon: ClipboardCheck, done: marked }] : []),
    ...(can(user, "workers.create") ? [{ to: "/workers?new=1", label: "Add worker", icon: UserPlus }] : []),
    ...(can(user, "invoices.create") ? [{ to: "/invoices?new=1", label: "New invoice", icon: FilePlus2 }] : []),
    ...(can(user, "leave.create") ? [{ to: "/leave?new=1", label: "New leave", icon: CalendarPlus }] : []),
  ];
  const actions = allActions.filter((action) => desktop || !user || !isHiddenOnPhone(user, action.to));

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <PageHeader
        date={new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", dateStyle: "full" }).format(new Date())}
        title={`${greeting()}${user ? `, ${user.username}` : ""}`}
        actions={actions}
        updatedAt={updatedAt}
        refreshing={refreshing}
        onRefresh={refresh}
      />
      <KpiRow figures={figures} />
      {seesFinance && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <MoneyChart state={finance} onPick={canPickPeriod ? setPeriod : undefined} />
          <SpendingDonut state={finance} period={period} onPeriod={setPeriod} months={recentMonths(todayDate.slice(0, 7), 12)} today={todayDate} canPick={canPickPeriod} />
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <AttendanceChart state={trend} todayText={siteText} />
        <TodoList items={todos} loading={todoSources.some((s) => s.status === "loading")} failed={todoSources.some((s) => s.status === "error")} />
      </div>
    </section>
  );
}
