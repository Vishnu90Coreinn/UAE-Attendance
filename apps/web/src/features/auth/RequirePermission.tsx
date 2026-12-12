import type { ReactNode } from "react";
import { useAuth } from "../../contexts/AuthContext";
import { can, type Permission } from "../../permissions";

interface RequirePermissionProps {
  /** Holding any one of these keys opens the page. The server enforces access independently of this check. */
  anyOf: readonly Permission[];
  children: ReactNode;
}

/** Renders the page for users who may open it; anyone else who types the URL sees a plain access message. */
export function RequirePermission({ anyOf, children }: RequirePermissionProps) {
  const { user } = useAuth();

  if (!can(user, ...anyOf)) {
    return <NoAccess />;
  }
  return <>{children}</>;
}

export function NoAccess() {
  return (
    <section>
      <h2 className="text-2xl font-bold text-ink-800">You do not have access to this page</h2>
      <p className="mt-1 text-sm text-ink-600">Ask a Manager or Administrator if you need to use it.</p>
    </section>
  );
}
