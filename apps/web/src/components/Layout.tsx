import { BrandLogo } from "./BrandLogo";
import { useEffect, useState } from "react";
import { Bell, ChevronLeft, ChevronRight } from "lucide-react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { COMPANY_NAME, SHORT_NAME } from "../branding";
import { forgetDeviceOnSignOut } from "../push";
import { getPayrollSettings, type PayrollSettings } from "../api/settings";
import { can, FINANCE_VIEW_KEYS, roleLabel } from "../permissions";
import { useAuth } from "../contexts/AuthContext";
import { ChangePasswordDialog } from "../features/auth/ChangePasswordDialog";
import { useAttendanceSummary } from "../features/attendance/useAttendanceSummary";
import { useLeaveWaiting } from "../features/dashboard/useLeaveWaiting";
import { usePendingExpenses } from "../features/dashboard/usePendingExpenses";
import { useDecisionTick } from "../features/today/useDecisionTick";
import { useIsDesktop } from "../utils/useIsDesktop";
import { AccountMenu } from "./AccountMenu";
import { Breadcrumbs } from "./Breadcrumbs";
import { InnerCrumbProvider } from "./InnerCrumb";
import { activeNavItem, navItemsFor, isHiddenOnPhone } from "./navItems";
import { QuickSearch } from "./QuickSearch";
import { NotOnPhone } from "./NotOnPhone";
import { PhoneShell } from "./PhoneShell";
import { Sidebar } from "./Sidebar";

const headerButtonClass =
  "inline-flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-lg border border-transparent px-2.5 text-sm font-medium text-ink-700 hover:bg-ink-100 hover:text-ink-900";

const SIDEBAR_KEY = "hrpayroll.sidebarCollapsed";

function initialCollapsed(): boolean {
  try {
    const saved = localStorage.getItem(SIDEBAR_KEY);
    if (saved !== null) return saved === "1";
  } catch {
    // Storage may be unavailable; fall back to the screen size.
  }
  return typeof window !== "undefined" && window.innerWidth < 1100;
}

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [companySettings, setCompanySettings] =
    useState<PayrollSettings | null>(null);
  useEffect(() => {
    let cancelled = false;
    getPayrollSettings()
      .then((settings) => {
        if (!cancelled) setCompanySettings(settings);
      })
      .catch(() => {
        // Branding must not prevent use of the application; the feature screen reports any load failure.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const tabs = user ? navItemsFor(user) : [];
  const { pathname } = useLocation();
  // Each screen names the browser tab, so tabs and history are told apart.
  useEffect(() => {
    const here = activeNavItem(tabs, pathname);
    document.title = here ? `${here.label} · ${SHORT_NAME}` : `${SHORT_NAME} HR & Payroll`;
  }, [pathname, tabs]);
  const attendanceSummary = useAttendanceSummary(can(user, "attendance.view", "dashboard.view"));
  // Managers see what is waiting for them; supervisors see what was sent back to them.
  const attendanceAttention = can(user, "attendance.approve")
    ? (attendanceSummary?.submittedTotal ?? 0)
    : (attendanceSummary?.rejectedTotal ?? 0);
  // Each menu entry counts its own module; the bell counts every decision waiting, the same way the dashboard does.
  const approvesExpenses = can(user, "finance.expenses.approve");
  const manages = can(user, "attendance.approve", "leave.approve", "staffLeave.approve") || approvesExpenses;
  // The counts reload on a new screen, and when something is decided without leaving one.
  const counted = `${pathname}#${useDecisionTick()}`;
  const expensesWaiting = usePendingExpenses(approvesExpenses, counted);
  const leaveWaiting = useLeaveWaiting(manages, counted, { leave: can(user, "leave.view"), staffLeave: can(user, "staffLeave.view") });
  const decisions = (attendanceSummary?.submitted?.length ?? 0) + leaveWaiting.leave + leaveWaiting.staffLeave + expensesWaiting;
  const bell = manages
    ? { count: decisions, to: can(user, "dashboard.view") ? "/today" : "/dashboard", title: "Needs your decision", label: decisions > 0 ? `Needs your decision: ${decisions} ${decisions === 1 ? "item" : "items"}` : "Needs your decision: nothing" }
    : { count: attendanceAttention, to: "/attendance", title: "Attendance alerts", label: attendanceAttention > 0 ? `Attendance alerts: ${attendanceAttention} need attention` : "Attendance alerts: none" };
  const badges = { today: manages ? decisions : 0, attendance: attendanceAttention, leave: leaveWaiting.leave, "staff-leave": leaveWaiting.staffLeave, "finance-expenses": expensesWaiting };

  function handleSignOut() {
    forgetDeviceOnSignOut();
    logout();
    navigate("/login", { replace: true });
  }

  const [sidebarCollapsed, setSidebarCollapsed] = useState(initialCollapsed);
  function toggleSidebar() {
    setSidebarCollapsed((current) => {
      try {
        localStorage.setItem(SIDEBAR_KEY, current ? "0" : "1");
      } catch {
        // Not persisting is harmless.
      }
      return !current;
    });
  }

  const isDesktop = useIsDesktop();
  // A page the role leaves out on phones says so instead, however it was reached.
  const hiddenHere = !isDesktop && !!user && isHiddenOnPhone(user, pathname);
  const page = hiddenHere ? <NotOnPhone /> : <Outlet context={{ onPayrollSettingsChanged: setCompanySettings }} />;

  if (!isDesktop) {
    return (
      <>
        <PhoneShell
          companyName={companySettings?.companyName ?? COMPANY_NAME}
          user={user}
          attendanceAttention={attendanceAttention}
          onChangePassword={() => setChangePasswordOpen(true)}
          onSignOut={handleSignOut}
        >
          {page}
        </PhoneShell>
        <ChangePasswordDialog open={changePasswordOpen} onClose={() => setChangePasswordOpen(false)} />
      </>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-canvas text-ink-900">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:text-ink-900 focus:shadow"
      >
        Skip to main content
      </a>

      <header className="z-20 flex h-16 shrink-0 items-center gap-3 border-b border-line bg-white px-4">
        <BrandLogo fallback="/icons/favicon-48.png" alt="" width={36} height={36} className="size-9 shrink-0 rounded-lg border border-line" />
        <div className="min-w-0 max-w-[30rem] shrink">
          <p className="line-clamp-2 text-sm font-semibold leading-tight text-ink-900 lg:text-base">
            {companySettings?.companyName ?? COMPANY_NAME}
          </p>
          <p className="hidden truncate text-xs text-ink-500 sm:block">
            {companySettings?.tagline ?? "Official HR & Payroll System"}
          </p>
        </div>
        <div className="flex min-w-0 flex-1 justify-center px-2">
          <QuickSearch items={tabs} records={can(user, ...FINANCE_VIEW_KEYS)} workers={can(user, "workers.view")} clients={can(user, "invoices.view")} />
        </div>
        {user && (
          <div className="flex shrink-0 items-center gap-1.5">
            <Link
              to={bell.to}
              aria-label={bell.label}
              title={bell.title}
              className={`${headerButtonClass} relative`}
            >
              <Bell aria-hidden="true" size={18} />
              {bell.count > 0 && (
                <span aria-hidden="true" className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[0.625rem] font-bold leading-none text-ink-900 ring-2 ring-white">
                  {bell.count}
                </span>
              )}
            </Link>
            <p className="sr-only">{`Logged in as ${user.username} (${roleLabel(user.role)})`}</p>
            <AccountMenu user={user} onChangePassword={() => setChangePasswordOpen(true)} onSignOut={handleSignOut} />
          </div>
        )}
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="relative shrink-0">
          <Sidebar items={tabs} collapsed={sidebarCollapsed} badges={badges} expandAll={user?.role === "Manager"} />
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? "Expand navigation" : "Collapse navigation"}
            aria-expanded={!sidebarCollapsed}
            className="absolute -right-3 top-5 z-10 inline-flex size-8 items-center justify-center rounded-full border border-line bg-white text-ink-500 shadow-sm transition-colors hover:text-ink-900 hover:shadow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-300"
          >
            {sidebarCollapsed ? <ChevronRight aria-hidden="true" size={14} /> : <ChevronLeft aria-hidden="true" size={14} />}
          </button>
        </div>
        {/* "relative" keeps screen-reader-only elements inside this scroll area, so focusing one cannot scroll the whole app. */}
        <div className="relative min-w-0 flex-1 overflow-y-auto">
          <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[90rem] px-6 pb-8 pt-4 outline-none lg:px-8">
            <InnerCrumbProvider>
              <Breadcrumbs items={tabs} />
              {page}
            </InnerCrumbProvider>
          </main>
        </div>
      </div>

      <ChangePasswordDialog
        open={changePasswordOpen}
        onClose={() => setChangePasswordOpen(false)}
      />
    </div>
  );
}
