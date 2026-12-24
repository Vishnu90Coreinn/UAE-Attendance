import { render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client";
import * as usersApi from "../../api/users";
import type { ManagedUser } from "../../api/users";
import { UserPage } from "./UserPage";

vi.mock("../../api/users", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/users")>()),
  listUsers: vi.fn(),
  createUser: vi.fn(),
  updateUser: vi.fn(),
  resetUserPassword: vi.fn(),
  deleteUser: vi.fn(),
  requirePasswordChange: vi.fn(),
  cancelPasswordChange: vi.fn(),
  requireAllPasswordChanges: vi.fn(),
  getUserActivity: vi.fn(),
  listAssignableRoles: vi.fn(),
}));
const auth = vi.hoisted(() => ({ user: { id: 1, username: "admin", role: "Administrator" } }));
vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ user: auth.user }),
}));

const rows: ManagedUser[] = [
  { id: 1, username: "admin", role: "Administrator", isActive: true, createdUtc: "2026-10-20T10:00:00Z" },
  { id: 2, username: "site.user", role: "Supervisor", isActive: true, createdUtc: "2026-10-20T10:01:00Z" },
];

beforeEach(() => {
  vi.resetAllMocks();
  auth.user = { id: 1, username: "admin", role: "Administrator" };
  vi.mocked(usersApi.listUsers).mockResolvedValue(rows);
  vi.mocked(usersApi.getUserActivity).mockResolvedValue([]);
  // What the server offers: every role to the Administrator, the marked ones to anyone else.
  vi.mocked(usersApi.listAssignableRoles).mockImplementation(async () =>
    auth.user.role === "Administrator" ? ["Administrator", "Manager", "HR", "Supervisor", "Viewer"] : ["HR", "Supervisor", "Viewer"]);
});

async function setup() {
  const user = userEvent.setup();
  render(<UserPage />);
  await list();
  return user;
}

const list = () => screen.findByRole("table", { name: "Accounts" });
const account = (name: string) => screen.getByRole("button", { name: `Manage ${name}`, hidden: true }).closest("tr")!;
const panel = () => screen.getByRole("dialog");
/** Opens one account's panel. */
const open = (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(screen.getByRole("button", { name: `Manage ${name}` }));

it("lists each account and protects the signed-in one", async () => {
  const user = await setup();
  expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Username", "Role", "Status", "Last sign-in", "Actions"]);
  expect(account("admin")).toHaveTextContent("You");
  expect(account("site.user")).toHaveTextContent("Never");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await open(user, "admin");
  expect(within(panel()).getByLabelText("Role for admin")).toBeDisabled();
  expect(within(panel()).getByRole("button", { name: "Reset password" })).toBeInTheDocument();
  expect(within(panel()).queryByRole("button", { name: /Deactivate|Delete account/ })).not.toBeInTheDocument();
});

it("offers an Administrator all five roles when adding a user and changing a role", async () => {
  const user = await setup();
  await open(user, "site.user");
  expect(within(screen.getByLabelText("Role for site.user")).getAllByRole("option").map((o) => o.textContent)).toEqual([
    "Administrator", "Manager", "HR", "Supervisor", "Partner",
  ]);
  await user.click(screen.getByRole("button", { name: "Add User" }));
  const dialog = screen.getByRole("dialog", { name: "Add User" });
  expect(within(within(dialog).getByLabelText("Role")).getAllByRole("option").map((o) => o.textContent)).toEqual([
    "Administrator", "Manager", "HR", "Supervisor", "Partner",
  ]);
  expect(within(dialog).getByLabelText("Role")).toHaveValue("Supervisor");
});

it("offers a Manager only the HR, Supervisor and Partner roles and lists only the accounts the API returns", async () => {
  auth.user = { id: 5, username: "mgr.sam", role: "Manager" };
  vi.mocked(usersApi.listUsers).mockResolvedValue([rows[1]]);
  const user = await setup();
  expect(screen.queryByText("admin")).not.toBeInTheDocument();
  await open(user, "site.user");
  expect(within(screen.getByLabelText("Role for site.user")).getAllByRole("option").map((o) => o.textContent)).toEqual([
    "HR",
    "Supervisor",
    "Partner",
  ]);
  await user.click(within(panel()).getByRole("button", { name: "Close panel" }));
  await user.click(screen.getByRole("button", { name: "Add User" }));
  const dialog = screen.getByRole("dialog", { name: "Add User" });
  const options = within(within(dialog).getByLabelText("Role")).getAllByRole("option").map((o) => o.textContent);
  expect(options).toEqual(["HR", "Supervisor", "Partner"]);
  expect(document.body).not.toHaveTextContent(/HR Staff|Viewer|null|undefined|NaN/);
});

it("adds a user with a visible password-policy hint and server field errors", async () => {
  vi.mocked(usersApi.createUser)
    .mockRejectedValueOnce(new ApiError(400, "Username already exists.", undefined, undefined, { username: ["Username already exists."] }))
    .mockResolvedValueOnce({ ...rows[1], id: 3, username: "new.user", role: "Manager" });
  const user = await setup();
  await user.click(screen.getByRole("button", { name: "Add User" }));
  const dialog = screen.getByRole("dialog", { name: "Add User" });
  expect(within(dialog).getByText(/10 to 128 characters/)).toBeVisible();
  await user.type(within(dialog).getByLabelText("Username"), "new.user");
  await user.type(within(dialog).getByLabelText("Password"), "Strong-password-42");
  await user.selectOptions(within(dialog).getByLabelText("Role"), "Manager");
  await user.click(within(dialog).getByRole("button", { name: "Create user" }));
  expect((await within(dialog).findAllByText("Username already exists."))[0]).toBeVisible();
  expect(within(dialog).getByLabelText("Password")).toHaveValue("Strong-password-42");
  await user.clear(within(dialog).getByLabelText("Username"));
  await user.type(within(dialog).getByLabelText("Username"), "newer.user");
  await user.click(within(dialog).getByRole("button", { name: "Create user" }));
  expect(usersApi.createUser).toHaveBeenLastCalledWith({
    username: "newer.user", password: "Strong-password-42", role: "Manager",
  });
  expect(await screen.findByText("User created.")).toBeVisible();
}, 20000);

it("changes role and status using the latest returned user", async () => {
  vi.mocked(usersApi.updateUser)
    .mockResolvedValueOnce({ ...rows[1], role: "Manager" })
    .mockResolvedValueOnce({ ...rows[1], role: "Manager", isActive: false });
  const user = await setup();
  await open(user, "site.user");
  await user.selectOptions(screen.getByLabelText("Role for site.user"), "Manager");
  // A role change is confirmed first, and the select shows the saved role until then.
  expect(usersApi.updateUser).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Role for site.user")).toHaveValue(rows[1].role);
  await user.click(within(screen.getByRole("dialog", { name: "Change role" })).getByRole("button", { name: "Change role" }));
  expect(usersApi.updateUser).toHaveBeenCalledWith(2, { role: "Manager", active: true });
  await screen.findByText("User role updated.");
  await user.click(screen.getByRole("button", { name: "Deactivate" }));
  expect(usersApi.updateUser).toHaveBeenLastCalledWith(2, { role: "Manager", active: false });
  expect(await screen.findByText("User deactivated.")).toBeVisible();
});

it("resets a password and deletes only after confirmation", async () => {
  vi.mocked(usersApi.resetUserPassword).mockResolvedValue();
  vi.mocked(usersApi.deleteUser).mockResolvedValue();
  const user = await setup();
  await open(user, "site.user");
  await user.click(screen.getByRole("button", { name: "Reset password" }));
  const reset = screen.getByRole("dialog", { name: "Reset password" });
  await user.type(within(reset).getByLabelText("New password"), "Replacement-password-42");
  await user.click(within(reset).getByRole("button", { name: "Reset password" }));
  expect(usersApi.resetUserPassword).toHaveBeenCalledWith(2, "Replacement-password-42");
  await screen.findByText("Password reset.");

  await user.click(screen.getByRole("button", { name: "Delete account" }));
  expect(usersApi.deleteUser).not.toHaveBeenCalled();
  await user.click(within(screen.getByRole("dialog", { name: "Delete user" })).getByRole("button", { name: "Delete" }));
  expect(usersApi.deleteUser).toHaveBeenCalledWith(2);
  expect(await screen.findByText("User deleted.")).toBeVisible();
});

it("retries loading and reloads authoritative state after a conflict", async () => {
  vi.mocked(usersApi.listUsers)
    .mockRejectedValueOnce(new ApiError(0, "Unable to reach the server."))
    .mockResolvedValue(rows);
  const user = userEvent.setup();
  render(<UserPage />);
  await screen.findByText("Unable to reach the server.");
  await user.click(screen.getByRole("button", { name: "Retry" }));
  await list();
  await open(user, "site.user");
  vi.mocked(usersApi.updateUser).mockRejectedValue(new ApiError(409, "At least one active Administrator account is required."));
  await user.selectOptions(screen.getByLabelText("Role for site.user"), "Manager");
  await user.click(within(screen.getByRole("dialog", { name: "Change role" })).getByRole("button", { name: "Change role" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("At least one active Administrator");
  expect(usersApi.listUsers).toHaveBeenCalledTimes(3);
});

it("finishes mutations when React Strict Mode replays effects", async () => {
  vi.mocked(usersApi.createUser).mockResolvedValue({
    ...rows[1], id: 3, username: "strict.user", role: "Manager",
  });
  const user = userEvent.setup();
  render(<StrictMode><UserPage /></StrictMode>);
  await list();
  await user.click(screen.getByRole("button", { name: "Add User" }));
  const dialog = screen.getByRole("dialog", { name: "Add User" });
  await user.type(within(dialog).getByLabelText("Username"), "strict.user");
  await user.type(within(dialog).getByLabelText("Password"), "Strict-password-42");
  await user.click(within(dialog).getByRole("button", { name: "Create user" }));
  expect(await screen.findByText("User created.")).toBeVisible();
  expect(screen.queryByRole("dialog", { name: "Add User" })).not.toBeInTheDocument();
});

it("shows a Viewer the accounts with no way to add, change, reset or delete", async () => {
  auth.user = { id: 9, username: "view.only", role: "Viewer" };
  const user = await setup();
  await open(user, "site.user");
  expect(screen.queryByRole("button", { name: "Add User" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Reset password|password change|Deactivate|^Activate|Delete/ })).not.toBeInTheDocument();
  expect(screen.getByLabelText("Role for site.user")).toBeDisabled();
});

it("lets a Manager reset or deactivate an Employee login but not reassign or delete it", async () => {
  auth.user = { id: 5, username: "mgr.sam", role: "Manager" };
  vi.mocked(usersApi.listUsers).mockResolvedValue([{ ...rows[1], id: 7, username: "office.emp", role: "Employee" }]);
  const user = await setup();
  await open(user, "office.emp");
  expect(screen.getByRole("combobox", { name: "Role for office.emp" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Deactivate" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Reset password" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Delete account" })).not.toBeInTheDocument();
});

it("forces one account, after confirming, to change its password and shows that it is due", async () => {
  vi.mocked(usersApi.requirePasswordChange).mockResolvedValue({ ...rows[1], mustChangePassword: true });
  const user = await setup();
  await open(user, "site.user");
  await user.click(screen.getByRole("button", { name: "Force password change" }));
  expect(usersApi.requirePasswordChange).not.toHaveBeenCalled();
  await user.click(within(screen.getByRole("dialog", { name: "Force password change" })).getByRole("button", { name: "Force change" }));
  expect(usersApi.requirePasswordChange).toHaveBeenCalledWith(2);
  await screen.findByText("site.user must set a new password.");
  expect(within(account("site.user")).getAllByText("Password change due")[0]).toBeInTheDocument();
});

it("forces every other account at once and says how many", async () => {
  vi.mocked(usersApi.requireAllPasswordChanges).mockResolvedValue({ count: 1 });
  const user = await setup();
  await user.click(screen.getByRole("button", { name: "Force password change for all" }));
  const dialog = screen.getByRole("dialog", { name: "Force password change" });
  expect(dialog).toHaveTextContent("Make 1 account set a new password?");
  await user.click(within(dialog).getByRole("button", { name: "Force change" }));
  expect(await screen.findByText("1 account must set a new password.")).toBeInTheDocument();
});

it("offers to cancel a change that is due", async () => {
  vi.mocked(usersApi.listUsers).mockResolvedValue([rows[0], { ...rows[1], mustChangePassword: true }]);
  vi.mocked(usersApi.cancelPasswordChange).mockResolvedValue({ ...rows[1], mustChangePassword: false });
  const user = await setup();
  expect(screen.getByRole("button", { name: "Force password change for all" })).toBeDisabled();
  await open(user, "site.user");
  await user.click(screen.getByRole("button", { name: "Cancel password change" }));
  expect(usersApi.cancelPasswordChange).toHaveBeenCalledWith(2);
});

it("does not offer to force a password change to a custom role that manages users", async () => {
  auth.user = { id: 9, username: "clerk", role: "Office Lead" };
  (auth.user as { permissions?: string[] }).permissions = ["users.view", "users.manage"];
  const user = await setup();
  await open(user, "site.user");
  expect(screen.queryByRole("button", { name: /force password change/i })).not.toBeInTheDocument();
});

it("narrows the list by status, role and search", async () => {
  const recent = new Date().toISOString();
  vi.mocked(usersApi.listUsers).mockResolvedValue([
    { ...rows[0], lastSignInUtc: recent },
    { ...rows[1], lastSignInUtc: recent, lockedUntilUtc: new Date(Date.now() + 600_000).toISOString() },
    { ...rows[1], id: 3, username: "old.hand", role: "HR", lastSignInUtc: "2026-01-01T08:00:00Z" },
  ]);
  const user = await setup();
  const shown = () => screen.getAllByRole("button", { name: /^Manage / }).map((b) => b.getAttribute("aria-label"));
  const status = screen.getByRole("combobox", { name: "Status" });

  await user.selectOptions(status, "locked");
  expect(shown()).toEqual(["Manage site.user"]);
  await user.selectOptions(status, "quiet");
  expect(shown()).toEqual(["Manage old.hand"]);
  await user.selectOptions(status, "all");
  await user.selectOptions(screen.getByRole("combobox", { name: "Role" }), "HR");
  expect(shown()).toEqual(["Manage old.hand"]);
  await user.type(screen.getByRole("searchbox", { name: "Search accounts" }), "nobody");
  expect(screen.getByText("No accounts match your search or filter.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Show all accounts" }));
  expect(shown()).toHaveLength(3);
});

it("says why an account is locked", async () => {
  vi.mocked(usersApi.listUsers).mockResolvedValue([{ ...rows[1], lockedUntilUtc: new Date(Date.now() + 600_000).toISOString() }]);
  const user = await setup();
  await open(user, "site.user");
  expect(within(panel()).getByText(/after too many wrong passwords/)).toBeInTheDocument();
});

it("shows what happened to the account and who did it", async () => {
  vi.mocked(usersApi.getUserActivity).mockResolvedValue([
    { action: "PasswordReset", atUtc: "2026-10-20T10:00:00Z", by: "admin" },
    { action: "LoginSucceeded", atUtc: "2026-10-19T10:00:00Z", by: "site.user" },
  ]);
  const user = await setup();
  await open(user, "site.user");
  expect(await within(panel()).findByText("Password reset by admin")).toBeInTheDocument();
  expect(within(panel()).getByText("Signed in")).toBeInTheDocument();
  expect(usersApi.getUserActivity).toHaveBeenLastCalledWith(2);
});

it("opens and closes the account panel on a phone", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const user = await setup();
  await open(user, "site.user");
  const sheet = screen.getByRole("dialog", { name: "site.user" });
  expect(within(sheet).getByRole("button", { name: "Reset password" })).toBeInTheDocument();
  await user.click(within(sheet).getByRole("button", { name: "Close panel" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  vi.unstubAllGlobals();
});
