import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import * as workersApi from "../../api/workers";
import { WorkersPage } from "./WorkersPage";

vi.mock("../../api/workers");
const auth = vi.hoisted(() => ({ permissions: [] as string[] }));
vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: 1, username: "u", role: "Custom", permissions: auth.permissions } }),
}));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(workersApi.listWorkers).mockResolvedValue([]);
  vi.mocked(workersApi.getNextWorkerCode).mockResolvedValue("EMP-001");
});

// A custom role may add workers without being allowed to change them.
it("opens the new worker form for a role that may add but not edit", async () => {
  auth.permissions = ["workers.view", "workers.create"];
  // The "new" request is read from the address bar.
  window.history.replaceState(null, "", "/workers?new=1");
  render(<MemoryRouter><WorkersPage /></MemoryRouter>);

  expect(await screen.findByRole("dialog")).toBeInTheDocument();
});
