import { useEffect, useState } from "react";
import { listLeave } from "../../api/leave";
import { listStaffLeave } from "../../api/staff";

/** Leave requests waiting for a decision, site and office apart, for the navigation badges. Reloads as the screen changes, so a decision shows at once. */
export function useLeaveWaiting(enabled: boolean, screen: string, sources = { leave: true, staffLeave: true }): { leave: number; staffLeave: number } {
  const [counts, setCounts] = useState({ leave: 0, staffLeave: 0 });
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    // A count is a convenience: if it cannot be read there is simply no badge, and the screen itself reports its failures.
    const size = (load: () => Promise<unknown[]>) =>
      Promise.resolve()
        .then(load)
        .then((list) => list?.length ?? 0)
        .catch(() => 0);
    void Promise.all([sources.leave ? size(() => listLeave({ status: "Pending" })) : 0, sources.staffLeave ? size(() => listStaffLeave({ status: "Pending" })) : 0]).then(([leave, staffLeave]) => {
      if (!cancelled) setCounts({ leave, staffLeave });
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, screen, sources.leave, sources.staffLeave]);
  return counts;
}
