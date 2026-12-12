export const UPLOADED_LOGO_URL = "/api/branding/logo";

/** Points the browser tab icon at the uploaded logo, once it is known to exist. */
export function showUploadedLogoAsTabIcon(): void {
  const probe = new Image();
  probe.onload = () => {
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!icon) return;
    icon.removeAttribute("type");
    icon.removeAttribute("sizes");
    icon.href = UPLOADED_LOGO_URL;
  };
  probe.src = UPLOADED_LOGO_URL;
}
