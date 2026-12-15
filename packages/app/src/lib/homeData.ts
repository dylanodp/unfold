import { useEffect, useState } from "react";
import { create } from "zustand";

import { PROPOSALS_CHANGED } from "./specialTabs";
import { useWorkspace } from "./store";
import type { CommitSummary, Proposal } from "./types";

/**
 * What Home shows from the workspace's history: open proposals and recent commits. Each is
 * fetched once per workspace and kept for the session; proposals reload when one changes here,
 * commits after something is published. A failed request just means the section stays hidden.
 */
export type Loaded<T> = { readonly status: "loading" } | { readonly status: "ready"; readonly value: T } | { readonly status: "failed" };

/** Bumped to make Home fetch again: per kind, per workspace. */
const useVersions = create<{ readonly proposals: number; readonly commits: number }>()(() => ({ proposals: 0, commits: 0 }));

const proposalCache = new Map<string, Promise<Proposal[]>>();
const commitCache = new Map<string, Promise<{ recent: CommitSummary[]; last: CommitSummary | null }>>();

if (typeof window !== "undefined") {
  window.addEventListener(PROPOSALS_CHANGED, () => {
    proposalCache.clear();
    useVersions.setState((state) => ({ proposals: state.proposals + 1 }));
  });
}

// Publishing empties the list of unpublished changes; that is when new commits exist.
let lastChangeCount = Object.keys(useWorkspace.getState().changes).length;
let lastWorkspace = useWorkspace.getState().active.id;
useWorkspace.subscribe((state) => {
  const count = Object.keys(state.changes).length;
  if (state.active.id === lastWorkspace && count < lastChangeCount) {
    commitCache.delete(state.active.id);
    useVersions.setState((versions) => ({ commits: versions.commits + 1 }));
  }
  lastChangeCount = count;
  lastWorkspace = state.active.id;
});

function useLoaded<T>(key: string | null, version: number, load: (() => Promise<T>) | null): Loaded<T> | null {
  const [state, setState] = useState<{ key: string; loaded: Loaded<T> } | null>(null);
  useEffect(() => {
    if (!key || !load) return;
    let cancelled = false;
    setState((current) => (current?.key === key && current.loaded.status === "ready" ? current : { key, loaded: { status: "loading" } }));
    load()
      .then((value) => !cancelled && setState({ key, loaded: { status: "ready", value } }))
      .catch(() => !cancelled && setState({ key, loaded: { status: "failed" } }));
    return () => {
      cancelled = true;
    };
  }, [key, version]);
  if (!key || !load) return null;
  return state?.key === key ? state.loaded : { status: "loading" };
}

/** Open proposals, newest activity first; null where the workspace has none (or `enabled` is false). */
export function useOpenProposals(enabled: boolean): Loaded<Proposal[]> | null {
  const id = useWorkspace((state) => state.active.id);
  const source = useWorkspace((state) => state.source);
  const version = useVersions((state) => state.proposals);
  const api = enabled ? source?.proposals : undefined;
  return useLoaded(api ? `${id}` : null, version, api
    ? () => {
        let pending = proposalCache.get(id);
        if (!pending) {
          pending = api.list("open").then((list) => [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
          proposalCache.set(id, pending);
          pending.catch(() => proposalCache.delete(id));
        }
        return pending;
      }
    : null);
}

/**
 * Commits from the last 14 days (at most 8), plus the latest commit even if it is older, for
 * "last published … by …". Null where the source cannot list commits or `enabled` is false.
 */
export function useRecentCommits(enabled: boolean): Loaded<{ recent: CommitSummary[]; last: CommitSummary | null }> | null {
  const id = useWorkspace((state) => state.active.id);
  const source = useWorkspace((state) => state.source);
  const version = useVersions((state) => state.commits);
  const list = enabled && source?.recentCommits ? source.recentCommits.bind(source) : null;
  return useLoaded(list ? `${id}` : null, version, list
    ? () => {
        let pending = commitCache.get(id);
        if (!pending) {
          pending = (async () => {
            const recent = await list(new Date(Date.now() - 14 * 86_400_000).toISOString(), 8);
            const last = recent[0] ?? (await list(new Date(0).toISOString(), 1).catch(() => []))[0] ?? null;
            return { recent, last };
          })();
          commitCache.set(id, pending);
          pending.catch(() => commitCache.delete(id));
        }
        return pending;
      }
    : null);
}
