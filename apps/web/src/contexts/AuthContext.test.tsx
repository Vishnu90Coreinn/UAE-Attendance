import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiGet, apiPost, setAuthToken } from "../api/client";
import * as authApi from "../api/auth";
import { ApiError } from "../api/client";
import { AuthProvider, TOKEN_STORAGE_KEY, useAuth } from "./AuthContext";

vi.mock("../api/auth");

const admin = { id: 1, username: "admin", role: "Administrator" as const };

function Probe() {
  const { status, user, token, login, logout } = useAuth();
  return (
    <div>
      <p data-testid="status">{status}</p>
      <p data-testid="user">{user ? `${user.username} (${user.role})` : "none"}</p>
      <p data-testid="access">{JSON.stringify({permissions:user?.permissions, hiddenOnPhone:user?.hiddenOnPhone})}</p><p data-testid="token">{token ?? "none"}</p>
      <button onClick={() => login("admin", "pw").catch(() => undefined)}>login</button>
      <button onClick={() => logout()}>logout</button>
    </div>
  );
}

function renderProvider() {
  return render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.mocked(authApi.login).mockResolvedValue({
    token: "tok-1",
    expiresUtc: "2026-10-20T20:00:00Z",
    user: admin,
  });
  vi.mocked(authApi.getMe).mockResolvedValue(admin);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  setAuthToken(null);
});

describe("AuthProvider", () => {
  it("starts signed out when nothing is stored", () => {
    renderProvider();

    expect(screen.getByTestId("status")).toHaveTextContent("signedOut");
    expect(authApi.getMe).not.toHaveBeenCalled();
  });

  it("login stores the token, mirrors it to localStorage and signs in", async () => {
    const user = userEvent.setup();
    renderProvider();

    await user.click(screen.getByText("login"));

    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("signedIn"));
    expect(authApi.login).toHaveBeenCalledWith("admin", "pw");
    expect(screen.getByTestId("user")).toHaveTextContent("admin (Administrator)");
    expect(screen.getByTestId("token")).toHaveTextContent("tok-1");
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe("tok-1");
  });

  it("login failure leaves the user signed out and rethrows", async () => {
    vi.mocked(authApi.login).mockRejectedValue(new ApiError(401, "Invalid username or password."));
    let captured: ReturnType<typeof useAuth> | undefined;
    function Capture() {
      captured = useAuth();
      return null;
    }
    render(
      <AuthProvider>
        <Capture />
      </AuthProvider>,
    );

    await expect(captured!.login("admin", "bad")).rejects.toThrow("Invalid username or password.");

    expect(captured!.status).toBe("signedOut");
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it("logout clears the state and the stored token", async () => {
    const user = userEvent.setup();
    renderProvider();
    await user.click(screen.getByText("login"));
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("signedIn"));

    await user.click(screen.getByText("logout"));

    expect(screen.getByTestId("status")).toHaveTextContent("signedOut");
    expect(screen.getByTestId("user")).toHaveTextContent("none");
    expect(screen.getByTestId("token")).toHaveTextContent("none");
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it("restores a stored token by validating it with getMe", async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, "stored-tok");
    renderProvider();

    expect(screen.getByTestId("status")).toHaveTextContent("loading");
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("signedIn"));
    expect(authApi.getMe).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("user")).toHaveTextContent("admin (Administrator)");
    expect(screen.getByTestId("token")).toHaveTextContent("stored-tok");
  });

  it("sends the restored token with API calls", async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, "stored-tok");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderProvider();
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("signedIn"));

    await apiGet("/api/thing");

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.headers).toMatchObject({ Authorization: "Bearer stored-tok" });
  });

  it("discards a stored token the server rejects", async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, "stale-tok");
    vi.mocked(authApi.getMe).mockRejectedValue(new ApiError(401, "Unauthorized"));
    renderProvider();

    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("signedOut"));
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(screen.getByTestId("token")).toHaveTextContent("none");
  });

  it("signs out when any API call later returns 401", async () => {
    const user = userEvent.setup();
    renderProvider();
    await user.click(screen.getByText("login"));
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("signedIn"));
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ title: "Unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/problem+json" },
        }),
      ),
    );

    await act(async () => {
      await apiGet("/api/thing").catch(() => undefined);
    });

    expect(screen.getByTestId("status")).toHaveTextContent("signedOut");
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it("still works when localStorage throws", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const user = userEvent.setup();
    renderProvider();

    await user.click(screen.getByText("login"));

    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("signedIn"));
    vi.restoreAllMocks();
  });
});

describe("a replaced token", () => {
  it("is kept for the next page load, and a rejected older tab does not remove it", async () => {
    const actual = await vi.importActual<typeof import("../api/client")>("../api/client");
    const user = userEvent.setup();
    renderProvider();
    await user.click(screen.getByRole("button", { name: "login" }));
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("signedIn"));

    await act(() => actual.renewingToken(async () => ({ token: "tok-2" })));

    expect(screen.getByTestId("token")).toHaveTextContent("tok-2");
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe("tok-2");

    // Another tab has since stored a newer token; this tab's one is refused.
    localStorage.setItem(TOKEN_STORAGE_KEY, "tok-3");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 401 })));
    await act(() => apiGet("/api/anything").catch(() => undefined));

    expect(screen.getByTestId("status")).toHaveTextContent("signedOut");
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe("tok-3");
  });
});

// "signedIn" is on screen before the effect that listens for a return to the app has run, so wait for the listener itself.
async function returningIsWatched(listen: { mock: { calls: unknown[][] } }) {
  await waitFor(() => expect(listen.mock.calls.some(([type]) => type === "focus")).toBe(true));
}

it("refreshes permissions and phone visibility when returning to the app", async () => {
  const listen = vi.spyOn(window, "addEventListener");
  localStorage.setItem(TOKEN_STORAGE_KEY,"stored-tok");
  renderProvider();
  await waitFor(()=>expect(screen.getByTestId("status")).toHaveTextContent("signedIn"));
  vi.mocked(authApi.getMe).mockResolvedValue({...admin, permissions:["workers.view"], hiddenOnPhone:["my-expenses"]});
  await returningIsWatched(listen);
  await act(async()=>{ window.dispatchEvent(new Event("focus")); });
  expect(screen.getByTestId("access")).toHaveTextContent("my-expenses");
});
it("refreshes access after a successful role mutation", async () => {
  localStorage.setItem(TOKEN_STORAGE_KEY,"stored-tok");renderProvider();
  await waitFor(()=>expect(screen.getByTestId("status")).toHaveTextContent("signedIn"));
  vi.mocked(authApi.getMe).mockResolvedValue({...admin, permissions:[], hiddenOnPhone:["my-expenses"]});
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(null,{status:204})));
  await act(async()=>{ await apiPost("/api/roles",{}); });
  expect(screen.getByTestId("access")).toHaveTextContent("my-expenses");
});
it("refreshes stale permission state after a forbidden request", async () => {
  localStorage.setItem(TOKEN_STORAGE_KEY,"stored-tok");renderProvider();
  await waitFor(()=>expect(screen.getByTestId("status")).toHaveTextContent("signedIn"));
  vi.mocked(authApi.getMe).mockResolvedValue({...admin, permissions:[], hiddenOnPhone:["workers"]});
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(null,{status:403})));
  await act(async()=>{ await apiGet("/api/workers").catch(()=>{}); });
  expect(screen.getByTestId("access")).toHaveTextContent("workers");
  expect(screen.getByTestId("status")).toHaveTextContent("signedIn");
});
it("picks up external role changes within 30 seconds while visible", async () => {
  vi.useFakeTimers();
  renderProvider();
  await act(async()=>{fireEvent.click(screen.getByText("login"));});
  vi.mocked(authApi.getMe).mockResolvedValue({...admin,permissions:[],hiddenOnPhone:["my-expenses"]});
  await act(async()=>{await vi.advanceTimersByTimeAsync(30000);});
  expect(screen.getByTestId("access")).toHaveTextContent("my-expenses");
});
it("does not restore an old session when a refresh finishes after logout", async () => {
  const listen = vi.spyOn(window, "addEventListener");
  localStorage.setItem(TOKEN_STORAGE_KEY,"stored-tok");renderProvider();
  await waitFor(()=>expect(screen.getByTestId("status")).toHaveTextContent("signedIn"));
  let finish!:(user:authApi.CurrentUser)=>void;
  vi.mocked(authApi.getMe).mockReturnValue(new Promise(resolve=>{finish=resolve;}));
  await returningIsWatched(listen);
  await act(async()=>{window.dispatchEvent(new Event("focus"));});
  expect(authApi.getMe).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByText("logout"));
  await act(async()=>{finish({...admin,hiddenOnPhone:["workers"]});});
  expect(screen.getByTestId("status")).toHaveTextContent("signedOut");
});

it("queues a fresh read when a role save overlaps an older refresh", async () => {
  const listen = vi.spyOn(window, "addEventListener");
  localStorage.setItem(TOKEN_STORAGE_KEY,"stored-tok");renderProvider();
  await waitFor(()=>expect(screen.getByTestId("status")).toHaveTextContent("signedIn"));
  let finish!:(user:authApi.CurrentUser)=>void;
  vi.mocked(authApi.getMe).mockReturnValueOnce(new Promise(resolve=>{finish=resolve;}))
    .mockResolvedValueOnce({...admin,permissions:[],hiddenOnPhone:["my-expenses"]});
  await returningIsWatched(listen);
  await act(async()=>{window.dispatchEvent(new Event("focus"));});
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(null,{status:204})));
  let saved=false;
  await act(async()=>{void apiPost("/api/roles",{}).then(()=>{saved=true;});});
  // The successful save must finish even while the older access read is still pending.
  expect(saved).toBe(true);
  await act(async()=>{finish({...admin,permissions:["workers.view"],hiddenOnPhone:[]});});
  expect(authApi.getMe).toHaveBeenCalledTimes(3);
  expect(screen.getByTestId("access")).toHaveTextContent("my-expenses");
});

it("keeps the same user object when a refresh finds nothing changed", async () => {
  const listen = vi.spyOn(window, "addEventListener");
  localStorage.setItem(TOKEN_STORAGE_KEY,"stored-tok");
  vi.mocked(authApi.getMe).mockImplementation(async()=>({...admin}));
  const seen = new Set<unknown>();
  function Watch() { const { user } = useAuth(); if (user) seen.add(user); return null; }
  render(<AuthProvider><Watch /></AuthProvider>);
  await waitFor(()=>expect(seen.size).toBe(1));
  await returningIsWatched(listen);
  await act(async()=>{ window.dispatchEvent(new Event("focus")); });
  expect(authApi.getMe).toHaveBeenCalledTimes(2);
  expect(seen.size).toBe(1);
});
