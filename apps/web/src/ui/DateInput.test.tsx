import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { DateInput } from "./DateInput";
import { parseDayFirst } from "./parseDayFirst";

describe("parseDayFirst", () => {
  it.each(["3/11/2026", "03-11-2026", "3.11.26", "3 Nov 2026", "03112026", "2026-11-03"])("reads %s as 3 November", (text) => {
    expect(parseDayFirst(text)).toBe("2026-11-03");
  });

  it.each(["", "31/2/2026", "11/23/2026", "3/11", "next week"])("refuses %s", (text) => {
    expect(parseDayFirst(text)).toBeNull();
  });

  it("waits for the whole year while typing", () => {
    expect(parseDayFirst("3/11/20", false)).toBeNull();
  });
});

function setup({ initial = "2026-11-03", accept = true, max }: { initial?: string; accept?: boolean; max?: string } = {}) {
  const onChange = vi.fn();
  function Box() {
    const [value, setValue] = useState(initial);
    return (
      <form aria-label="f">
        <label htmlFor="d">Paid on</label>
        <DateInput id="d" value={value} max={max} onChange={(e) => { onChange(e.target.value); if (accept) setValue(e.target.value); }} />
        <button type="button">Elsewhere</button>
      </form>
    );
  }
  render(<Box />);
  return { onChange, box: screen.getByLabelText("Paid on") as HTMLInputElement, user: userEvent.setup() };
}

describe("DateInput", () => {
  it("shows the date day first", () => {
    expect(setup().box).toHaveValue("3 Nov 2026");
  });

  it("takes a date typed day first and hands on yyyy-MM-dd", async () => {
    const { box, user, onChange } = setup();
    await user.clear(box);
    await user.type(box, "5/12/2026");
    await user.tab();
    expect(onChange).toHaveBeenLastCalledWith("2026-12-05");
    expect(box).toHaveValue("5 Dec 2026");
  });

  it("marks text that is not a date and leaves the value empty", async () => {
    const { box, user, onChange } = setup();
    await user.clear(box);
    await user.type(box, "31/2/2026");
    await user.tab();
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(box).toHaveValue("31/2/2026");
    expect(box).toBeInvalid();
  });

  it("keeps a wrong date typed over a good one, so it can be corrected", async () => {
    const { box, user, onChange } = setup();
    await user.tripleClick(box);
    await user.keyboard("31/2/2026");
    await user.tab();
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(box).toHaveValue("31/2/2026");
    expect(box).toBeInvalid();
  });

  it("goes back to the old date, and does not ask twice, when the screen turns a date down", async () => {
    const { box, user, onChange } = setup({ accept: false });
    await user.clear(box);
    onChange.mockClear();
    await user.type(box, "5/12/2026");
    await user.tab();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(box).toHaveValue("3 Nov 2026");
  });

  it("fails the form check past the latest date allowed", () => {
    const { box } = setup({ max: "2026-11-01" });
    expect(box.validationMessage).toBe("Enter a date on or before 1 Nov 2026.");
  });

  it("opens the browser's calendar and takes the date picked there", async () => {
    const { box, user, onChange } = setup();
    const native = document.querySelector<HTMLInputElement>("[data-native-date]")!;
    native.showPicker = vi.fn();
    await user.click(screen.getByRole("button", { name: "Show calendar" }));
    expect(native.showPicker).toHaveBeenCalled();
    fireEvent.change(native, { target: { value: "2026-12-24" } });
    expect(onChange).toHaveBeenLastCalledWith("2026-12-24");
    expect(box).toHaveValue("24 Dec 2026");
  });
});
