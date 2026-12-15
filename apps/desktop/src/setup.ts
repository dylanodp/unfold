// Imported first by main.tsx: the app's stores read storage as they load, so the platform must be
// in place before any of them is imported. Keep this file free of imports from the app's stores.
import { setPlatform, webPlatform } from "@unfold/app/platform";

import type { DesktopApi } from "../shared/api";
import { createLocalSource } from "./localSource";

declare global {
  interface Window {
    readonly unfoldDesktop: DesktopApi;
  }
}

const api = window.unfoldDesktop;

setPlatform({
  kind: "desktop",
  // The window's own storage for now; keys and tokens should move to the system keychain.
  storage: webPlatform.storage,
  capabilities: { githubSignIn: false, localFolders: true, revealInFileManager: true, serviceWorker: false },
  createLocalSource: (local) => createLocalSource(api, local.path),
  pickFolder: () => api.pickFolder(),
  revealInFileManager: (root, filePath) => void api.reveal(root, filePath),
});
