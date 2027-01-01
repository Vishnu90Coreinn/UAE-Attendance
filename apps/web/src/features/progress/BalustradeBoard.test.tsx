import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SiteApartment, SiteFloor } from "../../api/siteProgress";
import { BalustradeBoard } from "./BalustradeBoard";

const apt = (apartment: string, glassInstalled: number, metres = 9.52, floor = "25", glassTotal = 20): SiteApartment => ({ floor, apartment, glassTotal, glassInstalled, metres });

const floor = (name: string, extra: Partial<SiteFloor> = {}): SiteFloor => ({ floor: name, frames: 0, glass: 0, shutters: 0, alignment: "NotComplete", completion: "NotStarted", wirStatus: "Pending", remarks: "", ...extra });

type Props = Parameters<typeof BalustradeBoard>[0];

function setup(apartments: SiteApartment[], extra: Partial<Props> = {}) {
  const props: Props = {
    floors: [floor("25"), floor("26")], apartments, canEdit: true, canSetup: true, canLock: false,
    onFloorChange: vi.fn(), onAddFloor: vi.fn(), onRenameFloor: vi.fn(), onDeleteFloor: vi.fn(), onApartmentsChange: vi.fn(), ...extra,
  };
  render(<BalustradeBoard {...props} />);
  return { onChange: vi.mocked(props.onApartmentsChange), onFloorChange: vi.mocked(props.onFloorChange), onAddFloor: vi.mocked(props.onAddFloor) };
}

const openFloor = (name: string) => fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}`) }));
const editApartment = (apartment: string) => fireEvent.click(screen.getByRole("button", { name: `Edit Floor 25, apartment ${apartment}` }));

describe("BalustradeBoard", () => {
  it("shows each floor once, with its statuses, progress and apartments in the same block", () => {
    setup([apt("1", 20), apt("2", 5)]);
    const block = screen.getByRole("region", { name: "Floor 25" });
    expect(within(block).getByText("1 of 2 apartments done")).toBeInTheDocument();
    expect(within(block).getByText("25 of 40 glass · 11.9 of 19.04 LM")).toBeInTheDocument();
    for (const status of ["alignment", "completion", "WIR status"]) expect(within(block).getByRole("combobox", { name: `Floor 25 ${status}` })).toBeInTheDocument();
    expect(screen.queryByText("Apt 1")).not.toBeInTheDocument();
    openFloor("Floor 25");
    expect(within(block).getByText("Apt 1")).toBeInTheDocument();
  });

  it("shows the metres of the glass that is in, for one panel of eight", () => {
    setup([apt("4", 1, 23.882, "25", 8)]);
    openFloor("Floor 25");
    expect(screen.getByText("1 of 8 glass · 2.985 of 23.882 LM")).toBeInTheDocument();
    // The project total and the apartment card.
    expect(screen.getAllByText("2.985")).toHaveLength(2);
  });

  it("changes a floor's status on the floor itself", () => {
    const { onFloorChange } = setup([]);
    fireEvent.change(screen.getByRole("combobox", { name: "Floor 26 WIR status" }), { target: { value: "Approved" } });
    expect(onFloorChange).toHaveBeenCalledWith(1, { wirStatus: "Approved" });
  });

  it("adds a floor by its name alone and refuses one already there", () => {
    const { onAddFloor } = setup([]);
    fireEvent.change(screen.getByLabelText("New floor name"), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "Add floor" }));
    expect(screen.getByRole("alert")).toHaveTextContent("This floor is already in the report.");
    fireEvent.change(screen.getByLabelText("New floor name"), { target: { value: " 27 " } });
    fireEvent.click(screen.getByRole("button", { name: "Add floor" }));
    expect(onAddFloor).toHaveBeenCalledWith("27");
  });

  it("has a square for every panel, filling up to the one tapped", () => {
    const { onChange } = setup([apt("1", 3)]);
    openFloor("Floor 25");
    expect(screen.getAllByRole("button", { name: /Floor 25, apartment 1: glass \d+ of 20/ })).toHaveLength(20);
    fireEvent.click(screen.getByRole("button", { name: /glass 8 of 20/ }));
    expect(onChange).toHaveBeenLastCalledWith([apt("1", 8)]);
    fireEvent.click(screen.getByRole("button", { name: /glass 3 of 20/ }));
    expect(onChange).toHaveBeenLastCalledWith([apt("1", 2)]);
  });

  it("adds or removes one glass with the buttons, and finishes an apartment with All done", () => {
    const { onChange } = setup([apt("1", 5), apt("2", 0)]);
    openFloor("Floor 25");
    fireEvent.click(screen.getByRole("button", { name: /apartment 1: add one glass/ }));
    expect(onChange).toHaveBeenLastCalledWith([apt("1", 6), apt("2", 0)]);
    fireEvent.click(screen.getByRole("button", { name: /apartment 2: all glass installed/ }));
    expect(onChange).toHaveBeenLastCalledWith([apt("1", 5), apt("2", 20)]);
    expect(screen.getByRole("button", { name: /apartment 2: remove one glass/ })).toBeDisabled();
  });

  it("swaps the squares for a bar when an apartment has too many panels to count by eye", () => {
    setup([apt("1", 30, 9.52, "25", 90)]);
    openFloor("Floor 25");
    expect(screen.queryByRole("button", { name: /glass 1 of 90/ })).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "30 of 90 glass installed" })).toBeInTheDocument();
  });

  it("edits an apartment's glass count and metres on its own card, and removes it", () => {
    const { onChange } = setup([apt("1", 12), apt("2", 0)]);
    openFloor("Floor 25");
    editApartment("1");
    fireEvent.change(screen.getByLabelText(/apartment 1, glass total/), { target: { value: "10" } });
    // The panel length stays, so half the glass is half the metres.
    expect(onChange).toHaveBeenLastCalledWith([apt("1", 10, 4.76, "25", 10), apt("2", 0)]);
    editApartment("2");
    const metres = screen.getByLabelText(/apartment 2, LM per glass/);
    fireEvent.change(metres, { target: { value: "1.171" } });
    fireEvent.blur(metres);
    expect(onChange).toHaveBeenLastCalledWith([apt("1", 12), apt("2", 0, 23.42)]);
    fireEvent.click(screen.getByRole("button", { name: /Remove Floor 25, apartment 2/ }));
    expect(onChange).toHaveBeenLastCalledWith([apt("1", 12)]);
  });

  it("adds an apartment to the open floor, and refuses a number already on it", () => {
    const { onChange } = setup([apt("1", 0)]);
    openFloor("Floor 25");
    fireEvent.change(screen.getByLabelText("Apartment no."), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Add apartment" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Apartment 1 is already on this floor.");
    fireEvent.change(screen.getByLabelText("Apartment no."), { target: { value: "4&5" } });
    fireEvent.change(screen.getByRole("textbox", { name: "LM per glass" }), { target: { value: "1.171" } });
    expect(screen.getByText("20 glass = 23.42 LM")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add apartment" }));
    expect(onChange).toHaveBeenCalledWith([apt("1", 0), { floor: "25", apartment: "4&5", glassTotal: 20, glassInstalled: 0, metres: 23.42 }]);
  });

  it("copies the apartments of one floor to an empty floor with nothing installed", () => {
    const { onChange } = setup([apt("1", 20, 9.52), apt("2", 20, 23.882)]);
    openFloor("Floor 26");
    fireEvent.change(screen.getByLabelText("Copy apartments from"), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "Copy its apartments" }));
    expect(onChange).toHaveBeenCalledWith([
      apt("1", 20, 9.52), apt("2", 20, 23.882),
      { ...apt("1", 0, 9.52), floor: "26" }, { ...apt("2", 0, 23.882), floor: "26" },
    ]);
  });

  it("keeps a locked floor read-only", () => {
    setup([apt("1", 5)], { floors: [floor("25", { isLocked: true })] });
    openFloor("Floor 25");
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add one glass/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /glass 3 of 20/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /^Edit / })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Apartment no.")).not.toBeInTheDocument();
  });

  it("lets a supervisor update glass but not set apartments up", () => {
    setup([apt("1", 3)], { canSetup: false });
    openFloor("Floor 25");
    expect(screen.getByRole("button", { name: /apartment 1: add one glass/ })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /^Edit / })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Apartment no.")).not.toBeInTheDocument();
  });

  it("shows a floor under the name Site Progress gives it, adding the word Floor only to a bare number", () => {
    setup([], { floors: [floor("First Floor"), floor("25")] });
    expect(screen.getByRole("region", { name: "First Floor" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Floor 25" })).toBeInTheDocument();
  });
});
