import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { BalustradeFloor } from "../../api/progressClaims";
import { FloorPicker } from "./FloorPicker";

const apartment = (name: string, installed: number, metres: number, total = metres) => ({ apartment: name, glassTotal: 20, glassInstalled: installed, metres, totalMetres: total });
const floors: BalustradeFloor[] = [
  { floor: "25", complete: false, claimed: false, metres: 14.28, totalMetres: 19.04, apartments: [apartment("1", 20, 9.52), apartment("2", 10, 4.76, 9.52)] },
  { floor: "26", complete: false, claimed: false, metres: 0, totalMetres: 9.52, apartments: [apartment("1", 0, 0, 9.52)] },
  { floor: "27", complete: true, claimed: true, metres: 0, totalMetres: 9.52, apartments: [apartment("1", 20, 0, 9.52)] },
];

function show(chosen: string[] = [], onToggle = vi.fn()) {
  render(
    <MemoryRouter>
      <FloorPicker floors={floors} chosen={chosen} editable claimedApartments={{}} onToggle={onToggle} onChooseReady={vi.fn()} />
    </MemoryRouter>,
  );
  return onToggle;
}

describe("FloorPicker", () => {
  it("lets a floor that is not finished be claimed for the glass installed so far", () => {
    const onToggle = show();
    expect(screen.getByText(/Part claim: 1 of 2 apartments still to finish/)).toBeInTheDocument();
    const box = screen.getByRole("checkbox", { name: /Floor 25/ });
    expect(box).toBeEnabled();
    fireEvent.click(box);
    expect(onToggle).toHaveBeenCalledWith("25");
    expect(screen.getByText(/of 19\.04/)).toBeInTheDocument();
  });

  it("says why a floor with nothing new to bill cannot be ticked", () => {
    show();
    expect(screen.getByRole("checkbox", { name: /Floor 26/ })).toBeDisabled();
    expect(screen.getByText("No new glass installed to claim")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Floor 27/ })).toBeDisabled();
    expect(screen.getByText("Claimed before")).toBeInTheDocument();
  });
});
