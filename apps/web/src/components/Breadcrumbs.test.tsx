import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { useInnerView } from "../utils/useInnerView";
import { Breadcrumbs } from "./Breadcrumbs";
import { InnerCrumbProvider, useInnerCrumb } from "./InnerCrumb";
import type { NavItem } from "./navItems";

const items: NavItem[] = [
  { key: "dashboard", label: "Dashboard", shortLabel: "Home", path: "/dashboard" },
  { key: "workers", label: "Worker Directory", shortLabel: "Workers", path: "/workers" },
  { key: "attendance", label: "Daily Attendance", shortLabel: "Attendance", path: "/attendance" },
] as NavItem[];

function Claims() {
  const [open, show, close] = useInnerView("claim");
  useInnerCrumb(open ? `PI-0000${open}` : null, close);
  return open ? <h1>Claim {open}</h1> : <button type="button" onClick={() => show("2")}>Open claim</button>;
}

function Worker() {
  useInnerCrumb("Ahmed");
  return <h1>Ahmed</h1>;
}

function page(element: React.ReactNode) {
  return <InnerCrumbProvider><Breadcrumbs items={items} />{element}</InnerCrumbProvider>;
}

function renderAt(...entries: string[]) {
  const router = createMemoryRouter([
    { path: "/dashboard", element: <h1>Dashboard</h1> },
    { path: "/workers", element: page(<h1>Workers</h1>) },
    { path: "/workers/:id", element: page(<Worker />) },
    { path: "/attendance", element: page(<Claims />) },
  ], { initialEntries: entries, initialIndex: entries.length - 1 });
  render(<RouterProvider router={router} />);
  return router;
}

const trail = () => screen.getByRole("navigation", { name: "Breadcrumb" });

describe("Breadcrumbs", () => {
  it("links the group to its first screen and names the current one", () => {
    renderAt("/attendance");
    expect(screen.getByRole("link", { name: "Workforce" })).toHaveAttribute("href", "/workers");
    expect(trail()).toHaveTextContent("Daily Attendance");
    expect(screen.queryByRole("link", { name: "Daily Attendance" })).not.toBeInTheDocument();
  });

  it("shows the record inside a screen and links the screen back to its list", () => {
    renderAt("/workers", "/workers/7");
    expect(trail()).toHaveTextContent("Ahmed");
    expect(screen.getByRole("link", { name: "Worker Directory" })).toHaveAttribute("href", "/workers");
  });

  it("closes an inner view with the browser's Back, and from the trail", async () => {
    const user = userEvent.setup();
    const router = renderAt("/dashboard", "/attendance");
    await user.click(screen.getByRole("button", { name: "Open claim" }));
    expect(screen.getByRole("heading", { name: "Claim 2" })).toBeInTheDocument();
    expect(trail()).toHaveTextContent("PI-00002");

    await act(() => router.navigate(-1));
    expect(screen.getByRole("button", { name: "Open claim" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/attendance");

    await user.click(screen.getByRole("button", { name: "Open claim" }));
    await user.click(screen.getByRole("button", { name: "Daily Attendance" }));
    expect(screen.getByRole("button", { name: "Open claim" })).toBeInTheDocument();
    // Closing went back over the claim's entry, so Back now leaves the screen instead of reopening the claim.
    await act(() => router.navigate(-1));
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
  });

  it("closes a view opened from a link by dropping it from the address", async () => {
    const user = userEvent.setup();
    const router = renderAt("/attendance?claim=2");
    await user.click(screen.getByRole("button", { name: "Daily Attendance" }));
    expect(router.state.location.search).toBe("");
    expect(screen.getByRole("button", { name: "Open claim" })).toBeInTheDocument();
  });
});
