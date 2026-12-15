import { create } from "zustand";

import { readStorage, useWorkspace, writeStorage } from "./store";
import { isSpecialTab } from "./specialTabs";

/**
 * The files you opened most recently in a workspace, newest first, for Home's "Pick up where you
 * left off". Kept in this browser only (`unfold:recent:v1:<workspaceId>`), never in the repo.
 */
export interface RecentFile {
  readonly path: string;
  /** When the file was last opened, in ms since the epoch. */
  readonly openedAt: number;
}

export const RECENT_LIMIT = 12;

/** The list with `path` moved (or added) to the front, at most RECENT_LIMIT long. */
export function addRecent(list: ReadonlyArray<RecentFile>, path: string, openedAt: number): RecentFile[] {
  return [{ path, openedAt }, ...list.filter((entry) => entry.path !== path)].slice(0, RECENT_LIMIT);
}

/** The list without files that are no longer in the workspace. */
export function pruneRecent(list: ReadonlyArray<RecentFile>, exists: (path: string) => boolean): RecentFile[] {
  return list.filter((entry) => exists(entry.path));
}

const storageKey = (workspaceId: string) => `unfold:recent:v1:${workspaceId}`;

export const useRecent = create<{ readonly workspaceId: string | null; readonly files: ReadonlyArray<RecentFile> }>()(() => ({
  workspaceId: null,
  files: [],
}));

// Follow the workspace: load its list, add each file tab as it opens, and drop files that went away.
let lastPath: string | null = null;
let lastTree: unknown = null;
function sync() {
  const { active, activePath, tree, changes, treeStatus } = useWorkspace.getState();
  let { workspaceId, files } = useRecent.getState();
  let changed = false;
  if (workspaceId !== active.id) {
    workspaceId = active.id;
    files = readStorage<RecentFile[]>(storageKey(active.id), []);
    lastPath = null;
    lastTree = null;
    changed = true;
  }
  const isFile = (path: string) => tree.some((entry) => entry.path === path && entry.kind === "file") || typeof changes[path]?.content === "string";
  // Wait for the file list before deciding whether the open tab is a file.
  if (activePath !== lastPath && (treeStatus === "ready" || !activePath)) {
    lastPath = activePath;
    if (activePath && !isSpecialTab(activePath) && isFile(activePath)) {
      files = addRecent(files, activePath, Date.now());
      changed = true;
    }
  }
  // Only prune against a loaded file list: while loading, the tree is empty.
  if (treeStatus === "ready" && tree !== lastTree) {
    lastTree = tree;
    const pruned = pruneRecent(files, isFile);
    if (pruned.length !== files.length) {
      files = pruned;
      changed = true;
    }
  }
  if (!changed) return;
  useRecent.setState({ workspaceId, files });
  writeStorage(storageKey(workspaceId), files);
}
sync();
useWorkspace.subscribe(sync);
