import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as financeApi from "../../api/finance";
import { AppToaster } from "../../ui";
import { YearApprovalPanel } from "./YearApprovalPanel";

vi.mock("../../api/finance");

const partner = (over: Partial<financeApi.FinYearApprovalPartner>): financeApi.FinYearApprovalPartner => ({
  partnerId: 1, name: "Ahmed Allaham", userId: 5, hasLogin: true, status: "Waiting", method: null, approvedUtc: null, recordedBy: null, note: null, approvalId: null, hasFile: false, ...over,
});
const base: financeApi.FinYearApproval = {
  year: 2026, state: "Waiting", required: true, yearOver: true, closed: false, requestedUtc: "2027-01-02T08:00:00Z", requestedBy: "ADMIN",
  revenue: 342144, expenses: 400000, net: -57856, partners: [partner({}), partner({ partnerId: 2, name: "Abdallah Zakzouk", userId: null, hasLogin: false })], canApprove: false, message: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  render(<AppToaster />);
});

describe("YearApprovalPanel", () => {
  it("shows who is still to approve, and what to do for a partner with no login", async () => {
    vi.mocked(financeApi.getFinYearApproval).mockResolvedValue({ ...base, partners: [partner({ status: "Approved", method: "App", approvedUtc: "2027-01-03T09:00:00Z" }), base.partners[1]] });
    render(<YearApprovalPanel year={2026} canManage onChanged={() => {}} />);

    expect(await screen.findByText("Waiting for 1 of 2 partners")).toBeInTheDocument();
    expect(screen.getByText(/Approved in the app on 3 Jan 2027/)).toBeInTheDocument();
    expect(screen.getByText(/No login is linked, so record the signed paper/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Record signed paper" })).toBeInTheDocument();
  });

  it("asks for the year to be sent again when the books changed", async () => {
    vi.mocked(financeApi.getFinYearApproval).mockResolvedValue({ ...base, state: "Changed" });
    const onChanged = vi.fn();
    vi.mocked(financeApi.requestFinYearApproval).mockResolvedValue({ ...base, state: "Waiting" });
    render(<YearApprovalPanel year={2026} canManage onChanged={onChanged} />);

    expect(await screen.findByText("The books changed after approval was requested")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Send again/ }));
    await waitFor(() => expect(financeApi.requestFinYearApproval).toHaveBeenCalledWith(2026));
    expect(onChanged).toHaveBeenCalled();
  });

  it("explains instead of offering Approve when the partner's role lacks the right", async () => {
    vi.mocked(financeApi.getFinYearApproval).mockResolvedValue({ ...base, canApprove: true });
    render(<YearApprovalPanel year={2026} canManage={false} mayApprove={false} onChanged={() => {}} />);

    expect(await screen.findByText(/your role cannot approve the year-end yet/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Review and approve 2026" })).not.toBeInTheDocument();
  });

  it("lets a partner approve only after confirming, signing and entering their password", async () => {
    // jsdom has no canvas: a stand-in that accepts the drawing calls and hands back a picture.
    const ctx = { scale: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), save: vi.fn(), restore: vi.fn(), setTransform: vi.fn(), clearRect: vi.fn() };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,SIGNED");
    vi.mocked(financeApi.getFinYearApproval).mockResolvedValue({ ...base, canApprove: true });
    vi.mocked(financeApi.approveFinYear).mockResolvedValue({ ...base, state: "Approved", canApprove: false });
    render(<YearApprovalPanel year={2026} canManage={false} onChanged={() => {}} />);

    await userEvent.click(await screen.findByRole("button", { name: "Review and approve 2026" }));
    expect(screen.getByText(/AED 342,144\.00/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Your password"), "secret");
    await userEvent.click(screen.getByRole("button", { name: "Approve 2026" }));
    expect(await screen.findByText("Tick the box to confirm.")).toBeInTheDocument();
    expect(financeApi.approveFinYear).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "Approve 2026" }));
    expect(await screen.findByText("Sign in the box to approve.")).toBeInTheDocument();
    expect(financeApi.approveFinYear).not.toHaveBeenCalled();

    const box = screen.getByRole("img", { name: /Signature box/ });
    fireEvent.pointerDown(box, { clientX: 10, clientY: 20, pointerId: 1 });
    fireEvent.pointerMove(box, { clientX: 60, clientY: 40, pointerId: 1 });
    fireEvent.pointerUp(box, { clientX: 60, clientY: 40, pointerId: 1 });
    expect(screen.queryByText("Sign in the box to approve.")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Approve 2026" }));
    await waitFor(() => expect(financeApi.approveFinYear).toHaveBeenCalledWith(2026, "secret", "data:image/png;base64,SIGNED"));
  });

  it("records a signed paper, and shows nothing when there are no partners", async () => {
    vi.mocked(financeApi.getFinYearApproval).mockResolvedValue(base);
    vi.mocked(financeApi.recordFinYearPaperApproval).mockResolvedValue({ ...base, state: "Approved" });
    const { unmount } = render(<YearApprovalPanel year={2026} canManage onChanged={() => {}} />);
    const buttons = await screen.findAllByRole("button", { name: "Record signed paper" });
    await userEvent.click(buttons[0]);
    await userEvent.click(screen.getByRole("button", { name: "Record approval" }));
    expect(await screen.findByText("Add a note, or attach the signed paper.")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Note"), "Signed at the office");
    await userEvent.click(screen.getByRole("button", { name: "Record approval" }));
    await waitFor(() => expect(financeApi.recordFinYearPaperApproval).toHaveBeenCalledWith(2026, { partnerId: 1, note: "Signed at the office", file: null }));
    unmount();

    vi.mocked(financeApi.getFinYearApproval).mockResolvedValue({ ...base, state: "NotRequired", required: false, partners: [] });
    const { container } = render(<YearApprovalPanel year={2026} canManage onChanged={() => {}} />);
    await waitFor(() => expect(financeApi.getFinYearApproval).toHaveBeenCalledTimes(2));
    expect(container).toBeEmptyDOMElement();
  });
});
