import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import * as authApi from "../../api/auth";
import { ProtectedRoute } from "./ProtectedRoute";

vi.mock("../../api/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/auth")>()),
  changePassword: vi.fn(),
}));
const logout = vi.fn();
const passwordChanged = vi.fn();
vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ status: "signedIn", user: { id: 2, username: "site.user", mustChangePassword: true }, logout, passwordChanged }),
}));

beforeEach(() => vi.clearAllMocks());

function renderHeld() {
  render(
    <MemoryRouter>
      <Routes>
        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<p>home content</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

it("shows nothing but the new password form, with a way to sign out", async () => {
  renderHeld();
  expect(screen.getByRole("heading", { name: "Set a new password" })).toBeInTheDocument();
  expect(screen.queryByText("home content")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Current password")).toHaveFocus();
  await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
  expect(logout).toHaveBeenCalled();
});

it("lets the person through once the new password is saved", async () => {
  vi.mocked(authApi.changePassword).mockResolvedValue();
  renderHeld();
  await userEvent.type(screen.getByLabelText("Current password"), "Old-Password-1");
  await userEvent.type(screen.getByLabelText("New password"), "Replacement-Password-42");
  await userEvent.type(screen.getByLabelText("Confirm new password"), "Replacement-Password-42");
  await userEvent.click(screen.getByRole("button", { name: "Save password" }));
  expect(authApi.changePassword).toHaveBeenCalledWith("Old-Password-1", "Replacement-Password-42");
  expect(passwordChanged).toHaveBeenCalled();
});
