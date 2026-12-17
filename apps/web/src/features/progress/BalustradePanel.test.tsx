import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SiteApartment } from "../../api/siteProgress";
import { BalustradePanel } from "./BalustradePanel";

const apt = (apartment: string, glassInstalled: number, metres = 9.52, floor = "25"): SiteApartment => ({ floor, apartment, glassTotal: 20, glassInstalled, metres });

function setup(apartments: SiteApartment[], extra: Partial<Parameters<typeof BalustradePanel>[0]> = {}) {
  const onChange = vi.fn();
  render(<BalustradePanel floors={["25", "26"]} apartments={apartments} canEdit lockedFloors={new Set()} onChange={onChange} {...extra} />);
  return onChange;
}

const openFloor = (name: string) => fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}`) }));

describe("BalustradePanel", () => {
  it("stays one quiet line until balustrade is wanted, then opens the first floor to add to", () => {
    setup([]);
    expect(screen.queryByLabelText("Apartment no.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Track balustrade apartments" }));
    expect(screen.getByLabelText("Apartment no.")).toBeInTheDocument();
  });

  it("shows nothing to a reader when there are no apartments", () => {
    const { container } = render(<BalustradePanel floors={["25"]} apartments={[]} canEdit={false} lockedFloors={new Set()} onChange={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("lists each floor as one line with its progress, and keeps the apartments folded until it is opened", () => {
    setup([apt("1", 20), apt("2", 5)]);
    const floor = screen.getByRole("region", { name: "Floor 25" });
    expect(within(floor).getByText("1 of 2 apartments done")).toBeInTheDocument();
    expect(within(floor).getByText("25 of 40 glass · 19.04 LM")).toBeInTheDocument();
    expect(screen.queryByLabelText(/apartment 1, glass installed/)).not.toBeInTheDocument();
    openFloor("Floor 25");
    expect(screen.getByLabelText(/apartment 1, glass installed/)).toHaveValue(20);
  });

  it("shows a floor under the name Site Progress gives it, adding the word Floor only to a bare number", () => {
    const onChange = vi.fn();
    render(<BalustradePanel floors={["First Floor", "2 nd Floor", "25"]} apartments={[apt("1", 0, 9.52, "First Floor")]} canEdit lockedFloors={new Set()} onChange={onChange} />);
    expect(screen.getByRole("button", { name: /^First Floor/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^2 nd Floor/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Floor 25/ })).toBeInTheDocument();
    expect(screen.queryByText("Floor First Floor")).not.toBeInTheDocument();
  });

  it("adds an apartment to the open floor, with metres to the millimetre", () => {
    const onChange = setup([apt("1", 0)]);
    openFloor("Floor 25");
    fireEvent.change(screen.getByLabelText("Apartment no."), { target: { value: "4&5" } });
    fireEvent.change(screen.getByLabelText("Metres (LM)"), { target: { value: "23.8824" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(onChange).toHaveBeenCalledWith([apt("1", 0), { floor: "25", apartment: "4&5", glassTotal: 20, glassInstalled: 0, metres: 23.882 }]);
  });

  it("refuses an apartment number that is already on the floor", () => {
    const onChange = setup([apt("1", 0)]);
    openFloor("Floor 25");
    fireEvent.change(screen.getByLabelText("Apartment no."), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Apartment 1 is already on this floor.");
  });

  it("marks glass installed one by one or all at once", () => {
    const onChange = setup([apt("1", 20), apt("2", 19)]);
    openFloor("Floor 25");
    fireEvent.click(screen.getByRole("button", { name: /apartment 2: add one glass/ }));
    expect(onChange).toHaveBeenLastCalledWith([apt("1", 20), apt("2", 20)]);
    fireEvent.click(screen.getByRole("button", { name: /apartment 2: all glass installed/ }));
    expect(onChange).toHaveBeenLastCalledWith([apt("1", 20), apt("2", 20)]);
    // A finished apartment has nothing left to add.
    expect(screen.queryByRole("button", { name: /apartment 1: add one glass/ })).not.toBeInTheDocument();
  });

  it("reads a floor as complete when every apartment is done", () => {
    setup([apt("1", 20), apt("2", 20)]);
    expect(screen.getByText("Floor complete")).toBeInTheDocument();
  });

  it("keeps a locked floor read-only for a supervisor", () => {
    setup([apt("1", 5)], { lockedFloors: new Set(["25"]) });
    openFloor("Floor 25");
    expect(screen.getByLabelText(/apartment 1, glass installed/)).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Remove/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Apartment no.")).not.toBeInTheDocument();
    expect(screen.getByText("Locked by a manager")).toBeInTheDocument();
  });

  it("copies the apartments of one floor to an empty floor with nothing installed", () => {
    const onChange = setup([apt("1", 20, 9.52), apt("2", 20, 23.882)]);
    openFloor("Floor 26");
    fireEvent.change(screen.getByLabelText("Copy apartments from"), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "Copy its apartments" }));
    expect(onChange).toHaveBeenCalledWith([
      apt("1", 20, 9.52), apt("2", 20, 23.882),
      { ...apt("1", 0, 9.52), floor: "26" }, { ...apt("2", 0, 23.882), floor: "26" },
    ]);
  });
});
