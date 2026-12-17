import { useEffect, useState } from "react";
import { getPendingExpenseCount } from "../../api/finance";

/** Staff expenses waiting for a decision, for the Expenses menu badge and the bell. Reloads as the screen changes, so a decision shows at once. */
export function usePendingExpenses(enabled: boolean, screen: string): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    // A count is a convenience: if it cannot be read there is simply no badge, and the screen itself reports its failures.
    void (async () => {
      let n = 0;
      try {
        n = (await getPendingExpenseCount()).count;
      } catch {
        n = 0;
      }
      if (!cancelled) setCount(n);
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, screen]);
  return enabled ? count : 0;
}
