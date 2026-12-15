import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "@unfold/app";
import "@unfold/app/index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Offline reading and installing as an app. Development builds skip it so edits show at once.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => void navigator.serviceWorker.register("/sw.js").catch(() => undefined));
}
