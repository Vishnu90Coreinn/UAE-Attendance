import { notify } from "../ui/notify";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getMe, login as loginRequest, type CurrentUser } from "../api/auth";
import { setAccessChangedHandler, setAuthToken, setTokenRenewedHandler, setUnauthorizedHandler } from "../api/client";

export const TOKEN_STORAGE_KEY = "hrpayroll.authToken";

export type AuthStatus = "loading" | "signedOut" | "signedIn";

interface AuthState {
  status: AuthStatus;
  user: CurrentUser | null;
  token: string | null;
}

export interface AuthContextValue extends AuthState {
  /** Rejects with the ApiError when sign-in fails; the caller shows the message. */
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  /** The signed-in account has just set the new password it was asked for. */
  passwordChanged?: () => void;
}

const SIGNED_OUT: AuthState = { status: "signedOut", user: null, token: null };

// localStorage keeps the user signed in across app restarts (installed phone app); it can throw (blocked storage, private modes), so every access is guarded.
function readStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // The in-memory token still works for this page load.
  }
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(() => {
    const stored = readStoredToken();
    return stored ? { status: "loading", user: null, token: stored } : SIGNED_OUT;
  });

  // The token this tab signed in with, so a rejected one does not remove a newer one that another tab has stored.
  const tokenRef = useRef(state.token);
  const refreshRef = useRef<{ token: string; promise: Promise<void>; invalidated: boolean } | null>(null);

  const refreshAccess = useCallback(function refresh(invalidate = false): Promise<void> {
    const token = tokenRef.current;
    if (!token) return Promise.resolve();
    if (refreshRef.current?.token === token) {
      if (invalidate) refreshRef.current.invalidated = true;
      return refreshRef.current.promise;
    }
    const pending = { token, promise: Promise.resolve(), invalidated: false };
    pending.promise = getMe().then((user) => {
      if (!pending.invalidated && tokenRef.current === token) {
        // Screens reload when the user object changes, so an unchanged account keeps the one it has.
        setState((current) => current.status === "signedIn" && current.token === token && JSON.stringify(current.user) !== JSON.stringify(user)
          ? { ...current, user } : current);
      }
    }).catch(() => {
      // The API client handles expired tokens. A transient network failure keeps the current session.
    }).finally(() => {
      if (refreshRef.current === pending) {
        refreshRef.current = null;
        // An access mutation may have committed after this read began. Do not publish its stale result.
        if (pending.invalidated && tokenRef.current === token) void refresh();
      }
    });
    refreshRef.current = pending;
    return pending.promise;
  }, []);

  const clearSession = useCallback(() => {
    setAuthToken(null);
    storeToken(null);
    tokenRef.current = null;
    setState(SIGNED_OUT);
  }, []);

  const expireSession = useCallback(() => {
    const stored = readStoredToken();
    if (stored === null || stored === tokenRef.current) {
      clearSession();
      return;
    }
    setAuthToken(null);
    tokenRef.current = null;
    setState(SIGNED_OUT);
  }, [clearSession]);

  useEffect(() => {
    setUnauthorizedHandler(expireSession);
    setAccessChangedHandler(() => refreshAccess(true));
    setTokenRenewedHandler((token) => {
      storeToken(token);
      tokenRef.current = token;
      setState((current) => (current.status === "signedIn" ? { ...current, token } : current));
    });
    return () => {
      setUnauthorizedHandler(null);
      setAccessChangedHandler(null);
      setTokenRenewedHandler(null);
    };
  }, [expireSession, refreshAccess]);

  useEffect(() => {
    if (state.status !== "signedIn") return;
    const refreshVisible = () => { if (document.visibilityState === "visible") void refreshAccess(); };
    const timer = window.setInterval(refreshVisible, 30_000);
    window.addEventListener("focus", refreshVisible);
    window.addEventListener("online", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshVisible);
      window.removeEventListener("online", refreshVisible);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [state.status, refreshAccess]);

  // Restore: a token from a previous page load is only trusted once the server accepts it.
  useEffect(() => {
    const stored = readStoredToken();
    if (!stored) {
      return;
    }
    let cancelled = false;
    setAuthToken(stored);
    getMe()
      .then((user) => {
        if (!cancelled) {
          setState({ status: "signedIn", user, token: stored });
        }
      })
      .catch(() => {
        if (!cancelled) {
          clearSession();
        }
      });
    return () => {
      cancelled = true;
    };
  }, [clearSession]);

  const login = useCallback(async (username: string, password: string) => {
    const response = await loginRequest(username, password);
    setAuthToken(response.token);
    storeToken(response.token);
    tokenRef.current = response.token;
    setState({ status: "signedIn", user: response.user, token: response.token });
    if (response.notice) notify.important(response.notice);
  }, []);

  const passwordChanged = useCallback(() => {
    setState((current) => current.user ? { ...current, user: { ...current.user, mustChangePassword: false } } : current);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ ...state, login, logout: clearSession, passwordChanged }),
    [state, login, clearSession, passwordChanged],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside an AuthProvider.");
  }
  return context;
}
