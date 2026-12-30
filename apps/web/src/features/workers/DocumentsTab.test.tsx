import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../api/workers";
import type { WorkerDocument } from "../../api/workers";
import { DocumentsTab, documentStatus } from "./DocumentsTab";

vi.mock("../../api/workers", async (importOriginal) => ({
  ...(await importOriginal<typeof api>()), listWorkerDocuments: vi.fn(), saveWorkerDocument: vi.fn(), deleteWorkerDocumentFile: vi.fn(),
}));

const file = { id: 1, fileName: "visa.pdf", contentType: "application/pdf", size: 2048, uploadedUtc: "2026-01-01T00:00:00Z", uploadedBy: "boss" };
const document = (type: WorkerDocument["type"], over: Partial<WorkerDocument> = {}): WorkerDocument =>
  ({ type, number: null, issueDate: null, expiryDate: "2999-01-01", files: [file], previous: [], ...over });
const all = [document("Passport"), document("Visa", { expiryDate: "2000-01-01" }), document("EmiratesId"), document("LabourCard", { files: [] })];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listWorkerDocuments).mockResolvedValue(all);
  vi.mocked(api.saveWorkerDocument).mockResolvedValue(all);
});

describe("DocumentsTab", () => {
  it("ranks expiry above a missing copy", () => {
    const status = (over: Partial<WorkerDocument>) => documentStatus(document("Visa", over), "2026-12-30").label;
    expect(status({ expiryDate: "2026-12-25", files: [] })).toBe("Expired 5 days ago");
    expect(status({ expiryDate: "2027-01-18" })).toBe("Expires in 19 days");
    expect(status({ files: [] })).toBe("Copy missing");
    expect(status({ expiryDate: null })).toBe("No expiry date");
    expect(status({})).toBe("Valid");
  });

  it("uploads a new copy with the dates", async () => {
    const user = userEvent.setup();
    render(<DocumentsTab workerId={7} />);
    expect(await screen.findByText("1 expired")).toBeInTheDocument();
    expect(screen.getByText("1 copy missing")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Renew or replace Visa" }));
    const dialog = screen.getByRole("dialog", { name: "Visa" });
    await user.upload(within(dialog).getByLabelText("New copy (optional)"), new File(["%PDF-"], "new.pdf", { type: "application/pdf" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    const [workerId, type, form] = vi.mocked(api.saveWorkerDocument).mock.calls[0];
    expect([workerId, type]).toEqual([7, "Visa"]);
    expect(form.get("expiryDate")).toBe("2000-01-01");
    expect((form.get("files") as File).name).toBe("new.pdf");
  });
});
