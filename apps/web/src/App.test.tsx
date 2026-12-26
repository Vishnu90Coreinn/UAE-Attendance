import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import * as authApi from "./api/auth";
import * as settingsApi from "./api/settings";
import * as workersApi from "./api/workers";
import * as attendanceApi from "./api/attendance";
import * as payrollApi from "./api/payroll";
import * as leaveApi from "./api/leave";
import * as usersApi from "./api/users";
import { setAuthToken } from "./api/client";
import { AuthProvider, TOKEN_STORAGE_KEY } from "./contexts/AuthContext";

vi.mock("./api/auth");
vi.mock("./api/workers");
vi.mock("./api/settings");
vi.mock("./api/attendance");
vi.mock("./api/payroll");
vi.mock("./api/leave");
vi.mock("./api/users", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api/users")>()),
  listUsers: vi.fn(), createUser: vi.fn(), updateUser: vi.fn(), resetUserPassword: vi.fn(), deleteUser: vi.fn(),
}));

const admin = { id: 1, username: "admin", role: "Administrator" as const };

const payrollSettings: settingsApi.PayrollSettings = {
  companyName: "Gulf Glass LLC",
  tagline: "",
  contactEmail: "hr@gulfglass.example",
  overtimeRatePerHour: 2.22,
  maxBasicHoursPerDay: 8,
  shiftDescription: "06:00 AM - 05:30 PM",
  preparedByLabel: "HR Department",
  approvedByLabel: "General Manager",
};

function renderAt(path: string) {
  render(
    <RouterProvider
      router={createMemoryRouter(
        [
          {
            path: "*",
            element: (
              <AuthProvider>
                <App />
              </AuthProvider>
            ),
          },
        ],
        { initialEntries: [path] },
      )}
    />,
  );
}

function signInWithStoredToken(
  role: authApi.Role = "Administrator",
) {
  localStorage.setItem(TOKEN_STORAGE_KEY, "stored-tok");
  vi.mocked(authApi.getMe).mockResolvedValue({ ...admin, role });
}

beforeEach(() => {
  localStorage.clear();
  vi.mocked(workersApi.listWorkers).mockResolvedValue([]);
  vi.mocked(leaveApi.listLeave).mockResolvedValue([]);
  vi.mocked(usersApi.listUsers).mockResolvedValue([]);
  vi.mocked(settingsApi.getPayrollSettings).mockResolvedValue(payrollSettings);
  vi.mocked(attendanceApi.getAttendance).mockResolvedValue({
    date: "2026-10-19",
    isFinalised: false,
    pendingCount: 0,
    rows: [],
  });
  vi.mocked(attendanceApi.getAttendanceTrend).mockResolvedValue(
    Array.from({ length: 7 }, (_, index) => ({
      date: `2026-10-${13 + index}`,
      present: 0,
      absent: 0,
      onLeave: 0,
      notRecorded: 0,
      total: 0,
    })),
  );
  vi.mocked(payrollApi.getPayroll).mockResolvedValue({
    period: "2026-10",
    status: "Draft",
    revision: "rev",
    company: {
      companyName: "Gulf Glass LLC",
      tagline: "",
      contactEmail: "hr@gulfglass.example",
      preparedByLabel: "HR",
      approvedByLabel: "GM",
    },
    lines: [],
    totals: {
      daysWorked: 0,
      basicHours: 0,
      overtimeHours: 0,
      basicPay: 0,
      overtimePay: 0,
      totalPay: 0,
      totalDeductions: 0,
      netPay: 0,
    },
  });
});

afterEach(() => {
  vi.resetAllMocks();
  setAuthToken(null);
});

describe("App", () => {
  it.each(["Administrator", "Manager"] as const)("serves User Manager to %s", async (role) => {
    signInWithStoredToken(role);
    renderAt("/users");
    expect(await screen.findByRole("heading", { name: "User Manager" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "User Manager" })).toHaveAttribute("aria-current", "page");
  });

  it("refuses User Manager to a Supervisor without loading users", async () => {
    signInWithStoredToken("Supervisor");
    renderAt("/users");
    expect(await screen.findByText("You do not have access to this page")).toBeInTheDocument();
    expect(usersApi.listUsers).not.toHaveBeenCalled();
  });
  it.each(["Administrator", "Manager", "Supervisor"] as const)(
    "opens leave management for %s with New Leave Request",
    async (role) => {
      signInWithStoredToken(role);
      renderAt("/leave");
      expect(
        await screen.findByText("No leave requests match these filters."),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "New Leave Request" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "Leave Management" }),
      ).toHaveAttribute("aria-current", "page");
    },
  );
  it("requires sign-in for leave management", async () => {
    renderAt("/leave");
    await screen.findByRole("heading", { name: "Sign in" });
    expect(leaveApi.listLeave).not.toHaveBeenCalled();
  });
  it.each(["Administrator", "Manager"] as const)(
    "allows %s to export and finalise payroll",
    async (role) => {
      signInWithStoredToken(role);
      renderAt("/payroll");
      expect(await screen.findByRole("table")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Export PDF" })).toBeEnabled();
      expect(
        screen.getByRole("button", { name: "Finalise month" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "Payroll Summary" }),
      ).toHaveAttribute("aria-current", "page");
    },
  );
  it.each(["/payroll", "/settings", "/users"])(
    "refuses a Supervisor who types %s",
    async (path) => {
      signInWithStoredToken("Supervisor");
      renderAt(path);
      expect(
        await screen.findByText("You do not have access to this page"),
      ).toBeInTheDocument();
      expect(payrollApi.getPayroll).not.toHaveBeenCalled();
      expect(usersApi.listUsers).not.toHaveBeenCalled();
    },
  );
  it("requires sign-in for payroll", async () => {
    renderAt("/payroll");
    expect(
      await screen.findByRole("heading", { name: "Sign in" }),
    ).toBeInTheDocument();
    expect(payrollApi.getPayroll).not.toHaveBeenCalled();
  });
  it("updates the signed-in header immediately after saving company settings", async () => {
    signInWithStoredToken("Administrator");
    vi.mocked(settingsApi.updatePayrollSettings).mockResolvedValue({
      ...payrollSettings,
      companyName: "New Company LLC",
    });
    renderAt("/settings");
    const user = userEvent.setup();
    await user.clear(await screen.findByLabelText("Company name"));
    await user.type(screen.getByLabelText("Company name"), "New Company LLC");
    await user.click(screen.getByRole("button", { name: "Save settings" }));
    expect(
      await screen.findByText("New Company LLC"),
    ).toBeInTheDocument();
  });
  it.each(["Administrator", "Manager", "Supervisor"] as const)(
    "serves attendance to %s",
    async (role) => {
      signInWithStoredToken(role);
      renderAt("/attendance");
      expect(
        await screen.findByRole("heading", { name: "Daily Attendance" }),
      ).toBeInTheDocument();
      expect(
        await screen.findByText("No workers for this date."),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "Daily Attendance" }),
      ).toHaveAttribute("aria-current", "page");
    },
  );
  it("requires sign-in for attendance", async () => {
    renderAt("/attendance");
    expect(
      await screen.findByRole("heading", { name: "Sign in" }),
    ).toBeInTheDocument();
    expect(attendanceApi.getAttendance).not.toHaveBeenCalled();
  });
  it("protects attendance edits when navigating to another tab", async () => {
    signInWithStoredToken("Supervisor");
    vi.mocked(attendanceApi.getAttendance).mockResolvedValue({
      date: "2026-10-19",
      isFinalised: false,
      pendingCount: 0,
      rows: [
        {
          worker: {
            id: 1,
            workerCode: "EMP-001",
            fullName: "Ahmed Khan",
            designation: "Installer",
            hourlyRate: 12.5,
            overtimeRate: null,
            effectiveOvertimeRate: 2.22,
            isActive: true,
          },
          record: null,
          dailyPay: { basicPay: 0, overtimePay: 0, totalPay: 0, daysWorked: 0 },
        },
      ],
    });
    renderAt("/attendance");
    const user = userEvent.setup();
    const statusGroup = await screen.findByRole("radiogroup", { name: "Status for Ahmed Khan" });
    await user.click(within(statusGroup).getByRole("radio", { name: "Absent" }));
    await user.click(screen.getByRole("link", { name: "Worker Directory" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "Discard unsaved changes?",
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Worker Directory" }));
    await user.click(
      await screen.findByRole("button", { name: "Discard changes" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Worker Directory" }),
    ).toBeInTheDocument();
  });
  it("sends a signed-out visit to the root to the login page", async () => {
    renderAt("/");

    expect(
      await screen.findByRole("heading", { name: "Sign in" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Worker Directory" }),
    ).not.toBeInTheDocument();
  });

  it.each(["Administrator", "Manager"] as const)("opens the Dashboard at the root for %s", async (role) => {
    signInWithStoredToken(role);
    vi.mocked(attendanceApi.getAttendanceSummary).mockResolvedValue({
      submittedTotal: 3,
      submitted: [{ date: "2026-10-19", count: 3 }],
      rejectedTotal: 0,
      rejected: [],
    });
    renderAt("/");

    // The first visit loads the chart library on demand, which can take longer than the default wait.
    expect(
      await screen.findByRole("heading", { name: /^Good (morning|afternoon|evening), / }, { timeout: 10000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
  }, 20000);

  it("lists what is waiting on the Today page", async () => {
    signInWithStoredToken("Manager");
    vi.mocked(attendanceApi.getAttendanceSummary).mockResolvedValue({
      submittedTotal: 3,
      submitted: [{ date: "2026-10-19", count: 3 }],
      rejectedTotal: 0,
      rejected: [],
    });
    renderAt("/today");

    expect(await screen.findByRole("listitem", { name: "Attendance for Mon 19 Oct to approve" }, { timeout: 10000 })).toBeInTheDocument();
  }, 20000);

  it("opens the Worker Directory at the root for a Supervisor, who has no dashboard", async () => {
    signInWithStoredToken("Supervisor");
    renderAt("/");

    expect(await screen.findByRole("heading", { name: "Worker Directory" })).toBeInTheDocument();
    // The heading is drawn before the page asks for the workers, so wait for the request rather than expect it already.
    await waitFor(() => expect(workersApi.listWorkers).toHaveBeenCalledWith(false));
    expect(screen.queryByRole("link", { name: "Dashboard" })).not.toBeInTheDocument();
  });

  it("refuses the Dashboard to a Supervisor without loading its figures", async () => {
    signInWithStoredToken("Supervisor");
    renderAt("/dashboard");

    expect(await screen.findByText("You do not have access to this page")).toBeInTheDocument();
    expect(payrollApi.getPayroll).not.toHaveBeenCalled();
  });

  it("serves the Worker Directory at /workers inside the layout", async () => {
    signInWithStoredToken();
    renderAt("/workers");

    expect(
      await screen.findByRole("heading", { name: "Worker Directory" }),
    ).toBeInTheDocument();
  });

  it("sends a signed-out visit to /workers to the login page", async () => {
    renderAt("/workers");

    expect(
      await screen.findByRole("heading", { name: "Sign in" }),
    ).toBeInTheDocument();
    expect(workersApi.listWorkers).not.toHaveBeenCalled();
  });

  it("serves Settings at /settings to an Administrator, inside the layout, with its tab current", async () => {
    signInWithStoredToken("Administrator");
    renderAt("/settings");

    expect(
      await screen.findByRole("heading", { name: "Settings" }),
    ).toBeInTheDocument();
    expect(await screen.findByLabelText("Company name")).toHaveValue(
      "Gulf Glass LLC",
    );
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it.each(["Supervisor"] as const)(
    "tells %s who types /settings that they have no access, without loading or showing the form",
    async (role) => {
      signInWithStoredToken(role);
      renderAt("/settings");

      expect(
        await screen.findByText("You do not have access to this page"),
      ).toBeInTheDocument();
      expect(screen.queryByLabelText("Company name")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: "Settings" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: "Settings" }),
      ).not.toBeInTheDocument();
      // Any user may load shell branding; the restricted settings form never loads.
      await waitFor(() =>
        expect(settingsApi.getPayrollSettings).toHaveBeenCalledTimes(1),
      );
    },
  );

  it("sends a signed-out visit to /settings to the login page", async () => {
    renderAt("/settings");

    expect(
      await screen.findByRole("heading", { name: "Sign in" }),
    ).toBeInTheDocument();
    expect(settingsApi.getPayrollSettings).not.toHaveBeenCalled();
  });

  it("shows a not-found page for unknown routes when signed in", async () => {
    signInWithStoredToken();
    renderAt("/nope");

    expect(
      await screen.findByRole("heading", { name: "Page not found" }),
    ).toBeInTheDocument();
  });

  it("redirects a signed-in visit to /login to the home screen", async () => {
    signInWithStoredToken();
    renderAt("/login");

    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /^Good (morning|afternoon|evening), / })).toBeInTheDocument(),
    );
  });

  it("returns to the originally requested page after signing in", async () => {
    vi.mocked(authApi.login).mockResolvedValue({
      token: "tok-1",
      expiresUtc: "2026-10-20T20:00:00Z",
      user: admin,
    });
    renderAt("/nope");
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText("Username or email"), "admin");
    await user.type(screen.getByLabelText("Password"), "correct horse");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(
      await screen.findByRole("heading", { name: "Page not found" }),
    ).toBeInTheDocument();
  });
});

it("refuses My Expenses when expense submission is disabled for the account", async () => {
  localStorage.setItem(TOKEN_STORAGE_KEY,"stored-tok");
  vi.mocked(authApi.getMe).mockResolvedValue({...admin,role:"HR",permissions:[],canSubmitExpenses:false});
  renderAt("/my-expenses");
  expect(await screen.findByRole("heading",{name:"You do not have access to this page"})).toBeInTheDocument();
});
