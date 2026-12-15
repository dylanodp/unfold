/**
 * What the window may ask the main process to do. The preload script exposes this as
 * `window.unfoldDesktop`; nothing else crosses from the page to the computer.
 * Every `root` is a folder the person chose in the folder picker; paths are relative to it.
 */
export interface DesktopTreeEntry {
  readonly path: string;
  readonly kind: "file" | "dir";
  /** Changes whenever the file does (modified time and size); used to detect outside edits. */
  readonly sha?: string;
  readonly size?: number;
}

export interface DesktopFileChange {
  readonly path: string;
  readonly content: string | null;
  readonly encoding?: "utf-8" | "base64";
  readonly baseSha?: string;
}

export interface DesktopFileVersion {
  readonly ref: string;
  readonly message: string;
  readonly author: string;
  readonly date: string;
}

export interface DesktopApi {
  pickFolder(): Promise<string | null>;
  listTree(root: string): Promise<DesktopTreeEntry[]>;
  readText(root: string, path: string): Promise<string>;
  readBytes(root: string, path: string): Promise<Uint8Array>;
  /**
   * Writes the changes to disk and, in a git repository, commits them. Nothing is written when
   * any file changed on disk since its edit began; those paths come back as `conflicts`.
   */
  commit(root: string, changes: ReadonlyArray<DesktopFileChange>, message: string): Promise<{ conflicts: string[] }>;
  history(root: string, path: string): Promise<DesktopFileVersion[]>;
  readTextAt(root: string, path: string, ref: string): Promise<string>;
  /** The current branch, or "" outside a git repository. */
  branch(root: string): Promise<string>;
  reveal(root: string, path: string | null): Promise<void>;
  watch(root: string): Promise<void>;
  unwatch(root: string): Promise<void>;
  /** Files under a watched folder changed. Returns a function that stops listening. */
  onChanged(listener: (root: string) => void): () => void;
  /** The person chose File > Open Folder. Returns a function that stops listening. */
  onOpenFolder(listener: (path: string) => void): () => void;
}

export const CHANNEL = {
  pickFolder: "unfold:pick-folder",
  listTree: "unfold:list-tree",
  readText: "unfold:read-text",
  readBytes: "unfold:read-bytes",
  commit: "unfold:commit",
  history: "unfold:history",
  readTextAt: "unfold:read-text-at",
  branch: "unfold:branch",
  reveal: "unfold:reveal",
  watch: "unfold:watch",
  unwatch: "unfold:unwatch",
  changed: "unfold:changed",
  openFolder: "unfold:open-folder",
} as const;
