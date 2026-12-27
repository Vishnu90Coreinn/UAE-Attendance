import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import * as api from "../../api/backups";
import { useAuth } from "../../contexts/AuthContext";
import { BackupsPage, fileSize } from "./BackupsPage";

vi.mock("../../api/backups");
vi.mock("../../contexts/AuthContext", () => ({ useAuth: vi.fn() }));

const as = (role: string) => vi.mocked(useAuth).mockReturnValue({ user: { id: 1, username: "u", role } } as ReturnType<typeof useAuth>);

beforeEach(() => {
  vi.resetAllMocks();
  as("Administrator");
  vi.mocked(api.listBackups).mockResolvedValue({ folder: "D:\\Backups", folderExists: true, files: [
    { name: "done.bak", sizeBytes: 314_572_800, modifiedUtc: "2026-12-27T02:00:00Z", ready: true, sha256: null },
    { name: "writing.bak", sizeBytes: 10, modifiedUtc: "2026-12-27T03:00:00Z", ready: false, sha256: null },
  ] });
});

it("starts a browser download through a plain link, and offers none for a file still being written", async () => {
  vi.mocked(api.startBackupDownload).mockResolvedValue({ url: "/api/backups/download/done.bak" });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  const user = userEvent.setup();
  render(<BackupsPage />);

  await user.click(await screen.findByRole("button", { name: "Download done.bak" }));

  expect(api.startBackupDownload).toHaveBeenCalledWith("done.bak");
  expect((click.mock.instances[0] as HTMLAnchorElement).getAttribute("href")).toBe("/api/backups/download/done.bak");
  expect(screen.queryByRole("button", { name: "Download writing.bak" })).not.toBeInTheDocument();
  expect(fileSize(314_572_800)).toBe("300.0 MB");
  click.mockRestore();
});

it("shows anyone but an Administrator nothing, and asks the server for nothing", () => {
  as("Manager");
  render(<BackupsPage />);
  expect(screen.getByText("You do not have access to this page")).toBeInTheDocument();
  expect(api.listBackups).not.toHaveBeenCalled();
});
