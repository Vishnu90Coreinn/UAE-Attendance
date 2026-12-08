import { useCallback } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

/**
 * A view opened inside a screen (a claim, an invoice being edited, a letter) kept in the address as `?key=value`.
 * Opening adds a history entry, so the browser's Back button closes the view and returns to the list rather than leaving
 * the screen; closing goes back over that entry, so Back afterwards does not open the view again. A view reached by a
 * link or a refresh has no entry of its own to go back over, and closing it just drops the key.
 */
export function useInnerView(key: string): [value: string | null, open: (value: string) => void, close: () => void] {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const value = params.get(key);
  const pushedHere = (location.state as { inner?: string } | null)?.inner === key;

  const open = useCallback((next: string) => {
    setParams((current) => {
      const updated = new URLSearchParams(current);
      updated.set(key, next);
      return updated;
    }, { state: { inner: key }, replace: pushedHere });
  }, [key, pushedHere, setParams]);

  const close = useCallback(() => {
    if (pushedHere) {
      navigate(-1);
      return;
    }
    setParams((current) => {
      const updated = new URLSearchParams(current);
      updated.delete(key);
      return updated;
    }, { replace: true });
  }, [key, navigate, pushedHere, setParams]);

  return [value, open, close];
}
