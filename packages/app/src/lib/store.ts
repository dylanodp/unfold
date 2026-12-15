import { HOME_TAB, noteProposalsChanged } from "./specialTabs";
import { create } from "zustand";

import { createDemoSource } from "./demoSource";
import { createGitHubSource } from "./githubSource";
import { parentOf } from "./paths";
import { platform } from "./platform";
import type {
  FileChange,
  ProposeResult,
  TreeEntry,
  WorkspaceAccess,
  WorkspaceConfig,
  WorkspaceSource,
} from "./types";

const DEMO: WorkspaceConfig = { id: "demo", label: "Demo workspace", kind: "demo" };
const WORKSPACES_KEY = "unfold:workspaces:v1";
const ACTIVE_KEY = "unfold:active-workspace:v1";
export const GITHUB_TOKEN_KEY = "unfold:github-token:v1";
const changesKey = (id: string) => `unfold:changes:v1:${id}`;
const tabsKey = (id: string) => `unfold:tabs:v1:${id}`;

// Storage can be unavailable (private windows, blocked site data); the app still runs without it.
export function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = platform().storage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}
export function writeStorage(key: string, value: unknown) {
  try {
    if (value === undefined) platform().storage.removeItem(key);
    else platform().storage.setItem(key, JSON.stringify(value));
  } catch {
    // Best effort; very large uncommitted uploads can exceed the browser's storage quota.
  }
}

export const githubToken = () => readStorage<string>(GITHUB_TOKEN_KEY, "") || null;

export const githubWorkspaceId = (github: NonNullable<WorkspaceConfig["github"]>) =>
  `gh:${github.owner}/${github.repo}@${github.branch || "default"}`.toLowerCase();

export const localWorkspaceId = (path: string) => `local:${path}`;

function sourceFor(config: WorkspaceConfig): WorkspaceSource {
  if (config.kind === "github" && config.github) {
    return createGitHubSource({ token: githubToken(), ...config.github });
  }
  if (config.kind === "local" && config.local) {
    const create = platform().createLocalSource;
    if (!create) throw new Error("Folders on this computer open in the Unfold desktop app.");
    return create(config.local);
  }
  return createDemoSource();
}

interface BaseFile {
  readonly text: string;
  readonly sha?: string;
}

interface WorkspaceState {
  workspaces: WorkspaceConfig[];
  activeId: string;
  /** The open workspace's config; may be a repository opened from a link and not saved. */
  active: WorkspaceConfig;
  source: WorkspaceSource | null;
  access: WorkspaceAccess;
  /** Reader view or editor view; public links open in the reader. */
  view: "read" | "edit";
  tree: TreeEntry[];
  treeStatus: "idle" | "loading" | "ready" | "error";
  treeError: string | null;
  base: Record<string, BaseFile>;
  changes: Record<string, FileChange>;
  tabs: string[];
  activePath: string | null;
  /** A document just created here, whose editor should take focus when it opens. */
  focusPath: string | null;

  activate(id: string): Promise<void>;
  openConfig(config: WorkspaceConfig, options?: { view?: "read" | "edit" }): Promise<void>;
  setView(view: "read" | "edit"): void;
  refreshTree(): Promise<void>;
  addGitHubWorkspace(github: NonNullable<WorkspaceConfig["github"]>): Promise<void>;
  /** Saves a folder on this computer as a workspace and returns its id (desktop only). */
  addLocalWorkspace(path: string): string;
  saveActiveWorkspace(): void;
  removeWorkspace(id: string): void;
  openTab(path: string): void;
  /** Shows `path` in the active tab instead of a new one (following a link). */
  replaceTab(path: string): void;
  closeTab(path: string): void;
  closeOtherTabs(path: string): void;
  closeTabsToRight(path: string): void;
  moveTab(path: string, toIndex: number): void;
  readFile(path: string): Promise<string>;
  writeFile(path: string, text: string): Promise<void>;
  writeBinary(path: string, base64: string): void;
  deleteFile(path: string): Promise<void>;
  moveFile(from: string, to: string): Promise<void>;
  discard(path: string): void;
  /** Treat files changed remotely as the new base: keep my edits on top of their version. */
  rebase(paths: ReadonlyArray<string>): Promise<void>;
  commit(message: string): Promise<void>;
  propose(title: string, body: string): Promise<ProposeResult>;
}

const shaOf = (tree: ReadonlyArray<TreeEntry>, path: string) =>
  tree.find((entry) => entry.path === path && entry.kind === "file")?.sha;

export const useWorkspace = create<WorkspaceState>()((set, get) => {
  const saveChanges = (changes: Record<string, FileChange>) => {
    writeStorage(changesKey(get().activeId), changes);
    set({ changes });
  };
  const ensureBase = async (path: string): Promise<BaseFile | null> => {
    const { base, source, tree } = get();
    if (base[path]) return base[path];
    if (!source || !tree.some((entry) => entry.path === path && entry.kind === "file")) return null;
    const file: BaseFile = { text: await source.readText(path), sha: shaOf(tree, path) };
    set({ base: { ...get().base, [path]: file } });
    return file;
  };
  const setTabs = (tabs: string[], activePath: string | null) => {
    writeStorage(tabsKey(get().activeId), { tabs, activePath });
    set({ tabs, activePath });
  };
  const persistWorkspaces = (workspaces: WorkspaceConfig[]) => {
    writeStorage(
      WORKSPACES_KEY,
      workspaces.filter((workspace) => workspace.id !== DEMO.id),
    );
    set({ workspaces });
  };

  return {
    workspaces: [DEMO, ...readStorage<WorkspaceConfig[]>(WORKSPACES_KEY, [])],
    activeId: readStorage<string>(ACTIVE_KEY, "demo"),
    active: DEMO,
    source: null,
    access: "read",
    view: "edit",
    tree: [],
    treeStatus: "idle",
    treeError: null,
    base: {},
    changes: {},
    tabs: [],
    activePath: null,
    focusPath: null,

    async activate(id) {
      const config = get().workspaces.find((workspace) => workspace.id === id) ?? DEMO;
      writeStorage(ACTIVE_KEY, config.id);
      await get().openConfig(config, { view: "edit" });
    },

    async openConfig(config, options = {}) {
      set({
        active: config,
        activeId: config.id,
        source: null,
        access: "read",
        view: options.view ?? "edit",
        tree: [],
        base: {},
        // Each workspace reopens with the tabs it had.
        ...readStorage<{ tabs: string[]; activePath: string | null }>(tabsKey(config.id), { tabs: [], activePath: null }),
        changes: readStorage<Record<string, FileChange>>(changesKey(config.id), {}),
        treeStatus: "loading",
        treeError: null,
      });
      try {
        const source = sourceFor(config);
        set({ source });
        const [access] = await Promise.all([source.access(), get().refreshTree()]);
        if (get().source !== source) return;
        set({ access, view: access === "read" ? "read" : get().view });
      } catch (error) {
        set({ treeStatus: "error", treeError: (error as Error).message });
      }
    },

    setView(view) {
      set({ view: get().access === "read" ? "read" : view });
    },

    async refreshTree() {
      const source = get().source;
      if (!source) return;
      set({ treeStatus: "loading", treeError: null });
      try {
        const tree = await source.listTree();
        if (get().source !== source) return;
        set({ tree, treeStatus: "ready", base: {} });
      } catch (error) {
        set({ treeStatus: "error", treeError: (error as Error).message });
      }
    },

    async addGitHubWorkspace(github) {
      const config: WorkspaceConfig = {
        id: githubWorkspaceId(github),
        kind: "github",
        label: `${github.repo}${!github.branch || github.branch === "main" ? "" : ` (${github.branch})`}`,
        github,
      };
      persistWorkspaces([...get().workspaces.filter((workspace) => workspace.id !== config.id), config]);
    },

    addLocalWorkspace(path) {
      const config: WorkspaceConfig = {
        id: localWorkspaceId(path),
        kind: "local",
        label: path.split(/[\\/]/).filter(Boolean).pop() ?? path,
        local: { path },
      };
      persistWorkspaces([...get().workspaces.filter((workspace) => workspace.id !== config.id), config]);
      return config.id;
    },

    saveActiveWorkspace() {
      const { active, workspaces } = get();
      if (workspaces.some((workspace) => workspace.id === active.id)) return;
      persistWorkspaces([...workspaces, active]);
    },

    removeWorkspace(id) {
      if (id === DEMO.id) return;
      persistWorkspaces(get().workspaces.filter((workspace) => workspace.id !== id));
      writeStorage(changesKey(id), undefined);
      if (get().activeId === id) void get().activate(DEMO.id);
    },

    openTab(path) {
      if (path === HOME_TAB) return setTabs(get().tabs, null);
      const tabs = get().tabs.includes(path) ? get().tabs : [...get().tabs, path];
      setTabs(tabs, path);
    },

    replaceTab(path) {
      if (path === HOME_TAB) return setTabs(get().tabs, null);
      const { tabs, activePath } = get();
      if (tabs.includes(path)) return setTabs(tabs, path);
      const index = activePath ? tabs.indexOf(activePath) : -1;
      setTabs(index < 0 ? [...tabs, path] : tabs.map((tab, i) => (i === index ? path : tab)), path);
    },

    closeTab(path) {
      const { tabs: before, activePath } = get();
      const index = before.indexOf(path);
      const tabs = before.filter((tab) => tab !== path);
      // Closing the active tab shows its neighbour, like a browser.
      setTabs(tabs, activePath === path ? (tabs[Math.min(index, tabs.length - 1)] ?? null) : activePath);
    },

    closeOtherTabs(path) {
      setTabs([path], path);
    },

    closeTabsToRight(path) {
      const { tabs, activePath } = get();
      const kept = tabs.slice(0, tabs.indexOf(path) + 1);
      setTabs(kept, activePath && kept.includes(activePath) ? activePath : path);
    },

    moveTab(path, toIndex) {
      const tabs = get().tabs.filter((tab) => tab !== path);
      tabs.splice(Math.max(0, Math.min(toIndex, tabs.length)), 0, path);
      setTabs(tabs, get().activePath);
    },

    async readFile(path) {
      const change = get().changes[path];
      if (change) {
        if (change.content === null) throw new Error(`${path} was deleted.`);
        if (change.encoding === "base64") throw new Error(`${path} is a binary file.`);
        return change.content;
      }
      const file = await ensureBase(path);
      if (!file) throw new Error(`${path} does not exist.`);
      return file.text;
    },

    async writeFile(path, text) {
      const existing = get().changes[path];
      const file = existing ? null : await ensureBase(path);
      const baseSha = existing ? existing.baseSha : file?.sha;
      // Writing back the original text means there is nothing left to commit.
      if (file && file.text === text && !existing) return;
      if (existing && get().base[path]?.text === text) {
        const { [path]: _removed, ...rest } = get().changes;
        saveChanges(rest);
        return;
      }
      saveChanges({
        ...get().changes,
        [path]: { path, content: text, editedAt: Date.now(), ...(baseSha === undefined ? {} : { baseSha }) },
      });
    },

    writeBinary(path, base64) {
      const baseSha = get().changes[path]?.baseSha ?? shaOf(get().tree, path);
      saveChanges({
        ...get().changes,
        [path]: { path, content: base64, encoding: "base64", editedAt: Date.now(), ...(baseSha === undefined ? {} : { baseSha }) },
      });
    },

    async deleteFile(path) {
      const existing = get().changes[path];
      const baseSha = existing ? existing.baseSha : shaOf(get().tree, path);
      const { [path]: _removed, ...rest } = get().changes;
      // A file that only ever existed as an uncommitted edit just disappears.
      saveChanges(baseSha === undefined ? rest : { ...rest, [path]: { path, content: null, baseSha, editedAt: Date.now() } });
      get().closeTab(path);
    },

    async moveFile(from, to) {
      const change = get().changes[from];
      if (change?.encoding === "base64" && change.content !== null) {
        get().writeBinary(to, change.content);
      } else {
        await get().writeFile(to, await get().readFile(from));
      }
      await get().deleteFile(from);
      get().openTab(to);
    },

    discard(path) {
      const { [path]: _removed, ...rest } = get().changes;
      saveChanges(rest);
    },

    async rebase(paths) {
      await get().refreshTree();
      const changes = { ...get().changes };
      for (const path of paths) {
        const change = changes[path];
        if (!change) continue;
        const sha = shaOf(get().tree, path);
        const { baseSha: _old, ...rest } = change;
        changes[path] = sha === undefined ? rest : { ...rest, baseSha: sha };
      }
      saveChanges(changes);
    },

    async commit(message) {
      const { source } = get();
      const changes = Object.values(get().changes);
      if (!source || changes.length === 0) return;
      await source.commit(changes, message);
      saveChanges({});
      await get().refreshTree();
    },

    async propose(title, body) {
      const { source } = get();
      const changes = Object.values(get().changes);
      if (!source?.propose || changes.length === 0) throw new Error("Nothing to propose.");
      const result = await source.propose(changes, title, body);
      saveChanges({});
      noteProposalsChanged();
      return result;
    },
  };
});

/** The tree as the user sees it: the source's files plus uncommitted additions and deletions. */
export function effectiveTree(
  tree: ReadonlyArray<TreeEntry>,
  changes: Readonly<Record<string, FileChange>>,
): TreeEntry[] {
  const entries = new Map(tree.map((entry) => [entry.path, entry] as const));
  for (const change of Object.values(changes)) {
    if (change.content === null) {
      entries.delete(change.path);
      continue;
    }
    if (!entries.has(change.path)) entries.set(change.path, { path: change.path, kind: "file" });
    for (let dir = parentOf(change.path); dir; dir = parentOf(dir)) {
      if (!entries.has(dir)) entries.set(dir, { path: dir, kind: "dir" });
    }
  }
  return [...entries.values()];
}
