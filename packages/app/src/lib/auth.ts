import { create } from "zustand";

import { GITHUB_TOKEN_KEY, readStorage, writeStorage } from "./store";

const STATE_KEY = "unfold:oauth-state";
const RETURN_KEY = "unfold:oauth-return";
const USER_KEY = "unfold:github-user:v1";

export interface GitHubUser {
  readonly login: string;
  readonly name: string | null;
  readonly avatarUrl: string;
}

interface AuthState {
  /** Whether this deployment has "Sign in with GitHub" configured; null until checked. */
  signInAvailable: boolean | null;
  user: GitHubUser | null;
  error: string | null;
  check(): Promise<void>;
  loadUser(): Promise<void>;
  signOut(): void;
}

export const useAuth = create<AuthState>()((set) => ({
  signInAvailable: null,
  user: readStorage<GitHubUser | null>(USER_KEY, null),
  error: null,
  async check() {
    try {
      const response = await fetch("/api/auth/config");
      const body = (await response.json()) as { enabled?: boolean };
      set({ signInAvailable: response.ok && body.enabled === true });
    } catch {
      // Static hosting without functions (local preview): tokens can still be pasted in Settings.
      set({ signInAvailable: false });
    }
  },
  async loadUser() {
    const token = readStorage<string>(GITHUB_TOKEN_KEY, "");
    if (!token) {
      writeStorage(USER_KEY, undefined);
      set({ user: null });
      return;
    }
    const response = await fetch("https://api.github.com/user", {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    }).catch(() => null);
    if (!response?.ok) {
      if (response?.status === 401) set({ error: "Your GitHub sign-in expired. Sign in again." });
      return;
    }
    const body = (await response.json()) as { login: string; name: string | null; avatar_url: string };
    const user = { login: body.login, name: body.name, avatarUrl: body.avatar_url };
    writeStorage(USER_KEY, user);
    set({ user, error: null });
  },
  signOut() {
    writeStorage(GITHUB_TOKEN_KEY, undefined);
    writeStorage(USER_KEY, undefined);
    set({ user: null });
    window.location.reload();
  },
}));

/** Sends the browser to GitHub; it comes back to /auth/callback and then to where it was. */
export function signInWithGitHub() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const state = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  try {
    sessionStorage.setItem(STATE_KEY, state);
    sessionStorage.setItem(RETURN_KEY, window.location.pathname + window.location.search);
  } catch {
    // Without session storage the returned state cannot be checked, so sign-in will be refused.
  }
  window.location.assign(`/api/auth/login?state=${state}`);
}

/**
 * Finishes sign-in on /auth/callback: checks the state matches the one this tab sent, keeps the
 * token, and returns the URL to go back to. Null when this is not a callback.
 */
export function completeSignIn(): { readonly returnTo: string; readonly error?: string } | null {
  if (window.location.pathname !== "/auth/callback") return null;
  const params = new URLSearchParams(window.location.hash.slice(1));
  let expected: string | null = null;
  let returnTo = "/";
  try {
    expected = sessionStorage.getItem(STATE_KEY);
    returnTo = sessionStorage.getItem(RETURN_KEY) || "/";
    sessionStorage.removeItem(STATE_KEY);
    sessionStorage.removeItem(RETURN_KEY);
  } catch {
    // Handled by the state check below.
  }
  // Drop the token from the address bar and history straight away.
  window.history.replaceState(null, "", returnTo);
  const token = params.get("token");
  if (!expected || params.get("state") !== expected) {
    return { returnTo, error: "Sign-in could not be verified. Try again." };
  }
  if (!token) return { returnTo, error: `GitHub sign-in failed (${params.get("error") ?? "unknown"}).` };
  writeStorage(GITHUB_TOKEN_KEY, token);
  return { returnTo };
}
