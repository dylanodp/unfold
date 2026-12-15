import type { WorkspaceSource } from "./types";

/**
 * What differs between the places Unfold runs. The app asks the platform what it can do; it never
 * checks whether it is "on desktop". The web app uses the default below. The desktop app calls
 * setPlatform() before anything else is imported, because the stores read storage as they load.
 */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PlatformCapabilities {
  /** Sign in with GitHub through the hosted OAuth functions. */
  readonly githubSignIn: boolean;
  /** Open a folder on this computer as a workspace. */
  readonly localFolders: boolean;
  /** Show a file in Finder or Explorer. */
  readonly revealInFileManager: boolean;
  /** Register the offline service worker. */
  readonly serviceWorker: boolean;
}

export interface Platform {
  readonly kind: "web" | "desktop";
  readonly storage: KeyValueStore;
  readonly capabilities: PlatformCapabilities;
  /** A source for a folder on this computer. Present when capabilities.localFolders is true. */
  createLocalSource?(local: { readonly path: string }): WorkspaceSource;
  /** Asks the person for a folder; resolves with its absolute path, or null if they cancel. */
  pickFolder?(): Promise<string | null>;
  /** Shows `filePath` (or the folder itself, for null) of the workspace at `root` in the file manager. */
  revealInFileManager?(root: string, filePath: string | null): void;
}

// Storage can be unavailable (private windows, blocked site data); the app still runs without it.
const browserStorage: KeyValueStore = {
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: (key) => localStorage.removeItem(key),
};

export const webPlatform: Platform = {
  kind: "web",
  storage: browserStorage,
  capabilities: { githubSignIn: true, localFolders: false, revealInFileManager: false, serviceWorker: true },
};

let current: Platform = webPlatform;

export const platform = (): Platform => current;

/** Call once, before importing the app, from an entry point that is not the web app. */
export function setPlatform(next: Platform) {
  current = next;
}
