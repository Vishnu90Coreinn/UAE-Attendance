import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

/** The last step of the trail when a screen shows something inside it: a worker, a claim, a letter. */
export type InnerCrumb = { label: string; onBack?: () => void };

const CrumbContext = createContext<{ crumb: InnerCrumb | null; setCrumb: (crumb: InnerCrumb | null) => void }>({
  crumb: null,
  setCrumb: () => undefined,
});

export function InnerCrumbProvider({ children }: { children: ReactNode }) {
  const [crumb, setCrumb] = useState<InnerCrumb | null>(null);
  return <CrumbContext.Provider value={{ crumb, setCrumb }}>{children}</CrumbContext.Provider>;
}

export function useCurrentInnerCrumb(): InnerCrumb | null {
  return useContext(CrumbContext).crumb;
}

/**
 * Adds `label` to the trail while the screen shows it, so the screen's own step becomes a link back to its list. Pass the
 * screen's close action as `onBack` when the inner view lives on the same address; leave it out to link to the screen's path.
 * A null label adds nothing.
 */
export function useInnerCrumb(label: string | null, onBack?: () => void) {
  const { setCrumb } = useContext(CrumbContext);
  useEffect(() => {
    // A screen with nothing open leaves the trail alone, so a panel inside it can still set the step.
    if (!label) return;
    setCrumb({ label, onBack });
    return () => setCrumb(null);
  }, [label, onBack, setCrumb]);
}
