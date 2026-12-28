import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "../../api/auth";
import { ApiError } from "../../api/client";
import * as settingsApi from "../../api/settings";
import * as workersApi from "../../api/workers";
import type { Worker } from "../../api/workers";
import { useAuth } from "../../contexts/AuthContext";
import { WorkersPage } from "./WorkersPage";

vi.mock("../../api/workers");
vi.mock("../../api/settings");
vi.mock("../../contexts/AuthContext", () => ({ useAuth: vi.fn() }));

const ahmed: Worker = {
  id: 1,
  workerCode: "EMP-001",
  fullName: "Ahmed Khan",
  designation: "Glass Installer",
  hourlyRate: 12.5,
  monthlySalary: 3000,
  overtimeRate: null,
  effectiveOvertimeRate: 2.22,
  isActive: true,
};
const sara: Worker = {
  id: 2,
  workerCode: "EMP-002",
  fullName: "Sara Ali",
  designation: "Fabricator",
  hourlyRate: 9,
  monthlySalary: 2160,
  overtimeRate: 3,
  effectiveOvertimeRate: 3,
  isActive: false,
};

/** What the API returns to a Supervisor: no wages at all. */
function supervisorView(worker: Worker): Worker {
  return { ...worker, hourlyRate: null, monthlySalary: null, overtimeRate: null, effectiveOvertimeRate: null };
}

function signInAs(role: Role) {
  vi.mocked(useAuth).mockReturnValue({
    status: "signedIn",
    user: { id: 1, username: "someone", role },
    token: "tok",
    login: vi.fn(),
    logout: vi.fn(),
  });
}

function renderPage(role: Role = "Manager") {
  signInAs(role);
  return { user: userEvent.setup(), ...render(<WorkersPage />) };
}

/** Opens a worker's "..." menu and picks an item. */
async function chooseAction(user: ReturnType<typeof userEvent.setup>, worker: string, item: string) {
  await user.click(screen.getByRole("button", { name: `More actions for ${worker}` }));
  await user.click(screen.getByRole("menuitem", { name: item }));
}

async function renderLoaded(role: Role = "Manager", workers: Worker[] = [ahmed]) {
  vi.mocked(workersApi.listWorkers).mockResolvedValue(workers);
  const view = renderPage(role);
  await screen.findByRole("table");
  return view;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(workersApi.getNextWorkerCode).mockResolvedValue("EMP-005");
  vi.mocked(settingsApi.getPayrollSettings).mockResolvedValue({
    companyName: "Company",
    tagline: "",
    contactEmail: "hr@example.com",
    overtimeRatePerHour: 2.22,
    maxBasicHoursPerDay: 8,
    shiftDescription: "06:00 AM - 05:30 PM",
    preparedByLabel: "HR Department",
    approvedByLabel: "General Manager",
  });
});

describe("WorkersPage - content", () => {
  it("shows the title and subtitle, the filter and a loading state while the list loads", async () => {
    let resolve!: (value: Worker[]) => void;
    vi.mocked(workersApi.listWorkers).mockReturnValue(
      new Promise<Worker[]>((r) => {
        resolve = r;
      }),
    );
    renderPage();

    expect(screen.getByRole("heading", { name: "Worker Directory" })).toBeInTheDocument();
    expect(
      screen.getByText("Manage employee profiles, designations, and base pay rates."),
    ).toBeInTheDocument();
    expect(screen.getByText("Loading workers...")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Show inactive workers")).not.toBeChecked();

    await act(async () => resolve([ahmed]));
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.queryByText("Loading workers...")).not.toBeInTheDocument();
  });

  it("loads active workers only by default", async () => {
    await renderLoaded();

    expect(workersApi.listWorkers).toHaveBeenCalledWith(false);
  });

  it("lists workers with the prototype columns and a two-decimal rate", async () => {
    await renderLoaded("Administrator");

    const headers = screen.getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers).toEqual([
      "ID",
      "Worker",
      "Role",
      "Contact",
      "Pay (AED)",
      "Onboarding",
      "Status",
      "Actions",
    ]);
    const row = screen.getByRole("row", { name: /EMP-001/ });
    expect(within(row).getAllByText("EMP-001")[0]).toBeInTheDocument();   // also folded under the name below 2xl
    expect(within(row).getByText("Ahmed Khan")).toBeInTheDocument();
    expect(within(row).getByText("Glass Installer")).toBeInTheDocument();
    expect(within(row).getByText("3000.00")).toBeInTheDocument();
    expect(within(row).getByText(/12\.50\/hr/)).toBeInTheDocument();
    expect(within(row).getByText("Active")).toBeInTheDocument();
  });

  it("shows the company overtime rate for a worker without their own, and their own rate otherwise", async () => {
    await renderLoaded("Administrator", [ahmed, { ...sara, isActive: true }]);

    const ahmedRow = screen.getByRole("row", { name: /EMP-001/ });
    expect(within(ahmedRow).getByText("Company rate (2.22)")).toBeInTheDocument();
    const saraRow = screen.getByRole("row", { name: /EMP-002/ });
    expect(within(saraRow).getByText("3.00")).toBeInTheDocument();
    expect(within(saraRow).queryByText(/Company rate/)).not.toBeInTheDocument();
  });

  it("shows an own overtime rate of 0 as 0.00, not as the company rate", async () => {
    await renderLoaded("Manager", [{ ...ahmed, overtimeRate: 0, effectiveOvertimeRate: 0 }]);

    const row = screen.getByRole("row", { name: /EMP-001/ });
    expect(within(row).getByText("0.00")).toBeInTheDocument();
    expect(within(row).queryByText(/Company rate/)).not.toBeInTheDocument();
  });

  it("keeps the table inside its own horizontal scroll container", async () => {
    await renderLoaded();

    const wrapper = screen.getByRole("table").parentElement;
    expect(wrapper?.className).toContain("overflow-x-auto");
  });

  it("shows the empty state with an Add button to a Manager", async () => {
    vi.mocked(workersApi.listWorkers).mockResolvedValue([]);
    renderPage("Manager");

    expect(await screen.findByText(/No workers yet\./)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add New Worker" })).toHaveLength(1);
  });

  it("shows the empty state without an Add button to a Supervisor", async () => {
    vi.mocked(workersApi.listWorkers).mockResolvedValue([]);
    renderPage("Supervisor");

    expect(await screen.findByText(/No workers yet\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add New Worker" })).not.toBeInTheDocument();
  });

  it("shows a specific error with a Retry button and recovers on retry", async () => {
    vi.mocked(workersApi.listWorkers)
      .mockRejectedValueOnce(new ApiError(0, "Unable to reach the server."))
      .mockResolvedValueOnce([ahmed]);
    const { user } = renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to reach the server.");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(workersApi.listWorkers).toHaveBeenCalledTimes(2);
  });

  it("reloads with inactive workers when the filter is ticked, showing an Inactive badge with text", async () => {
    vi.mocked(workersApi.listWorkers).mockResolvedValueOnce([ahmed]).mockResolvedValueOnce([ahmed, sara]);
    const { user } = renderPage("Administrator");
    await screen.findByRole("table");

    await user.click(screen.getByLabelText("Show inactive workers"));

    const row = await screen.findByRole("row", { name: /EMP-002/ });
    expect(workersApi.listWorkers).toHaveBeenLastCalledWith(true);
    expect(within(row).getByText("Inactive")).toBeInTheDocument();
    await user.click(within(row).getByRole("button", { name: "More actions for Sara Ali" }));
    expect(screen.getByRole("menuitem", { name: "Activate" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Deactivate" })).not.toBeInTheDocument();
  });

  it("always has a status region for success messages", async () => {
    await renderLoaded();

    expect(screen.getByRole("status")).toBeInTheDocument();
  });
});

describe("WorkersPage - roles", () => {
  it.each(["Administrator", "Manager"] as const)("%s sees Add and the row actions", async (role) => {
    await renderLoaded(role);

    expect(screen.getByRole("button", { name: "Add New Worker" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Actions" })).toBeInTheDocument();
    const row = screen.getByRole("row", { name: /EMP-001/ });
    expect(within(row).getByRole("button", { name: "Edit Ahmed Khan" })).toBeInTheDocument();
    await userEvent.click(within(row).getByRole("button", { name: "More actions for Ahmed Khan" }));
    expect(screen.getByRole("menuitem", { name: "Deactivate" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Delete" })).toBeInTheDocument();
  });

  it("shows a Viewer the workers with pay but no Add and no row actions", async () => {
    await renderLoaded("Viewer");

    expect(screen.queryByRole("button", { name: "Add New Worker" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit Ahmed Khan|Deactivate Ahmed Khan|Activate Ahmed Khan|Delete Ahmed Khan/ })).not.toBeInTheDocument();
    // Printing the employee record is a download, so a Viewer keeps it.
    await userEvent.click(screen.getByRole("button", { name: "More actions for Ahmed Khan" }));
    expect(screen.getByRole("menuitem", { name: "Download record" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /Deactivate|Delete/ })).not.toBeInTheDocument();
  });

  it("names the row's buttons after the worker, and keeps Delete behind the menu", async () => {
    await renderLoaded("Manager", [ahmed, sara]);

    for (const { code, name } of [{ code: "EMP-001", name: "Ahmed Khan" }, { code: "EMP-002", name: "Sara Ali" }]) {
      const row = screen.getByRole("row", { name: new RegExp(code) });
      const buttons = within(row).getAllByRole("button");
      expect(buttons).toHaveLength(2);
      expect(buttons[0]).toHaveAccessibleName(`Edit ${name}`);
      expect(buttons[1]).toHaveAccessibleName(`More actions for ${name}`);
    }
  });

  it("downloads the worker's record as a PDF from the Print button", async () => {
    const blob = new Blob(["%PDF"], { type: "application/pdf" });
    vi.mocked(workersApi.getWorkerProfilePdf).mockResolvedValue(blob);
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const { user } = await renderLoaded("Manager", [ahmed]);

    await chooseAction(user, "Ahmed Khan", "Download record");

    await waitFor(() => expect(workersApi.getWorkerProfilePdf).toHaveBeenCalledWith(1));
    expect(await screen.findByText("Record for Ahmed Khan downloaded.")).toBeInTheDocument();
  });

  it("gives a Supervisor a read-only table without wage columns: no Add, no Actions, no rates", async () => {
    await renderLoaded("Supervisor", [supervisorView(ahmed), supervisorView({ ...sara, isActive: true })]);

    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "ID",
      "Worker",
      "Role",
      "Contact",
      "Onboarding",
      "Status",
    ]);
    expect(screen.queryByText(/Pay \(AED/)).not.toBeInTheDocument();
    expect(screen.getByRole("table")).not.toHaveTextContent(/null|NaN|undefined/);
    expect(screen.queryByText(/AED/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Manage employee profiles/)).not.toBeInTheDocument();

    expect(screen.getByText("Ahmed Khan")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add New Worker" })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Actions" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit|Deactivate|Activate|Delete/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Show inactive workers")).toBeInTheDocument();
  });
});

describe("WorkersPage - add and edit", () => {
  it("adds a worker through the dialog, announces it and reloads the list", async () => {
    vi.mocked(workersApi.createWorker).mockResolvedValue({ ...ahmed, id: 5, workerCode: "EMP-005" });
    const { user } = await renderLoaded("Manager");
    vi.mocked(workersApi.listWorkers).mockResolvedValue([ahmed, { ...ahmed, id: 5, workerCode: "EMP-005" }]);

    await user.click(screen.getByRole("button", { name: "Add New Worker" }));
    const dialog = await screen.findByRole("dialog", { name: "Add New Worker" });
    await waitFor(() => expect(within(dialog).getByLabelText("Worker ID")).toHaveValue("EMP-005"));
    await user.type(within(dialog).getByLabelText("Full name"), "Omar");
    await user.type(within(dialog).getByLabelText("Designation"), "Helper");
    await user.type(within(dialog).getByLabelText("Base hourly rate (AED)"), "8");
    await user.click(within(dialog).getByRole("button", { name: "Save worker" }));

    expect(await screen.findByText("Worker added.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Worker added.");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(workersApi.createWorker).toHaveBeenCalledWith({
      workerCode: "EMP-005",
      fullName: "Omar",
      designation: "Helper",
      monthlySalary: 1920,
      hourlyRate: 8,
      overtimeRate: null,
      basicSalary: null,
      housingAllowance: 0,
      transportAllowance: 0,
      otherAllowance: 0,
      nationality: null,
      bankName: null,
      bankAccountNumber: null,
      iban: null,
      exchangeName: null,
      cardNumber: null,
      exchangeAccountNumber: null,
      joinDate: null, emiratesIdIssue: null, emiratesIdExpiry: null, passportExpiry: null, visaIssue: null, visaExpiry: null,
      department: null,
      emiratesId: null,
      passportNumber: null,
      phone: null,
      email: null,
      emergencyContact: null,
      workLocation: null,
      notes: null,
      contractSigned: false,
      visaMedicalCleared: false,
      safetyGearIssued: false,
      siteOrientationDone: false,
      wpsRegistered: false,
      badgeIssued: false,
    });
    await waitFor(() => expect(screen.getByText("EMP-005", { selector: "td" })).toBeInTheDocument());
    expect(workersApi.listWorkers).toHaveBeenCalledTimes(2);
  });

  it("edits a worker through the dialog and announces it", async () => {
    vi.mocked(workersApi.updateWorker).mockResolvedValue({ ...ahmed, hourlyRate: 15 });
    const { user } = await renderLoaded("Administrator");

    await user.click(screen.getByRole("button", { name: "Edit Ahmed Khan" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit Worker Profile" });
    expect(within(dialog).getByLabelText("Worker ID")).toHaveValue("EMP-001");
    const rate = within(dialog).getByLabelText("Base hourly rate (AED)");
    await user.clear(rate);
    await user.type(rate, "15");
    await user.click(within(dialog).getByRole("button", { name: "Save worker" }));

    expect(await screen.findByText("Worker updated.")).toBeInTheDocument();
    expect(workersApi.updateWorker).toHaveBeenCalledWith(1, expect.objectContaining({ monthlySalary: 3600, hourlyRate: 15 }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("closes the dialog on Cancel without saving or announcing", async () => {
    const { user } = await renderLoaded("Administrator");

    await user.click(screen.getByRole("button", { name: "Edit Ahmed Khan" }));
    await user.click(await screen.findByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(workersApi.updateWorker).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});

describe("WorkersPage - deactivate and activate", () => {
  it("asks for confirmation before deactivating, then deactivates and announces it", async () => {
    vi.mocked(workersApi.deactivateWorker).mockResolvedValue({ ...ahmed, isActive: false });
    const { user } = await renderLoaded("Manager");

    await chooseAction(user, "Ahmed Khan", "Deactivate");
    const dialog = await screen.findByRole("dialog", { name: "Deactivate worker" });
    expect(dialog).toHaveTextContent("Ahmed Khan");
    expect(workersApi.deactivateWorker).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Deactivate" }));

    expect(await screen.findByText("Worker deactivated.")).toBeInTheDocument();
    expect(workersApi.deactivateWorker).toHaveBeenCalledWith(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("does nothing when the deactivate confirmation is cancelled", async () => {
    const { user } = await renderLoaded("Manager");

    await chooseAction(user, "Ahmed Khan", "Deactivate");
    await user.click(await screen.findByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(workersApi.deactivateWorker).not.toHaveBeenCalled();
  });

  it("activates straight away, without a confirmation, and announces it", async () => {
    vi.mocked(workersApi.activateWorker).mockResolvedValue({ ...sara, isActive: true });
    vi.mocked(workersApi.listWorkers).mockResolvedValue([sara]);
    const { user } = renderPage("Administrator");
    await screen.findByRole("table");

    await chooseAction(user, "Sara Ali", "Activate");

    expect(await screen.findByText("Worker activated.")).toBeInTheDocument();
    expect(workersApi.activateWorker).toHaveBeenCalledWith(2);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows a failed deactivation in the alert and closes the confirmation", async () => {
    vi.mocked(workersApi.deactivateWorker).mockRejectedValue(new ApiError(404, "Worker not found."));
    const { user } = await renderLoaded("Manager");

    await chooseAction(user, "Ahmed Khan", "Deactivate");
    await user.click(await screen.findByRole("button", { name: "Deactivate" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Worker not found.");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("shows a failed activation in the alert", async () => {
    vi.mocked(workersApi.activateWorker).mockRejectedValue(new ApiError(0, "Unable to reach the server."));
    vi.mocked(workersApi.listWorkers).mockResolvedValue([sara]);
    const { user } = renderPage("Administrator");
    await screen.findByRole("table");

    await chooseAction(user, "Sara Ali", "Activate");

    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to reach the server.");
  });
});

describe("WorkersPage - delete", () => {
  it("asks for confirmation, then deletes, announces it and reloads", async () => {
    vi.mocked(workersApi.deleteWorker).mockResolvedValue(undefined);
    const { user } = await renderLoaded("Administrator");
    vi.mocked(workersApi.listWorkers).mockResolvedValue([]);

    await chooseAction(user, "Ahmed Khan", "Delete");
    const dialog = await screen.findByRole("dialog", { name: "Delete worker" });
    expect(dialog).toHaveTextContent("Ahmed Khan");
    expect(workersApi.deleteWorker).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("Worker deleted.")).toBeInTheDocument();
    expect(workersApi.deleteWorker).toHaveBeenCalledWith(1);
    await waitFor(() => expect(screen.queryByRole("table")).not.toBeInTheDocument());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows the 409 message in the page alert, closes the confirmation and keeps the row", async () => {
    vi.mocked(workersApi.deleteWorker).mockRejectedValue(
      new ApiError(
        409,
        "This worker has records and cannot be deleted. Deactivate the worker instead.",
      ),
    );
    const { user } = await renderLoaded("Administrator");

    await chooseAction(user, "Ahmed Khan", "Delete");
    await user.click(await screen.findByRole("button", { name: "Delete" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This worker has records and cannot be deleted. Deactivate the worker instead.",
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("Ahmed Khan")).toBeInTheDocument();
  });

  it("disables the confirmation buttons while the delete is in flight", async () => {
    let resolve!: () => void;
    vi.mocked(workersApi.deleteWorker).mockReturnValue(
      new Promise<void>((r) => {
        resolve = r;
      }),
    );
    const { user } = await renderLoaded("Administrator");

    await chooseAction(user, "Ahmed Khan", "Delete");
    await user.click(await screen.findByRole("button", { name: "Delete" }));

    expect(screen.getByRole("button", { name: "Working..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();

    await act(async () => resolve());
    expect(await screen.findByText("Worker deleted.")).toBeInTheDocument();
  });

  it("clears an earlier failure message when the next action starts", async () => {
    vi.mocked(workersApi.deleteWorker).mockRejectedValueOnce(new ApiError(409, "Has records.")).mockResolvedValue(undefined);
    const { user } = await renderLoaded("Administrator");
    await chooseAction(user, "Ahmed Khan", "Delete");
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await screen.findByRole("alert");

    await chooseAction(user, "Ahmed Khan", "Delete");
    await user.click(await screen.findByRole("button", { name: "Delete" }));

    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });
});

describe("WorkersPage - search and filter", () => {
  it("filters the table by search text and department, and offers to clear when nothing matches", async () => {
    const welder = { ...sara, id: 3, workerCode: "EMP-003", fullName: "Zaid Noor", department: "Fabrication", isActive: true };
    const { user } = await renderLoaded("Manager", [{ ...ahmed, department: "Glass" }, welder]);

    await user.type(screen.getByLabelText("Search workers"), "zaid");
    expect(screen.queryByText("Ahmed Khan")).not.toBeInTheDocument();
    expect(screen.getByText("Zaid Noor")).toBeInTheDocument();

    await user.clear(screen.getByLabelText("Search workers"));
    await user.selectOptions(screen.getByLabelText("Department"), "Glass");
    expect(screen.getByText("Ahmed Khan")).toBeInTheDocument();
    expect(screen.queryByText("Zaid Noor")).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Search workers"), "nobody");
    expect(screen.getByText(/No workers match/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByText("Ahmed Khan")).toBeInTheDocument();
    expect(screen.getByText("Zaid Noor")).toBeInTheDocument();
  });
});

describe("WorkersPage - HR", () => {
  it("lets HR edit and print, but not add, deactivate or delete", async () => {
    await renderLoaded("HR", [ahmed]);

    expect(screen.queryByRole("button", { name: "Add New Worker" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit Ahmed Khan" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "More actions for Ahmed Khan" }));
    expect(screen.getByRole("menuitem", { name: "Download record" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /Deactivate|Delete/ })).not.toBeInTheDocument();
  });
});
