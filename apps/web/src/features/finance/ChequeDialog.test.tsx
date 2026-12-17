import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as financeApi from "../../api/finance";
import type { FinAccount, FinCheque } from "../../api/finance";
import { ChequeDetails } from "./ChequeDetails";
import { ChequeDialog } from "./ChequeDialog";

vi.mock("../../api/finance");
vi.mock("./receiptFile", async (original) => ({ ...(await original<typeof import("./receiptFile")>()), shrinkPhoto: async (file: File) => file }));

const bank: FinAccount = { id: 1, name: "RAKBANK Current", kind: "Bank", bankName: null, accountNumber: null, iban: null, openingBalance: 0, openingDate: "2026-06-01", isActive: true, sortOrder: 0, balance: 900, entryCount: 0 };
const file = (id: number, fileName: string) => ({ id, fileName, contentType: "application/pdf", sizeBytes: 2048 });
const cheque = (over: Partial<FinCheque> = {}): FinCheque => ({
  id: 7, direction: "Received", serial: "000123", amount: 5000, partyName: "Binghatti", issueDate: "2026-12-01", dueDate: "2026-12-01", accountId: 1, accountName: "RAKBANK Current",
  status: "Received", statusDate: null, statusNote: null, entryId: null, entryNo: null, notes: null, isOpen: true, isPostDated: false, isOverdue: false,
  nextStatuses: ["Deposited", "Cancelled"], createdBy: "m", createdUtc: "2026-12-01T10:00:00Z", files: [], ...over,
});

const photo = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], "front.jpg", { type: "image/jpeg" });
const pdf = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], "scan.pdf", { type: "application/pdf" });

function open(existing: FinCheque | null) {
  const onSaved = vi.fn();
  render(<ChequeDialog cheque={existing} direction="Received" accounts={[bank]} variant="center" onClose={vi.fn()} onSaved={onSaved} />);
  return onSaved;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(financeApi.listFinEntries).mockResolvedValue({ items: [] } as never);
});

describe("attaching the cheque", () => {
  it("keeps a photo with a new cheque: saved first, then the files are sent", async () => {
    const user = userEvent.setup();
    const saved = cheque({ files: [] });
    vi.mocked(financeApi.createFinCheque).mockResolvedValue(saved);
    vi.mocked(financeApi.uploadFinChequeFiles).mockResolvedValue(cheque({ files: [file(1, "front.jpg")] }));
    const onSaved = open(null);

    await user.type(screen.getByLabelText("Cheque number"), "000123");
    await user.type(screen.getByLabelText("Amount (AED)"), "5000");
    await user.type(screen.getByLabelText("Given by"), "Binghatti");
    await user.selectOptions(screen.getByLabelText("Paid into (bank account)"), "1");
    await user.upload(screen.getByLabelText(/Take photo or choose file/), [photo, pdf]);
    expect(await screen.findByText("front.jpg")).toBeInTheDocument();
    expect(screen.getByText("scan.pdf")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add cheque" }));
    await waitFor(() => expect(financeApi.uploadFinChequeFiles).toHaveBeenCalledWith(7, [photo, pdf]));
    expect(vi.mocked(financeApi.createFinCheque).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(financeApi.uploadFinChequeFiles).mock.invocationCallOrder[0]);
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ files: [file(1, "front.jpg")] }), "Cheque 000123 was added.");
  });

  it("refuses a file that is not a picture or PDF, and one over the limit, before anything is sent", async () => {
    const user = userEvent.setup({ applyAccept: false });
    open(null);
    const input = screen.getByLabelText(/Take photo or choose file/);
    await user.upload(input, new File(["x"], "notes.docx", { type: "application/msword" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("notes.docx: attach a PDF, JPEG or PNG file.");
    const big = new File([new Uint8Array(6 * 1024 * 1024)], "huge.png", { type: "image/png" });
    await user.upload(input, big);
    expect(await screen.findByRole("alert")).toHaveTextContent("huge.png: each file must be 5 MB or smaller.");
    expect(screen.queryByText("huge.png")).not.toBeInTheDocument();
  });

  it("allows at most five files in all", async () => {
    const user = userEvent.setup();
    open(cheque({ files: [file(1, "a.pdf"), file(2, "b.pdf"), file(3, "c.pdf"), file(4, "d.pdf")] }));
    await user.upload(screen.getByLabelText(/Take photo or choose file/), [photo, pdf]);
    expect(await screen.findByRole("alert")).toHaveTextContent("Attach at most 5 files.");
  });

  it("shows the files a cheque already has, and removes the one dropped only when saved", async () => {
    const user = userEvent.setup();
    const existing = cheque({ files: [file(1, "front.jpg"), file(2, "back.jpg")] });
    vi.mocked(financeApi.updateFinCheque).mockResolvedValue(existing);
    vi.mocked(financeApi.removeFinChequeFile).mockResolvedValue(cheque({ files: [file(2, "back.jpg")] }));
    const onSaved = open(existing);

    await user.click(screen.getByRole("button", { name: "Remove front.jpg" }));
    expect(screen.queryByText("front.jpg")).not.toBeInTheDocument();
    expect(financeApi.removeFinChequeFile).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Save cheque" }));
    await waitFor(() => expect(financeApi.removeFinChequeFile).toHaveBeenCalledWith(7, 1));
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ files: [file(2, "back.jpg")] }), "Cheque 000123 was updated.");
  });

  it("keeps the cheque and says so when only the file could not be sent", async () => {
    const user = userEvent.setup();
    vi.mocked(financeApi.updateFinCheque).mockResolvedValue(cheque());
    vi.mocked(financeApi.uploadFinChequeFiles).mockRejectedValue(new (await import("../../api/client")).ApiError(503, "The server is busy."));
    const onSaved = open(cheque());
    await user.upload(screen.getByLabelText(/Take photo or choose file/), photo);
    await user.click(screen.getByRole("button", { name: "Save cheque" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onSaved.mock.calls[0][1]).toContain("Cheque 000123 was updated. The file could not be attached: The server is busy.");
  });
});

describe("the cheque details", () => {
  it("lists the files and opens the one chosen in the viewer", async () => {
    const user = userEvent.setup();
    vi.mocked(financeApi.getFinChequeFile).mockResolvedValue(new Blob(["x"], { type: "application/pdf" }));
    URL.createObjectURL = vi.fn(() => "blob:cheque");
    URL.revokeObjectURL = vi.fn();
    render(<MemoryRouter><ChequeDetails cheque={cheque({ files: [file(1, "front.jpg"), file(2, "scan.pdf")] })} compact={false} canEdit canMove onClose={vi.fn()} onEdit={vi.fn()} onStatus={vi.fn()} /></MemoryRouter>);
    const section = screen.getByRole("region", { name: "Cheque copy" });
    expect(within(section).getAllByRole("button")).toHaveLength(2);
    await user.click(within(section).getByRole("button", { name: "View scan.pdf" }));
    await waitFor(() => expect(financeApi.getFinChequeFile).toHaveBeenCalledWith(2));
  });

  it("says nothing is attached, and where to add it", () => {
    render(<MemoryRouter><ChequeDetails cheque={cheque()} compact={false} canEdit canMove onClose={vi.fn()} onEdit={vi.fn()} onStatus={vi.fn()} /></MemoryRouter>);
    expect(screen.getByText("Nothing attached. Use Edit cheque to add a photo or PDF.")).toBeInTheDocument();
  });
});
