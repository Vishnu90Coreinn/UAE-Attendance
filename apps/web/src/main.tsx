import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import App from "./App";
import { AuthProvider } from "./contexts/AuthContext";
import { registerServiceWorker } from "./registerServiceWorker";
import { showUploadedLogoAsTabIcon } from "./brandLogo";
import { installation, loadInstallation } from "./branding";
import "./styles.css";

const router = createBrowserRouter([
  {
    path: "*",
    element: (
      <AuthProvider>
        <App />
      </AuthProvider>
    ),
  },
]);

void loadInstallation().then(() => {
  document.title = installation.appName;
  document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute("content", installation.appName);
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
});

registerServiceWorker();
showUploadedLogoAsTabIcon();
