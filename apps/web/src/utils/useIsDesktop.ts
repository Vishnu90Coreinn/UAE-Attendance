import { useCallback, useSyncExternalStore } from "react";

/** Tailwind's `md` breakpoint: from here up the app keeps its desktop layout. */
const DESKTOP_QUERY = "(min-width: 768px)";

function subscribe(onChange: () => void, media = DESKTOP_QUERY) {
  const query = typeof window.matchMedia === "function" ? window.matchMedia(media) : null;
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}

function currentlyDesktop(media = DESKTOP_QUERY) {
  return typeof window.matchMedia === "function" ? window.matchMedia(media).matches : true;
}

/**
 * True on screens at or above the desktop breakpoint. Used where the phone layout is a different arrangement of the
 * page, not just a restyle, so only one of the two is ever in the DOM. Assumes desktop when the width is unknown.
 */
export function useIsDesktop(minWidth = 768): boolean {
  const media = `(min-width: ${minWidth}px)`;
  const listen = useCallback((onChange: () => void) => subscribe(onChange, media), [media]);
  const snapshot = useCallback(() => currentlyDesktop(media), [media]);
  return useSyncExternalStore(listen, snapshot, () => true);
}
