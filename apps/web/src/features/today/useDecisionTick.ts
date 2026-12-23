import { useEffect, useState } from "react";

const EVENT = "decision-made";

/** Tell the menu and the bell that something was decided without leaving the screen. */
export function announceDecision(): void {
  window.dispatchEvent(new Event(EVENT));
}

/** Goes up by one each time a decision is announced, so the counts know to reload. */
export function useDecisionTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    window.addEventListener(EVENT, bump);
    return () => window.removeEventListener(EVENT, bump);
  }, []);
  return tick;
}
