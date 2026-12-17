import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SiteApartment } from "../../api/siteProgress";
import { BalustradePanel } from "./BalustradePanel";

const apt = (apartment: string, glassInstalled: number, metres = 9.52, floor = "25", glassTotal = 20): SiteApartment => ({ floor, apartment, glassTotal, glassInstalled, metres });

function setup(apartments: SiteApartment[], extra: Partial<Parameters<typeof BalustradePanel>[0]> = {}) {
  const onChange = vi.fn();
  render(<BalustradePanel floors={["25", "26"]} apartments={apartments} canEdit canSetup lockedFloors={new Set()} onChange={onChange} {...extra} />);
  return onChange;
}

const openFloor = (name: string) => fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}`) }));
const edit = () => fireEvent.click(screen.getByRole("button", { name: "Edit apartments" }));

describe("BalustradePanel", () => {
  it("stays one quiet line until balustrade is wanted, then opens the first floor to add to", () => {
    setup([]);
    expect(screen.queryByLabelText("Apartment no.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Track balustrade apartments" }));
    expect(screen.getByLabelText("Apartment no.")).toBeInTheDocument();
  });

  it("shows nothing to a reader when there are no apartments", () => {
    const { container } = render(<BalustradePanel floors={["25"]} apartments={[]} canEdit={false} canSetup={false} lockedFloors={new Set()} onChange={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("lists each floor as one line with its progress, and keeps the apartments folded until it is opened", () => {
    setup([apt("1", 20), apt("2", 5)]);
    const floor = screen.getByRole("region", { name: "Floor 25" });
    expect(within(floor).getByText("1 of 2 apartments done")).toBeInTheDocument();
    expect(within(floor).getByText("25 of 40 glass · 19.04 LM")).toBeInTheDocument();
    expect(screen.queryByText("Apt 1")).not.toBeInTheDocument();
    openFloor("Floor 25");
    expect(screen.getByText("Apt 1")).toBeInTheDocument();
  });

  it("starts on updating glass, with a square for every panel", () => {
    setup([apt("1", 3)]);
    openFloor("Floor 25");
    expect(screen.getByRole("button", { name: "Update glass" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("button", { name: /Floor 25, apartment 1: glass \d+ of 20/ })).toHaveLength(20);
    expect(screen.getByRole("button", { name: /glass 3 of 20/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /glass 4 of 20/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("fills up to the square that is tapped, and taking the last filled one back undoes it", () => {
    const onChange = setup([apt("1", 3)]);
    openFloor("Floor 25");
    fireEvent.click(screen.getByRole("button", { name: /glass 8 of 20/ }));
    expect(onChange).toHaveBeenLastCalledWith([apt("1", 8)]);
    fireEvent.click(screen.getByRole("button", { name: /glass 3 of 20/ }));
    expect(onChange).toHaveBeenLastCalledWith([apt("1", 2)]);
  });

  it("adds or removes one glass with the buttons, and finishes an apartment with All done", () => {
    const onChange = setup([apt("1", 5), apt("2", 0)]);
    openFloor("Floor 25");
    fireEvent.click(screen.getByRole("button", { name: /apartment 1: add one glass/ }));
    expect(onChange).toHaveBeenLastCalledWith([apt("1", 6), apt("2", 0)]);
    fireEvent.click(screen.getByRole("button", { name: /apartment 1: remove one glass/ }));
    expect(onChange).toHaveBeenLastCalledWith([apt("1", 4), apt("2", 0)]);
    fireEvent.click(screen.getByRole("button", { name: /apartment 2: all glass installed/ }));
    expect(onChange).toHaveBeenLastCalledWith([apt("1", 5), apt("2", 20)]);
    // Nothing to take away from an empty apartment.
    expect(screen.getByRole("button", { name: /apartment 2: remove one glass/ })).toBeDisabled();
  });

  it("shows a finished apartment as done, with only an undo", () => {
    const onChange = setup([apt("1", 20)]);
    openFloor("Floor 25");
    expect(screen.getByText("Floor complete")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /apartment 1: add one glass/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /apartment 1: undo/ }));
    expect(onChange).toHaveBeenLastCalledWith([apt("1", 19)]);
  });

  it("swaps the squares for a bar when an apartment has too many panels to count by eye", () => {
    setup([apt("1", 30, 9.52, "25", 90)]);
    openFloor("Floor 25");
    expect(screen.queryByRole("button", { name: /glass 1 of 90/ })).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "30 of 90 glass installed" })).toBeInTheDocument();
  });

  it("edits setup on its own screen: glass count, metres to the millimetre, remove", () => {
    const onChange = setup([apt("1", 12), apt("2", 0)]);
    openFloor("Floor 25");
    edit();
    expect(screen.queryByRole("button", { name: /add one glass/ })).not.toBeInTheDocument();
    // Fewer panels than are already installed pulls the installed count down with it.
    fireEvent.change(screen.getByLabelText(/apartment 1, glass total/), { target: { value: "10" } });
    expect(onChange).toHaveBeenLastCalledWith([apt("1", 10, 9.52, "25", 10), apt("2", 0)]);
    const metres = screen.getByLabelText(/apartment 2, running metres/);
    fireEvent.change(metres, { target: { value: "23.8824" } });
    fireEvent.blur(metres);
    expect(onChange).toHaveBeenLastCalledWith([apt("1", 12), apt("2", 0, 23.882)]);
    fireEvent.click(screen.getByRole("button", { name: /Remove Floor 25, apartment 2/ }));
    expect(onChange).toHaveBeenLastCalledWith([apt("1", 12)]);
  });

  it("adds an apartment to the open floor, with metres to the millimetre", () => {
    const onChange = setup([apt("1", 0)]);
    openFloor("Floor 25");
    edit();
    fireEvent.change(screen.getByLabelText("Apartment no."), { target: { value: "4&5" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Metres (LM)" }), { target: { value: "23.8824" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(onChange).toHaveBeenCalledWith([apt("1", 0), { floor: "25", apartment: "4&5", glassTotal: 20, glassInstalled: 0, metres: 23.882 }]);
  });

  it("refuses an apartment number that is already on the floor", () => {
    const onChange = setup([apt("1", 0)]);
    openFloor("Floor 25");
    edit();
    fireEvent.change(screen.getByLabelText("Apartment no."), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Apartment 1 is already on this floor.");
  });

  it("keeps a locked floor read-only for a supervisor", () => {
    setup([apt("1", 5)], { lockedFloors: new Set(["25"]) });
    openFloor("Floor 25");
    expect(screen.getByText("Locked by a manager")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add one glass/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /glass 3 of 20/ })).toBeDisabled();
    edit();
    expect(screen.getByLabelText(/apartment 1, glass total/)).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Remove/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Apartment no.")).not.toBeInTheDocument();
  });

  it("copies the apartments of one floor to an empty floor with nothing installed", () => {
    const onChange = setup([apt("1", 20, 9.52), apt("2", 20, 23.882)]);
    edit();
    openFloor("Floor 26");
    fireEvent.change(screen.getByLabelText("Copy apartments from"), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "Copy its apartments" }));
    expect(onChange).toHaveBeenCalledWith([
      apt("1", 20, 9.52), apt("2", 20, 23.882),
      { ...apt("1", 0, 9.52), floor: "26" }, { ...apt("2", 0, 23.882), floor: "26" },
    ]);
  });

  it("lets a supervisor update glass but not set apartments up", () => {
    setup([apt("1", 3)], { canSetup: false });
    openFloor("Floor 25");
    expect(screen.getByRole("button", { name: /apartment 1: add one glass/ })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Edit apartments" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Apartment no.")).not.toBeInTheDocument();
  });

  it("offers no way to start balustrade without the setup right", () => {
    const { container } = render(<BalustradePanel floors={["25"]} apartments={[]} canEdit canSetup={false} lockedFloors={new Set()} onChange={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows a floor under the name Site Progress gives it, adding the word Floor only to a bare number", () => {
    render(<BalustradePanel floors={["First Floor", "2 nd Floor", "25"]} apartments={[apt("1", 0, 9.52, "First Floor")]} canEdit canSetup lockedFloors={new Set()} onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: /^First Floor/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^2 nd Floor/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Floor 25/ })).toBeInTheDocument();
    expect(screen.queryByText("Floor First Floor")).not.toBeInTheDocument();
  });
});
