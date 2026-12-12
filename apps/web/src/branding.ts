/**
 * The names and switches of this installation, as the server gives them (InstallationOptions). They are loaded once before
 * the app is drawn; the values here are the first installation's, used by tests and if the server cannot be asked.
 */
export interface Installation {
  name: string;
  shortName: string;
  appName: string;
  financeOnly: boolean;
  quantityLabel: string;
  jobReferences: boolean;
}

export const installation: Installation = {
  name: "DE AKS BE GLASS & ALUMINIUM CO. L.L.C S.O.C",
  shortName: "DE AKS BE",
  appName: "DXB HR & FINANCE",
  financeOnly: false,
  quantityLabel: "Area",
  jobReferences: true,
};

const SAVED_KEY = "hrpayroll.installation";

export async function loadInstallation(timeoutMs = 3000): Promise<void> {
  try {
    Object.assign(installation, JSON.parse(localStorage.getItem(SAVED_KEY) ?? "{}"));
  } catch {
    // Storage may be unavailable or hold something unreadable; the server is asked either way.
  }
  try {
    const response = await fetch("/api/branding", { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) return;
    const found = (await response.json()) as Installation;
    Object.assign(installation, found);
    localStorage.setItem(SAVED_KEY, JSON.stringify(found));
  } catch {
    // Offline or the server is down: carry on with the last values seen.
  }
}
