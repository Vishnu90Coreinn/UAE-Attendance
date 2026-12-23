import { isHiddenOnPhone } from "../../components/navItems";
import { useState } from "react";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { CalendarPlus, ClipboardCheck, FilePlus2, UserPlus } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { can } from "../../permissions";
import { useDashboardData } from "./useDashboardData";
import { AttendanceChart, MoneyChart, PageHeader, SpendingDonut } from "./panels";
import { KpiRow, useCardFacts, type Figure } from "./cards";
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
 * Manager and Administrator home: four headline figures, money charts, then attendance. What needs doing is on the Today page.
 */
export function DashboardPage() {
  const { user } = useAuth();
  const desktop = useIsDesktop();
  const seesFinance = can(user, "finance.overview.view");
  const seesInvoices = can(user, "invoices.view");
  const seesPayroll = can(user, "payroll.view");
  const { trend, payroll, staffPayroll, prevPayroll, prevStaffPayroll, staff, invoices, finance, updatedAt, refreshing, refresh } =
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

  /* ---- people, today ---- */
  const siteText = !today ? "" : closed ? (today.holiday ? "Holiday" : "Sunday off") : unmarked ? "Not marked yet" : `${today.present} of ${today.total} on site`;
  /* ---- headline figures ---- */
  const extra = useCardFacts({ reports: canPickPeriod && seesFinance, cheques: seesFinance && can(user, "finance.cheques.view") }, todayDate, updatedAt);
  const whole = (n: number) => `${n < 0 ? "−" : ""}${money.format(Math.abs(n))}`;
  const [thisMonth, lastMonth] = recentMonths(todayDate.slice(0, 7), 2);
  const figures: Figure[] = [];

  if (seesFinance) {
    const f = finance.status === "ready" ? finance.value : null;
    const bank = f?.accounts.filter((x) => x.kind === "Bank").reduce((t, x) => t + x.balance, 0) ?? 0;
    const total = f?.totalBalance ?? 0;
    const moved = extra.cashChange;
    const monthEnd = dayMonth(new Date(Date.parse(`${thisMonth}-01T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10));
    figures.push({
      key: "cash", label: "Cash and bank", to: "/finance/accounts", state: finance.status, unit: "AED", value: whole(total), alarm: total < 0,
      status: total < 0 ? { text: "Overdrawn", tone: "bad" } : undefined,
      compare: moved === null ? undefined : Math.abs(moved) < 0.005 ? `No change since ${monthEnd}` : `${moved > 0 ? "Up" : "Down"} ${money.format(Math.abs(moved))} since ${monthEnd}`,
      facts: f ? [{ label: "Bank", value: whole(bank), bad: bank < 0 }, { label: "Cash and petty cash", value: whole(total - bank) }] : undefined,
    });
  }

  if (seesInvoices) {
    const oldest = owed?.unpaid[0];
    const late = owed && owed.overdueCount > 0 && oldest ? daysBetween(oldest.dueDate, owed.today) : 0;
    figures.push({
      key: "owed", label: "Owed to you", to: "/invoices", state: invoices.status, unit: "AED", value: whole(owed?.outstanding ?? 0),
      status: late > 0 ? { text: `${plural(late, "day", "days")} late`, tone: "bad" } : owed && owed.openCount > 0 ? { text: "On time", tone: "plain" } : undefined,
      compare: !owed ? undefined : oldest ? `${plural(owed.openCount, "invoice", "invoices")}, ${late > 0 ? "oldest " : "next "}due ${dayMonth(oldest.dueDate)}` : "No unpaid invoices",
      facts: owed && owed.openCount > 0 ? [
        { label: "Overdue", value: whole(owed.overdue), bad: owed.overdue > 0 },
        extra.cheque ? { label: `Cheque due ${dayMonth(extra.cheque.dueDate)}`, value: whole(extra.cheque.amount) } : { label: "Not yet due", value: whole(owed.outstanding - owed.overdue) },
      ] : undefined,
    });
  }

  {
    const officeClosed = !!office?.dayType && office.signedIn === 0;
    const siteTotal = today && !closed ? today.total : 0;
    const officeTotal = office && !officeClosed ? office.total : 0;
    const present = (today && !closed ? today.present : 0) + (office && !officeClosed ? office.signedIn : 0);
    const worked = trend.status === "ready" ? trend.value.filter((d) => !siteClosed(d) && !nothingRecorded(d) && d.date !== today?.date) : [];
    const last = worked[worked.length - 1];
    figures.push({
      key: "today", label: "On the job today", to: "/attendance", state: trend.status,
      status: !today ? undefined : closed ? { text: "Site day off", tone: "plain" } : unmarked ? { text: "Not marked", tone: "warn" } : { text: today.notRecorded > 0 ? "Part marked" : "Marked", tone: today.notRecorded > 0 ? "warn" : "plain" },
      value: <>{present}<span className="ml-1.5 text-sm font-medium text-ink-600">of {siteTotal + officeTotal} {unmarked ? "recorded" : "present"}</span></>,
      compare: last ? `${last.present} of ${last.total} on site, ${shortDay(last.date)}` : undefined,
      facts: [
        { label: "Site", value: !today ? "–" : closed ? "Day off" : unmarked ? `– / ${today.total}` : `${today.present} / ${today.total}` },
        ...(office && office.total > 0 ? [{ label: "Office", value: officeClosed ? "Closed" : `${office.signedIn} / ${office.total}` }] : []),
      ],
    });
  }

  if (seesPayroll) {
    const states = [payroll.status, staffPayroll.status];
    const site = payroll.status === "ready" ? payroll.value : null;
    const officePay = staffPayroll.status === "ready" ? staffPayroll.value : null;
    const net = (site?.totals.netPay ?? 0) + (officePay?.totalNet ?? 0);
    const before = prevPayroll.status === "ready" ? prevPayroll.value.totals.netPay + (prevStaffPayroll.status === "ready" ? prevStaffPayroll.value.totalNet : 0) : 0;
    const name = monthName(prevPayroll.status === "ready" ? prevPayroll.value.period : lastMonth);
    figures.push({
      key: "payroll", label: `Net payroll, ${monthName(thisMonth)}`, to: "/payroll", state: states.includes("loading") ? "loading" : states.includes("error") ? "error" : "ready", unit: "AED", value: whole(net),
      status: site ? { text: site.status, tone: "plain" } : undefined,
      compare: before > 0 ? (Math.abs(net - before) < 0.005 ? `Same as ${name}` : `${net > before ? "Up" : "Down"} ${money.format(Math.abs(net - before))} on ${name}`) : undefined,
      facts: site ? [
        { label: "Basic and overtime", value: whole(site.totals.basicPay + site.totals.overtimePay + (officePay?.totalSalary ?? 0)) },
        { label: "Deductions", value: whole(-(site.totals.totalDeductions + (officePay?.totalDeductions ?? 0))) },
      ] : undefined,
    });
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
      <AttendanceChart state={trend} todayText={siteText} canMark={canRecord} />
    </section>
  );
}
