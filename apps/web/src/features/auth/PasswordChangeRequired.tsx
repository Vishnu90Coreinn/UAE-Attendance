import { useEffect, useRef } from "react";
import { useAuth } from "../../contexts/AuthContext";
import { notify } from "../../ui";
import { BrandLogo } from "../../components/BrandLogo";
import { ChangePasswordForm } from "./ChangePasswordDialog";

/** The only screen an account sees while it has been asked for a new password. */
export function PasswordChangeRequired() {
  const { user, logout, passwordChanged } = useAuth();
  const firstFieldRef = useRef<HTMLInputElement>(null);
  useEffect(() => firstFieldRef.current?.focus(), []);

  return (
    <main className="flex min-h-dvh items-start justify-center bg-canvas p-4 sm:items-center">
      <section className="w-full max-w-md rounded-card border border-line bg-white p-5 shadow-card sm:p-8">
        <BrandLogo fallback="/icons/icon-192.png" alt="" className="size-12" />
        <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-ink-900">Set a new password</h1>
        <p className="mt-2 text-sm text-ink-600">
          Your administrator or manager has asked you to change the password for <strong className="text-ink-900">{user?.username}</strong> before you continue.
        </p>
        <ChangePasswordForm
          firstFieldRef={firstFieldRef}
          onClose={logout}
          onRequiredDone={() => {
            passwordChanged?.();
            notify.success("Your password has been changed.");
          }}
        />
      </section>
    </main>
  );
}
