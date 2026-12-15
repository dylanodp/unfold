import { useSyncExternalStore } from "react";

import { HOME_TAB } from "./specialTabs";

/**
 * Unfold mirrors GitHub's URL shape, so a github.com link becomes an Unfold link by swapping the
 * domain:
 *   /gh/owner/repo                       the repository home (its README)
 *   /gh/owner/repo/tree/ref/folder       a folder
 *   /gh/owner/repo/blob/ref/path/file.md a file
 * Refs containing "/" are not supported in links; open those branches from the workspace menu.
 */
export type Route =
  | { readonly kind: "home" }
  | {
      readonly kind: "repo";
      readonly owner: string;
      readonly repo: string;
      readonly ref: string | null;
      readonly path: string | null;
      readonly view: "blob" | "tree" | null;
    };

export function parseRoute(pathname: string): Route {
  const segments = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (segments[0] !== "gh" || !segments[1] || !segments[2]) return { kind: "home" };
  const [, owner, repo, view, ref, ...rest] = segments;
  const isView = view === "blob" || view === "tree";
  return {
    kind: "repo",
    owner,
    repo: repo.replace(/\.git$/, ""),
    view: isView ? view : null,
    ref: isView && ref ? ref : null,
    path: isView && rest.length > 0 ? rest.join("/") : null,
  };
}

/** The tab a route shows: its file or folder, or Home for a workspace's root URL. */
export const routeTab = (route: Route) => (route.kind === "repo" && route.path ? route.path : HOME_TAB);

const encode = (path: string) => path.split("/").map(encodeURIComponent).join("/");

export function repoUrl(input: {
  readonly owner: string;
  readonly repo: string;
  readonly ref?: string | null;
  readonly path?: string | null;
  readonly view?: "blob" | "tree";
}): string {
  const base = `/gh/${encodeURIComponent(input.owner)}/${encodeURIComponent(input.repo)}`;
  if (!input.ref) return base;
  if (!input.path) return `${base}/tree/${encodeURIComponent(input.ref)}`;
  return `${base}/${input.view ?? "blob"}/${encodeURIComponent(input.ref)}/${encode(input.path)}`;
}

const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};
if (typeof window !== "undefined") window.addEventListener("popstate", notify);

export function navigate(url: string, options: { readonly replace?: boolean } = {}) {
  if (url === window.location.pathname + window.location.hash) return;
  if (options.replace) window.history.replaceState(null, "", url);
  else window.history.pushState(null, "", url);
  notify();
}

let cachedPath = "";
let cachedRoute: Route = { kind: "home" };
function snapshot(): Route {
  if (window.location.pathname !== cachedPath) {
    cachedPath = window.location.pathname;
    cachedRoute = parseRoute(cachedPath);
  }
  return cachedRoute;
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot,
  );
}
