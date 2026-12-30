import { lazy, Suspense } from "react";
import { Navigate, Outlet, Route, Routes, useLocation, useOutletContext } from "react-router-dom";
import { AppToaster, LoadingState, PageEnter } from "./ui";
import { Layout } from "./components/Layout";
import { LoginPage } from "./features/auth/LoginPage";
import { ProtectedRoute } from "./features/auth/ProtectedRoute";
import { NoAccess, RequirePermission } from "./features/auth/RequirePermission";
import { can, FINANCE_SETUP_KEYS } from "./permissions";
import { isHiddenOnPhone, navItemsFor } from "./components/navItems";
import { useIsDesktop } from "./utils/useIsDesktop";
import { useAuth } from "./contexts/AuthContext";
import { NotFound } from "./pages/NotFound";

/**
 * Each screen loads on first visit, so signing in downloads only the shell and the screen being opened. The dashboard
 * is the heaviest because it pulls in the chart library.
 */
const BackupsPage = lazy(() =>
  import("./features/backups/BackupsPage").then((m) => ({ default: m.BackupsPage })),
);
const TodayPage = lazy(() =>
  import("./features/today/TodayPage").then((m) => ({ default: m.TodayPage })),
);
const DashboardPage = lazy(() =>
  import("./features/dashboard/DashboardPage").then((m) => ({ default: m.DashboardPage })),
);
const WorkersPage = lazy(() =>
  import("./features/workers/WorkersPage").then((m) => ({ default: m.WorkersPage })),
);
const WorkerProfilePage = lazy(() =>
  import("./features/workers/WorkerProfilePage").then((m) => ({ default: m.WorkerProfilePage })),
);
const AttendancePage = lazy(() =>
  import("./features/attendance/AttendancePage").then((m) => ({ default: m.AttendancePage })),
);
const PayrollPage = lazy(() =>
  import("./features/payroll/PayrollPage").then((m) => ({ default: m.PayrollPage })),
);
const DeductionsPage = lazy(() =>
  import("./features/deductions/DeductionsPage").then((m) => ({ default: m.DeductionsPage })),
);
const LeavePage = lazy(() =>
  import("./features/leave/LeavePage").then((m) => ({ default: m.LeavePage })),
);
const InvoicesPage = lazy(() =>
  import("./features/invoices/InvoicesPage").then((m) => ({ default: m.InvoicesPage })),
);
const ProgressClaimsPage = lazy(() =>
  import("./features/claims/ProgressClaimsPage").then((m) => ({ default: m.ProgressClaimsPage })),
);
const LettersPage = lazy(() =>
  import("./features/letters/LettersPage").then((m) => ({ default: m.LettersPage })),
);
const SiteProgressPage = lazy(() =>
  import("./features/progress/SiteProgressPage").then((m) => ({ default: m.SiteProgressPage })),
);
const AuditPage = lazy(() =>
  import("./features/audit/AuditPage").then((m) => ({ default: m.AuditPage })),
);
const UserPage = lazy(() =>
  import("./features/users/UserPage").then((m) => ({ default: m.UserPage })),
);
const MyAttendancePage = lazy(() =>
  import("./features/staff/MyAttendancePage").then((m) => ({ default: m.MyAttendancePage })),
);
const MyLeavePage = lazy(() =>
  import("./features/staff/MyLeavePage").then((m) => ({ default: m.MyLeavePage })),
);
const MyLettersPage = lazy(() =>
  import("./features/staff/MyLettersPage").then((m) => ({ default: m.MyLettersPage })),
);
const MyProfilePage = lazy(() =>
  import("./features/staff/MyProfilePage").then((m) => ({ default: m.MyProfilePage })),
);
const StaffAttendancePage = lazy(() =>
  import("./features/staff/StaffAttendancePage").then((m) => ({ default: m.StaffAttendancePage })),
);
const StaffLeavePage = lazy(() =>
  import("./features/staff/StaffLeavePage").then((m) => ({ default: m.StaffLeavePage })),
);
const StaffPayrollPage = lazy(() =>
  import("./features/staff/StaffPayrollPage").then((m) => ({ default: m.StaffPayrollPage })),
);
const FinanceDashboardPage = lazy(() =>
  import("./features/finance/FinanceDashboardPage").then((m) => ({ default: m.FinanceDashboardPage })),
);
const FinanceSetupPage = lazy(() =>
  import("./features/finance/FinanceSetupPage").then((m) => ({ default: m.FinanceSetupPage })),
);
const BillsPage = lazy(() =>
  import("./features/finance/BillsPage").then((m) => ({ default: m.BillsPage })),
);
const VatPage = lazy(() =>
  import("./features/finance/VatPage").then((m) => ({ default: m.VatPage })),
);
const BooksPage = lazy(() =>
  import("./features/finance/BooksPage").then((m) => ({ default: m.BooksPage })),
);
const PettyCashPage = lazy(() =>
  import("./features/finance/PettyCashPage").then((m) => ({ default: m.PettyCashPage })),
);
const MyExpensesPage = lazy(() =>
  import("./features/finance/MyExpensesPage").then((m) => ({ default: m.MyExpensesPage })),
);
const BankStatementsPage = lazy(() =>
  import("./features/finance/BankStatementsPage").then((m) => ({ default: m.BankStatementsPage })),
);
const ChequesPage = lazy(() =>
  import("./features/finance/ChequesPage").then((m) => ({ default: m.ChequesPage })),
);
const VouchersPage = lazy(() =>
  import("./features/finance/VouchersPage").then((m) => ({ default: m.VouchersPage })),
);
const PayeesPage = lazy(() =>
  import("./features/finance/PayeesPage").then((m) => ({ default: m.PayeesPage })),
);
const PartnersPage = lazy(() =>
  import("./features/finance/PartnersPage").then((m) => ({ default: m.PartnersPage })),
);
const FinanceReportsPage = lazy(() =>
  import("./features/finance/FinanceReportsPage").then((m) => ({ default: m.FinanceReportsPage })),
);
const AccountsPage = lazy(() =>
  import("./features/finance/AccountsPage").then((m) => ({ default: m.AccountsPage })),
);
const ExpensesPage = lazy(() =>
  import("./features/finance/ExpensesPage").then((m) => ({ default: m.ExpensesPage })),
);
const MonthlyExpensePage = lazy(() =>
  import("./features/finance/MonthlyExpensePage").then((m) => ({ default: m.MonthlyExpensePage })),
);
const IncomePage = lazy(() =>
  import("./features/finance/IncomePage").then((m) => ({ default: m.IncomePage })),
);
const SettingsPage = lazy(() =>
  import("./features/settings/SettingsPage").then((m) => ({ default: m.SettingsPage })),
);

/** The screens that show money or charts: moving between them fades the new one in. */
const MONEY_SCREENS = /^\/(dashboard|finance(?!\/setup)(\/|$)|my-expenses|invoices|progress-claims|payroll|staff-payroll|deductions)/;

/** One loading state for every lazily loaded screen, shown inside the layout so the navigation stays in place. */
function Screens() {
  // Layout hands its screens a context (the settings screen updates the header through it); pass it on.
  const context = useOutletContext();
  const { pathname } = useLocation();
  const screen = <Outlet context={context} />;
  return (
    <Suspense
      fallback={<LoadingState label="Loading..." />}
    >
      {MONEY_SCREENS.test(pathname) ? <PageEnter key={pathname}>{screen}</PageEnter> : screen}
    </Suspense>
  );
}

/**
 * Whoever may see the dashboard lands there; otherwise the first screen they can open, leaving their own self-service
 * pages to last. An Employee-role login has only those.
 */
function Home() {
  const { user } = useAuth();
  const desktop = useIsDesktop();
  const shown = (path: string) => desktop || !user || !isHiddenOnPhone(user, path);
  const items = user ? navItemsFor(user).filter((item) => item.path && shown(item.path)) : [];
  const first = items.find((item) => item.permissions) ?? items[0];
  const target = can(user, "dashboard.view") && shown("/dashboard") ? "/dashboard" : (first?.path ?? "/my-attendance");
  return <Navigate to={target} replace />;
}

/** My Expenses belongs to office staff: Managers and Administrators use Finance, and the Partner changes nothing. */
function MyExpensesRoute() {
  const { user } = useAuth();
  const office = !!user && user.canSubmitExpenses === true && user.role !== "Administrator" && user.role !== "Manager" && user.role !== "Viewer";
  return office ? <MyExpensesPage /> : <NoAccess />;
}

export default function App() {
  return (
    <>
      <AppToaster />
      <AppRoutes />
    </>
  );
}

function AppRoutes() {
  return (
    <Routes>
      {/* Public. LoginPage itself redirects away when the user is already signed in. */}
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route element={<Screens />}>
            <Route
              path="dashboard"
              element={
                <RequirePermission anyOf={["dashboard.view"]}>
                  <DashboardPage />
                </RequirePermission>
              }
            />
            <Route path="today" element={<RequirePermission anyOf={["dashboard.view"]}><TodayPage /></RequirePermission>} />
            <Route path="workers" element={<RequirePermission anyOf={["workers.view"]}><WorkersPage /></RequirePermission>} />
            <Route path="workers/:id" element={<RequirePermission anyOf={["workers.view"]}><WorkerProfilePage /></RequirePermission>} />
            <Route
              path="attendance"
              element={<RequirePermission anyOf={["attendance.view"]}><AttendancePage guardNavigation /></RequirePermission>}
            />
            <Route
              path="payroll"
              element={
                <RequirePermission anyOf={["payroll.view"]}>
                  <PayrollPage />
                </RequirePermission>
              }
            />
            <Route
              path="deductions"
              element={
                <RequirePermission anyOf={["deductions.view"]}>
                  <DeductionsPage />
                </RequirePermission>
              }
            />
            <Route path="leave" element={<RequirePermission anyOf={["leave.view"]}><LeavePage /></RequirePermission>} />
            <Route path="my-attendance" element={<MyAttendancePage />} />
            <Route path="my-leave" element={<MyLeavePage />} />
            <Route path="my-letters" element={<MyLettersPage />} />
            <Route path="my-profile" element={<MyProfilePage />} />
            <Route
              path="staff"
              element={
                <RequirePermission anyOf={["staffAttendance.view"]}>
                  <StaffAttendancePage />
                </RequirePermission>
              }
            />
            <Route
              path="staff-payroll"
              element={
                <RequirePermission anyOf={["staffPayroll.view"]}>
                  <StaffPayrollPage />
                </RequirePermission>
              }
            />
            <Route
              path="staff-leave"
              element={
                <RequirePermission anyOf={["staffLeave.view"]}>
                  <StaffLeavePage />
                </RequirePermission>
              }
            />
            <Route
              path="invoices"
              element={
                <RequirePermission anyOf={["invoices.view"]}>
                  <InvoicesPage />
                </RequirePermission>
              }
            />
            <Route
              path="progress-claims"
              element={
                <RequirePermission anyOf={["claims.view"]}>
                  <ProgressClaimsPage />
                </RequirePermission>
              }
            />
            <Route
              path="finance"
              element={
                <RequirePermission anyOf={["finance.overview.view"]}>
                  <FinanceDashboardPage />
                </RequirePermission>
              }
            />
            <Route
              path="finance/setup"
              element={
                <RequirePermission anyOf={FINANCE_SETUP_KEYS}>
                  <FinanceSetupPage />
                </RequirePermission>
              }
            />
            <Route
              path="finance/bills"
              element={
                <RequirePermission anyOf={["finance.bills.view"]}>
                  <BillsPage />
                </RequirePermission>
              }
            />
            <Route
              path="finance/vat"
              element={
                <RequirePermission anyOf={["finance.vat.view"]}>
                  <VatPage />
                </RequirePermission>
              }
            />
            <Route
              path="finance/books"
              element={
                <RequirePermission anyOf={["finance.books.view"]}>
                  <BooksPage />
                </RequirePermission>
              }
            />
            <Route
              path="finance/petty-cash"
              element={
                <RequirePermission anyOf={["finance.pettyCash.view"]}>
                  <PettyCashPage />
                </RequirePermission>
              }
            />
            <Route path="my-expenses" element={<MyExpensesRoute />} />
            <Route
              path="finance/statements"
              element={
                <RequirePermission anyOf={["finance.statements.view"]}>
                  <BankStatementsPage />
                </RequirePermission>
              }
            />
            <Route
              path="finance/cheques"
              element={
                <RequirePermission anyOf={["finance.cheques.view"]}>
                  <ChequesPage />
                </RequirePermission>
              }
            />
            <Route
              path="finance/vouchers"
              element={
                <RequirePermission anyOf={["finance.vouchers.view"]}>
                  <VouchersPage />
                </RequirePermission>
              }
            />
            <Route
              path="finance/payees"
              element={
                <RequirePermission anyOf={["finance.payees.view"]}>
                  <PayeesPage />
                </RequirePermission>
              }
            />
            <Route
              path="finance/partners"
              element={
                <RequirePermission anyOf={["finance.partners.view"]}>
                  <PartnersPage />
                </RequirePermission>
              }
            />
            <Route
              path="finance/reports"
              element={
                <RequirePermission anyOf={["finance.reports.view"]}>
                  <FinanceReportsPage />
                </RequirePermission>
              }
            />
            <Route
              path="finance/accounts"
              element={
                <RequirePermission anyOf={["finance.accounts.view"]}>
                  <AccountsPage />
                </RequirePermission>
              }
            />
            <Route
              path="finance/monthly-expense"
              element={
                <RequirePermission anyOf={["finance.monthlyExpense.view"]}>
                  <MonthlyExpensePage />
                </RequirePermission>
              }
            />
            <Route
              path="finance/expenses"
              element={
                <RequirePermission anyOf={["finance.expenses.view"]}>
                  <ExpensesPage />
                </RequirePermission>
              }
            />
            <Route
              path="finance/income"
              element={
                <RequirePermission anyOf={["finance.income.view"]}>
                  <IncomePage />
                </RequirePermission>
              }
            />
            <Route path="letters" element={<RequirePermission anyOf={["letters.view", "letters.request"]}><LettersPage /></RequirePermission>} />
            <Route
              path="progress"
              element={
                <RequirePermission anyOf={["progress.view"]}>
                  <SiteProgressPage guardNavigation />
                </RequirePermission>
              }
            />
            <Route
              path="users"
              element={
                <RequirePermission anyOf={["users.view"]}>
                  <UserPage />
                </RequirePermission>
              }
            />
            <Route path="backups" element={<BackupsPage />} />
            <Route path="audit" element={<RequirePermission anyOf={["audit.view"]}><AuditPage /></RequirePermission>} />
            <Route
              path="settings"
              element={
                <RequirePermission anyOf={["settings.view"]}>
                  <SettingsPage />
                </RequirePermission>
              }
            />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
  );
}
