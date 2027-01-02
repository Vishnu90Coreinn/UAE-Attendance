import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { PhoneShell } from "./PhoneShell";

const toggle = vi.fn();
const test = vi.fn();
let state = "off";
vi.mock("../usePushToggle", () => ({
  usePushToggle: () => ({ state, busy: false, toggle, test, label: "Turn on notifications", visible: true }),
}));

it("offers Turn on notifications in the phone account sheet", async () => {
  render(
    <MemoryRouter>
      <PhoneShell
        companyName="Co"
        user={{ id: 1, username: "sup1", role: "Supervisor" }}
        attendanceAttention={0}
        onChangePassword={() => undefined}
        onSignOut={() => undefined}
      >
        <p>page</p>
      </PhoneShell>
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole("button", { name: /account/i }));
  await userEvent.click(await screen.findByRole("button", { name: "Turn on notifications" }));
  expect(toggle).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: "Send test notification" })).not.toBeInTheDocument();
});

it("sends a test notification once notifications are on", async () => {
  state = "on";
  render(
    <MemoryRouter>
      <PhoneShell
        companyName="Co"
        user={{ id: 1, username: "sup1", role: "Supervisor" }}
        attendanceAttention={0}
        onChangePassword={() => undefined}
        onSignOut={() => undefined}
      >
        <p>page</p>
      </PhoneShell>
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole("button", { name: /account/i }));
  await userEvent.click(await screen.findByRole("button", { name: "Send test notification" }));
  expect(test).toHaveBeenCalledTimes(1);
});
