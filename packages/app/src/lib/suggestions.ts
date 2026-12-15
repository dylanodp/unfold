import { create } from "zustand";

import { diffLines } from "./diff";
import { assemble, suggestionCount, suggestionParts } from "./suggestionDiff";
import { readStorage, useWorkspace, writeStorage } from "./store";

/**
 * Agent edits waiting for the person to accept or reject them. When the agent first changes a
 * file, the text it started from is kept here; accepting forgets it (the edit stays as an
 * unpublished change), rejecting puts that text back. Saved in this browser per workspace, and
 * dropped once the file has no unpublished change left (published, or put back by hand).
 */
interface SuggestionsState {
  /** path → the text before the agent's first edit (null: the file did not exist). */
  readonly before: Readonly<Record<string, string | null>>;
  /** Call before the agent writes or deletes a file; only the first call per file counts. */
  record(path: string): Promise<void>;
  accept(path: string): void;
  reject(path: string): Promise<void>;
  /** Keeps one suggestion (by its index in suggestionParts) and leaves the others pending. */
  acceptOne(path: string, index: number): void;
  /** Puts one suggestion's original text back and leaves the others pending. */
  rejectOne(path: string, index: number): Promise<void>;
  clear(): void;
}

const storageKey = (workspaceId: string) => `unfold:suggestions:v1:${workspaceId}`;
let loadedFor: string | null = null;

export const useSuggestions = create<SuggestionsState>()((set, get) => ({
  before: {},
  async record(path) {
    if (path in get().before) return;
    const text = await useWorkspace
      .getState()
      .readFile(path)
      .catch(() => null);
    if (path in get().before) return;
    set({ before: { ...get().before, [path]: text } });
  },
  accept(path) {
    const { [path]: _accepted, ...rest } = get().before;
    set({ before: rest });
  },
  async reject(path) {
    const before = get().before[path];
    if (before === undefined) return;
    const workspace = useWorkspace.getState();
    if (before === null) await workspace.deleteFile(path);
    else await workspace.writeFile(path, before);
    get().accept(path);
  },
  acceptOne(path, index) {
    const before = get().before[path];
    const current = currentText(path);
    if (before === undefined || typeof current !== "string") return;
    const kept = assemble(suggestionParts(before ?? "", current), (i) => (i === index ? "after" : "before"));
    if (kept === current) get().accept(path);
    else set({ before: { ...get().before, [path]: kept } });
  },
  async rejectOne(path, index) {
    const before = get().before[path];
    const current = currentText(path);
    if (before === undefined || typeof current !== "string") return;
    const restored = assemble(suggestionParts(before ?? "", current), (i) => (i === index ? "before" : "after"));
    if (restored === (before ?? "")) return get().reject(path);
    await useWorkspace.getState().writeFile(path, restored);
  },
  clear() {
    set({ before: {} });
  },
}));

function currentText(path: string) {
  const { changes, base } = useWorkspace.getState();
  const change = changes[path];
  return change ? (change.encoding === "base64" ? undefined : change.content) : base[path]?.text;
}

// Load the active workspace's suggestions, and drop one when its edit goes away during the
// session (published, or put back by hand). Only a change seen disappearing counts: while a
// workspace loads, its list of edits can be briefly empty.
let previousChanges: Readonly<Record<string, unknown>> = {};
function sync() {
  const { active, changes } = useWorkspace.getState();
  if (active.id !== loadedFor) {
    loadedFor = active.id;
    previousChanges = changes;
    useSuggestions.setState({ before: readStorage<Record<string, string | null>>(storageKey(active.id), {}) });
    return;
  }
  if (changes === previousChanges) return;
  const gone = Object.keys(previousChanges).filter((path) => !(path in changes));
  previousChanges = changes;
  const before = useSuggestions.getState().before;
  const stale = gone.filter((path) => path in before);
  if (stale.length > 0) {
    const kept = { ...before };
    for (const path of stale) delete kept[path];
    useSuggestions.setState({ before: kept });
  }
}
sync();
useWorkspace.subscribe(sync);
useSuggestions.subscribe((state) => {
  if (loadedFor) writeStorage(storageKey(loadedFor), state.before);
});

/** Lines added and removed, and the number of separate changes (runs of edited lines). */
export function changeStats(before: string | null, after: string | null) {
  const lines = diffLines(before ?? "", after ?? "");
  let added = 0;
  let removed = 0;
  let hunks = 0;
  let inHunk = false;
  for (const line of lines) {
    if (line.kind === "same") {
      inHunk = false;
      continue;
    }
    if (line.kind === "added") added++;
    else removed++;
    if (!inHunk) hunks++;
    inHunk = true;
  }
  return { added, removed, hunks };
}

/** The agent's pending suggestion for one file, with its size, or null. */
export function usePendingSuggestion(path: string | null) {
  const before = useSuggestions((state) => (path ? state.before[path] : undefined));
  const current = useWorkspace((state) => {
    if (!path) return undefined;
    const change = state.changes[path];
    return change ? change.content : state.base[path]?.text;
  });
  const unpublished = useWorkspace((state) => (path ? path in state.changes : false));
  if (!path || before === undefined || current === undefined || !unpublished) return null;
  const stats = changeStats(before, current);
  if (stats.hunks === 0) return null;
  // Counted the way the document shows them: one per changed run of paragraphs, lists or headings.
  const hunks = typeof current === "string" ? Math.max(1, suggestionCount(before ?? "", current)) : 1;
  return { path, before, current, ...stats, hunks };
}
