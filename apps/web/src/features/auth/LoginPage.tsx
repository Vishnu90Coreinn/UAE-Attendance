import { BrandLogo } from "../../components/BrandLogo";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Loader2, LogIn, ShieldCheck } from "lucide-react";
import { installation } from "../../branding";
import { ApiError } from "../../api/client";
import { useAuth } from "../../contexts/AuthContext";
import { Button, Field } from "../../ui";
import { delay, Skyline, Tower } from "./LoginScene";

interface FromLocation {
  pathname: string;
  search?: string;
  hash?: string;
}

/**
 * A phone brings up the keyboard the moment a field is focused, hiding the form it is meant to help with, so the
 * username field is only focused automatically with a mouse or trackpad.
 */
function shouldAutoFocus(): boolean {
  return typeof window.matchMedia !== "function" || !window.matchMedia("(pointer: coarse)").matches;
}

/** The text shown for a failed sign-in; a server error says so plainly rather than "Request failed (502)". */
function failureMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.status >= 500
      ? "The server is not responding right now. Wait a moment and try again."
      : error.message;
  }
  return "Something went wrong. Please try again.";
}

/** Where to go after signing in: the page ProtectedRoute bounced the user from, else the home page. */
function destinationFrom(state: unknown): string {
  const from = (state as { from?: FromLocation } | null)?.from;
  if (from && typeof from.pathname === "string" && from.pathname !== "/login") {
    return `${from.pathname}${from.search ?? ""}${from.hash ?? ""}`;
  }
  return "/";
}

export function LoginPage() {
  useEffect(() => {
    document.title = `Sign in · ${installation.shortName}`;
  }, []);
  const { status, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const usernameRef = useRef<HTMLInputElement>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoFocus] = useState(shouldAutoFocus);

  const destination = destinationFrom(location.state);

  if (status === "signedIn") {
    return <Navigate to={destination} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      await login(username.trim(), password);
      navigate(destination, { replace: true });
    } catch (e) {
      setError(failureMessage(e));
      setPending(false);
      usernameRef.current?.focus();
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-white text-ink-900 lg:grid lg:grid-cols-[minmax(0,1.3fr)_minmax(24rem,1fr)]">
      {/* Dusk over the city, and the company's glass tower going up in it. A block on top of a phone or tablet that
          the sign-in sheet slides up over; the left side of a wide screen. */}
      <div className="relative flex flex-col overflow-hidden bg-[linear-gradient(178deg,#04181f_0%,#083a3c_62%,#1b6f73_73%,#c98a5c_84%,#f7c987_94%)] lg:bg-[linear-gradient(178deg,#04181f_0%,#083a3c_42%,#1b6f73_62%,#c98a5c_82%,#f7c987_95%)] text-white max-lg:pb-[4.5rem] max-lg:pt-[env(safe-area-inset-top)] short:pb-11 short:bg-none short:bg-brand-900">
        {/* The low sun. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-40 left-1/4 size-[32rem] rounded-full bg-[radial-gradient(circle,rgb(255_220_150/0.9),transparent_65%)] short:hidden"
        />
        <Skyline className="h-16 lg:h-[34%] short:hidden" />

        <header className="anim-rise relative flex items-center gap-4 px-6 pt-5 max-lg:flex-col max-lg:gap-2 sm:pt-8 max-lg:text-center lg:px-10 xl:px-14 short:flex-row short:justify-center short:pt-3 short:text-left">
          <BrandLogo
            fallback="/icons/icon-192.png"
            alt=""
            width={72}
            height={72}
            className="size-14 shrink-0 rounded-2xl bg-white p-1 shadow-pop short:size-9 short:rounded-lg"
          />
          <h1 className="min-w-0 text-base font-semibold leading-snug tracking-tight">{installation.name}</h1>
        </header>

        <div className="anim-rise relative px-6 pt-3 max-lg:text-center sm:pt-5 lg:px-10 lg:pt-[clamp(1.25rem,4vh,3.5rem)] xl:px-14 short:pt-1" style={delay(100)}>
          <p className="text-balance font-display text-2xl font-bold leading-[1.1] tracking-tight lg:text-5xl xl:text-6xl 2xl:text-7xl squat:text-4xl short:text-lg">
            See the whole business,{" "}
            <span className="bg-[linear-gradient(90deg,#d9e8a8,#fcd34d)] bg-clip-text text-transparent">clearly.</span>
          </p>
          <p className="mt-3 text-sm text-brand-100 max-sm:hidden lg:mt-4 lg:text-lg squat:mt-2 squat:text-base short:hidden">
            {installation.financeOnly ? "From the first receipt to the final accounts." : "From the first sign-in on site to the last dirham in the books."}
          </p>
        </div>

        <section aria-label="What is inside" className="relative hidden min-h-0 flex-1 flex-col px-10 pt-4 lg:flex xl:px-14">
          <Tower />
          {/* The ground the tower stands on. */}
          <div aria-hidden="true" className="-mx-10 h-[clamp(1rem,4vh,2.5rem)] shrink-0 border-t-2 border-amber-100/70 bg-[#04181f]/90 xl:-mx-14" />
        </section>
      </div>

      <div className="relative isolate flex flex-1 flex-col bg-white max-lg:-mt-8 max-lg:rounded-t-3xl max-lg:shadow-[0_-8px_30px_rgba(15,23,42,0.12)]">
        {/* The glazing carries across, fading out behind the form, with the evening light along the seam. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 hidden lg:block">
          <div className="absolute inset-0 [background-image:linear-gradient(to_right,rgb(15_95_99/0.09)_1px,transparent_1px),linear-gradient(to_bottom,rgb(15_95_99/0.09)_1px,transparent_1px)] [background-size:48px_64px] [mask-image:linear-gradient(105deg,black,transparent_55%)]" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_55%_at_0%_100%,rgb(247_201_135/0.35),transparent_70%)]" />
          <div className="absolute inset-y-0 left-0 w-1 bg-[linear-gradient(180deg,transparent_35%,#c98a5c_80%,#f7c987)]" />
        </div>

        <main className="flex flex-1 flex-col px-6 py-6 sm:px-10 sm:py-8 lg:justify-center short:py-4">
          <div className="anim-rise mx-auto w-full max-w-sm [--delay:200ms]">
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-500">{installation.financeOnly ? "Finance & accounts" : "HR, payroll & finance"}</p>
            <h2 className="mt-2 font-display short:mt-1 text-3xl font-semibold tracking-tight">Sign in</h2>
            <p className="mt-2 text-sm text-ink-600">Use the username and password given to you by your administrator.</p>

            <form onSubmit={handleSubmit} className="mt-7 space-y-5">
              <Field label="Username">
                {(p) => (
                  <input
                    {...p}
                    name="username"
                    type="text"
                    ref={usernameRef}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    enterKeyHint="next"
                    spellCheck={false}
                    autoFocus={autoFocus}
                    required
                    className={`${p.className} min-h-12 max-sm:min-h-14`}
                  />
                )}
              </Field>
              <Field label="Password">
                {(p) => (
                  <div className="relative">
                    <input
                      {...p}
                      name="password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      enterKeyHint="go"
                      required
                      className={`${p.className} min-h-12 pr-14 max-sm:min-h-14`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide characters" : "Show characters"}
                      aria-pressed={showPassword}
                      className="absolute inset-y-0 right-0 inline-flex w-14 items-center justify-center rounded-r-lg text-ink-500 hover:text-ink-800 sm:w-11"
                    >
                      {showPassword ? <EyeOff aria-hidden="true" size={18} /> : <Eye aria-hidden="true" size={18} />}
                    </button>
                  </div>
                )}
              </Field>

              {error && (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-danger">
                  {error}
                </p>
              )}

              <Button type="submit" disabled={pending} aria-busy={pending} className="min-h-12 w-full transition duration-150 hover:-translate-y-px active:translate-y-0 active:scale-[0.99] max-sm:min-h-14 max-sm:rounded-xl max-sm:text-base">
                {pending ? (
                  <>
                    <Loader2 aria-hidden="true" size={16} className="animate-spin" />
                    Signing in...
                  </>
                ) : (
                  <>
                    <LogIn aria-hidden="true" size={16} />
                    Sign in
                  </>
                )}
              </Button>
            </form>

            <p className="mt-6 flex items-center gap-2 border-t border-line pt-5 text-xs text-ink-600">
              <ShieldCheck aria-hidden="true" size={16} className="shrink-0 text-brand-500" />
              Forgotten your password? Ask your administrator to reset it.
            </p>
          </div>
        </main>

        <footer className="px-6 pb-[calc(1rem+env(safe-area-inset-bottom))] text-center text-xs text-ink-500">
          &copy; {new Date().getFullYear()} {installation.name}. All rights reserved.
        </footer>
      </div>
    </div>
  );
}
