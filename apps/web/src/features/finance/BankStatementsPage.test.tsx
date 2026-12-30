import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../api/finance";
import { useAuth } from "../../contexts/AuthContext";
import { BankStatementsPage } from "./BankStatementsPage";

vi.mock("../../api/finance", async (importOriginal) => ({
  ...(await importOriginal<typeof api>()), getBankStatements: vi.fn(), uploadBankStatement: vi.fn(),
}));
vi.mock("../../contexts/AuthContext", () => ({ useAuth: vi.fn() }));

const data: api.BankStatementYear = {
  accounts: [{ id: 3, name: "Main account", bankName: "Bank", openingDate: "2026-02-10", isActive: true }],
  accountId: 3, year: 2026, today: "2026-05-04",
  current: [{ id: 1, month: 3, fileName: "march.pdf", size: 2048, uploadedUtc: "2026-04-02T00:00:00Z", uploadedBy: "boss" }],
  replaced: [],
};
const signIn = (role: string, permissions?: string[]) =>
  vi.mocked(useAuth).mockReturnValue({ status: "signedIn", user: { id: 1, username: "u", role, permissions }, token: "t", login: vi.fn(), logout: vi.fn() } as never);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.getBankStatements).mockResolvedValue(data);
  vi.mocked(api.uploadBankStatement).mockResolvedValue(undefined);
});

describe("BankStatementsPage", () => {
  it("shows which months are missing and uploads one", async () => {
    const user = userEvent.setup();
    signIn("Manager", ["finance.statements.view", "finance.statements.upload", "finance.statements.export"]);
    render(<BankStatementsPage />);
    expect(await screen.findByText("2 missing: Feb, Apr")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download march.pdf" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Upload April" }));
    const dialog = screen.getByRole("dialog", { name: "Upload statement" });
    await user.upload(within(dialog).getByLabelText("PDF file"), new File(["%PDF-"], "april.pdf", { type: "application/pdf" }));
    await user.click(within(dialog).getByRole("button", { name: "Upload" }));
    const form = vi.mocked(api.uploadBankStatement).mock.calls[0][0];
    expect([form.get("accountId"), form.get("year"), form.get("month")]).toEqual(["3", "2026", "4"]);
  });

  it("offers a reader only the View button", async () => {
    signIn("Viewer", ["finance.statements.view"]);
    render(<BankStatementsPage />);
    expect(await screen.findByRole("button", { name: "View march.pdf" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Download|Upload|Delete|Replace/ })).not.toBeInTheDocument();
  });
});
