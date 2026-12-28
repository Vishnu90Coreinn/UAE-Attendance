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
  vi.mocked(api.listBackups).mockResolvedValue(listing);
});

const listing: api.BackupList = { folder: "D:\\Backups", folderExists: true, defaultFolder: "C:\\site\\App_Data\\backups", run: null, nextRunUtc: "2026-12-27T22:00:00Z", lastScheduled: null,
  settings: { folder: null, scheduleEnabled: true, frequency: "Daily", dayOfWeek: 0, time: "02:00", contents: "Full", keep: 5 }, files: [
    { name: "done.bak", sizeBytes: 314_572_800, modifiedUtc: "2026-12-27T02:00:00Z", ready: true, sha256: null },
    { name: "writing.bak", sizeBytes: 10, modifiedUtc: "2026-12-27T03:00:00Z", ready: false, sha256: null },
] };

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

it("lets a Manager back up and download, without the automatic backup settings", async () => {
  as("Manager");
  render(<BackupsPage />);
  expect(await screen.findByRole("button", { name: "Back up now" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Download done.bak" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Save settings" })).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Backup folder on the server")).not.toBeInTheDocument();
});

it("shows anyone else nothing, and asks the server for nothing", () => {
  as("HR");
  render(<BackupsPage />);
  expect(screen.getByText("You do not have access to this page")).toBeInTheDocument();
  expect(api.listBackups).not.toHaveBeenCalled();
});

it("backs up what is chosen, and saves the schedule as edited", async () => {
  vi.mocked(api.runBackup).mockResolvedValue({ ...listing, run: { running: false, step: "Finished", finishedUtc: null, fileName: "x.zip", error: null, warning: null, scheduled: false } });
  vi.mocked(api.saveBackupSettings).mockResolvedValue(listing);
  const user = userEvent.setup();
  render(<BackupsPage />);

  await user.selectOptions(await screen.findByLabelText("What to back up"), "Files");
  await user.click(screen.getByRole("button", { name: "Back up now" }));
  expect(api.runBackup).toHaveBeenCalledWith("Files");
  expect(await screen.findByText("x.zip")).toBeInTheDocument();

  await user.clear(screen.getByLabelText("Automatic backups to keep"));
  await user.type(screen.getByLabelText("Automatic backups to keep"), "7");
  await user.click(screen.getByRole("button", { name: "Save settings" }));
  expect(api.saveBackupSettings).toHaveBeenCalledWith({ folder: null, scheduleEnabled: true, frequency: "Daily", dayOfWeek: 0, time: "02:00", contents: "Full", keep: 7 });
});
