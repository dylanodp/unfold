export interface TreeEntry {
  readonly path: string;
  readonly kind: "file" | "dir";
  /** Git blob id, when the source has one; used to detect conflicting remote edits. */
  readonly sha?: string;
  readonly size?: number;
}

/** A pending edit: new contents, or null when the file is deleted. */
export interface FileChange {
  readonly path: string;
  readonly content: string | null;
  /** Uploaded binary files carry base64 contents. */
  readonly encoding?: "utf-8" | "base64";
  /** Blob the edit started from; undefined for a new file. */
  readonly baseSha?: string;
  /** When this edit was last made (ms since the epoch), for "Edited by you, 2 min ago". */
  readonly editedAt?: number;
}

export interface FileVersion {
  readonly ref: string;
  readonly message: string;
  readonly author: string;
  readonly date: string;
}

/**
 * What the visitor may do with a workspace:
 * - read: view only (a public repository without sign-in);
 * - propose: edit locally, then open a pull request (no push access);
 * - write: commit directly (or open a pull request).
 */
export type WorkspaceAccess = "read" | "propose" | "write";

export interface ProposeResult {
  readonly url: string;
  readonly number: number;
}

/** Where a workspace's files live. Everything the UI and the agent touch goes through this. */
export interface WorkspaceSource {
  readonly kind: "demo" | "github" | "local";
  access(): Promise<WorkspaceAccess>;
  listTree(): Promise<TreeEntry[]>;
  readText(path: string): Promise<string>;
  /** A URL an <img>, <iframe> or link can load; object URLs are the caller's to revoke. */
  readBlobUrl(path: string): Promise<string>;
  /** A direct URL for a file when one works without credentials (public repositories). */
  rawUrl?(path: string): string | null;
  commit(changes: ReadonlyArray<FileChange>, message: string): Promise<void>;
  propose?(changes: ReadonlyArray<FileChange>, title: string, body: string): Promise<ProposeResult>;
  history(path: string): Promise<FileVersion[]>;
  readTextAt(path: string, ref: string): Promise<string>;
  /** The branch or ref the workspace shows, once known. */
  readonly ref: () => string;
  /** GitHub's own page for a file, and its editor, for "Open on GitHub" and "Suggest an edit". */
  githubUrl?(path: string | null, view: "blob" | "edit"): string;
  /** Commits since a time, newest first, each with the files it touched (up to `limit`). */
  recentCommits?(since: string, limit: number): Promise<CommitSummary[]>;
  /** Suggested changes (pull requests), where the source has them. */
  readonly proposals?: ProposalsApi;
  /**
   * Calls `onChange` when files change outside Unfold (a folder on this computer). Returns a
   * function that stops watching.
   */
  watch?(onChange: () => void): () => void;
}

export interface CommitSummary extends FileVersion {
  readonly files: ReadonlyArray<string>;
}

export interface Proposal {
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly author: string;
  readonly avatarUrl?: string;
  readonly state: "open" | "closed" | "merged";
  readonly draft: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly url: string;
  readonly headRef: string;
  readonly headSha: string;
  readonly baseRef: string;
  readonly comments: number;
  /** Null while GitHub is still working it out. */
  readonly mergeable?: boolean | null;
}

export interface ProposalFile {
  readonly path: string;
  readonly previousPath?: string;
  readonly status: "added" | "removed" | "modified" | "renamed";
  readonly additions: number;
  readonly deletions: number;
  /** Unified diff hunks; missing for binary or very large files. */
  readonly patch?: string;
}

export interface ProposalComment {
  readonly id: string;
  readonly kind: "comment" | "review" | "line";
  readonly author: string;
  readonly avatarUrl?: string;
  readonly body: string;
  readonly createdAt: string;
  readonly reviewState?: "APPROVED" | "CHANGES_REQUESTED" | "COMMENTED" | "DISMISSED";
  readonly path?: string;
  readonly line?: number;
  readonly side?: "LEFT" | "RIGHT";
}

export interface ProposalsApi {
  list(state: "open" | "closed"): Promise<Proposal[]>;
  get(number: number): Promise<Proposal>;
  files(number: number): Promise<ProposalFile[]>;
  /** Discussion, reviews and line comments, oldest first. */
  comments(number: number): Promise<ProposalComment[]>;
  comment(number: number, body: string): Promise<void>;
  lineComment(number: number, input: { path: string; line: number; side: "LEFT" | "RIGHT"; body: string; commitId: string }): Promise<void>;
  review(number: number, event: "APPROVE" | "REQUEST_CHANGES" | "COMMENT", body: string): Promise<void>;
  merge(number: number, method: "squash" | "merge"): Promise<void>;
}

export interface WorkspaceConfig {
  readonly id: string;
  readonly label: string;
  readonly kind: "demo" | "github" | "local";
  /** `branch` empty means the repository's default branch. */
  readonly github?: { readonly owner: string; readonly repo: string; readonly branch: string };
  /** A folder on this computer, by absolute path (desktop app). */
  readonly local?: { readonly path: string };
}
