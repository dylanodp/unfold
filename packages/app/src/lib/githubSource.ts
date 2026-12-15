import { mimeTypeOf } from "./paths";
import type {
  CommitSummary,
  FileChange,
  Proposal,
  ProposalComment,
  ProposalFile,
  ProposalsApi,
  FileVersion,
  ProposeResult,
  TreeEntry,
  WorkspaceAccess,
  WorkspaceSource,
} from "./types";
import { CommitConflictError } from "./errors";

const API = "https://api.github.com";
const RAW = "https://raw.githubusercontent.com";

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export { CommitConflictError };

const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

interface GitTreeItem {
  readonly path: string;
  readonly type: "blob" | "tree" | "commit";
  readonly sha: string;
  readonly size?: number;
}

interface RepoInfo {
  readonly default_branch: string;
  readonly private: boolean;
  readonly permissions?: { readonly push?: boolean };
}

/**
 * A GitHub repository branch. Without a token it reads a public repository: one API call for the
 * repository and one for the file list, with file contents from raw.githubusercontent.com, which
 * does not count against the 60-requests-an-hour limit for anonymous API use.
 */
export function createGitHubSource(input: {
  readonly token: string | null;
  readonly owner: string;
  readonly repo: string;
  /** Empty for the default branch. */
  readonly branch: string;
}): WorkspaceSource {
  const repoPath = `/repos/${encodeURIComponent(input.owner)}/${encodeURIComponent(input.repo)}`;
  let ref = input.branch;

  const request = async (path: string, init: RequestInit & { accept?: string } = {}) => {
    const response = await fetch(path.startsWith("http") ? path : `${API}${path}`, {
      ...init,
      headers: {
        ...(input.token ? { Authorization: `Bearer ${input.token}` } : {}),
        Accept: init.accept ?? "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
    });
    if (!response.ok) {
      const detail = await response
        .json()
        .then((body: { message?: string }) => body.message)
        .catch(() => undefined);
      const limited = response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0";
      throw new GitHubError(
        limited
          ? "GitHub's limit for anonymous visitors was reached. Sign in with GitHub to keep reading."
          : response.status === 404
            ? `Not found on GitHub. ${input.token ? "Check the name and your access." : "If this repository is private, sign in with GitHub."}`
            : `GitHub ${response.status}${detail ? `: ${detail}` : ""}`,
        response.status,
      );
    }
    return response;
  };
  const json = async <T,>(path: string, init?: RequestInit) =>
    (await (await request(path, init)).json()) as T;

  let infoPromise: Promise<RepoInfo> | null = null;
  const info = () => (infoPromise ??= json<RepoInfo>(repoPath));
  const resolveRef = async () => {
    if (!ref) ref = (await info()).default_branch;
    return ref;
  };

  const headOf = async (repoApiPath: string, branch: string) => {
    const head = await json<{ object: { sha: string } }>(
      `${repoApiPath}/git/ref/heads/${encodePath(branch)}`,
    );
    const commit = await json<{ tree: { sha: string } }>(
      `${repoApiPath}/git/commits/${head.object.sha}`,
    );
    return { commitSha: head.object.sha, treeSha: commit.tree.sha };
  };
  const treeOf = async (treeSha: string) =>
    (await json<{ tree: GitTreeItem[] }>(`${repoPath}/git/trees/${treeSha}?recursive=1`)).tree;

  const fetchFile = async (path: string, at: string) => {
    // Anonymous reads use the raw host; signed-in reads use the API, which also covers private repos.
    if (!input.token) {
      const response = await fetch(
        `${RAW}/${encodeURIComponent(input.owner)}/${encodeURIComponent(input.repo)}/${encodeURIComponent(at)}/${encodePath(path)}`,
      );
      if (!response.ok) throw new GitHubError(`Could not load ${path} (${response.status}).`, response.status);
      return response;
    }
    return request(`${repoPath}/contents/${encodePath(path)}?ref=${encodeURIComponent(at)}`, {
      accept: "application/vnd.github.raw+json",
    });
  };

  /** Writes the changes as one commit on top of `parentSha` in `targetRepoPath`. */
  const writeCommit = async (
    targetRepoPath: string,
    parent: { commitSha: string; treeSha: string },
    changes: ReadonlyArray<FileChange>,
    message: string,
  ) => {
    const entries = await Promise.all(
      changes.map(async (change) => {
        if (change.content === null) return { path: change.path, mode: "100644", type: "blob", sha: null };
        if (change.encoding === "base64") {
          const blob = await json<{ sha: string }>(`${targetRepoPath}/git/blobs`, {
            method: "POST",
            body: JSON.stringify({ content: change.content, encoding: "base64" }),
          });
          return { path: change.path, mode: "100644", type: "blob", sha: blob.sha };
        }
        return { path: change.path, mode: "100644", type: "blob", content: change.content };
      }),
    );
    const tree = await json<{ sha: string }>(`${targetRepoPath}/git/trees`, {
      method: "POST",
      body: JSON.stringify({ base_tree: parent.treeSha, tree: entries }),
    });
    return json<{ sha: string }>(`${targetRepoPath}/git/commits`, {
      method: "POST",
      body: JSON.stringify({ message, tree: tree.sha, parents: [parent.commitSha] }),
    });
  };

  // Refuse to overwrite edits someone else pushed to the same files.
  const assertNoConflicts = async (treeSha: string, changes: ReadonlyArray<FileChange>) => {
    const current = new Map((await treeOf(treeSha)).map((item) => [item.path, item.sha]));
    const conflicts = changes
      .filter((change) => current.get(change.path) !== change.baseSha)
      .map((change) => change.path);
    if (conflicts.length > 0) throw new CommitConflictError(conflicts);
  };

  interface GitHubUser {
    readonly login: string;
    readonly avatar_url?: string;
  }
  interface GitHubPull {
    number: number;
    title: string;
    body: string | null;
    user: GitHubUser | null;
    state: "open" | "closed";
    merged_at: string | null;
    draft?: boolean;
    created_at: string;
    updated_at: string;
    html_url: string;
    head: { ref: string; sha: string };
    base: { ref: string };
    comments?: number;
    review_comments?: number;
    mergeable?: boolean | null;
  }
  const toProposal = (pull: GitHubPull): Proposal => ({
    number: pull.number,
    title: pull.title,
    body: pull.body ?? "",
    author: pull.user?.login ?? "ghost",
    ...(pull.user?.avatar_url ? { avatarUrl: pull.user.avatar_url } : {}),
    state: pull.merged_at ? "merged" : pull.state,
    draft: pull.draft === true,
    createdAt: pull.created_at,
    updatedAt: pull.updated_at,
    url: pull.html_url,
    headRef: pull.head.ref,
    headSha: pull.head.sha,
    baseRef: pull.base.ref,
    comments: (pull.comments ?? 0) + (pull.review_comments ?? 0),
    ...(pull.mergeable === undefined ? {} : { mergeable: pull.mergeable }),
  });
  const pulls = `${repoPath}/pulls`;
  const proposals: ProposalsApi = {
    async list(state) {
      const list = await json<GitHubPull[]>(`${pulls}?state=${state}&per_page=50&sort=updated&direction=desc`);
      return list.map(toProposal);
    },
    async get(number) {
      return toProposal(await json<GitHubPull>(`${pulls}/${number}`));
    },
    async files(number) {
      const files = await json<
        { filename: string; previous_filename?: string; status: string; additions: number; deletions: number; patch?: string }[]
      >(`${pulls}/${number}/files?per_page=100`);
      return files.map(
        (file): ProposalFile => ({
          path: file.filename,
          ...(file.previous_filename ? { previousPath: file.previous_filename } : {}),
          status: file.status === "added" || file.status === "removed" || file.status === "renamed" ? file.status : "modified",
          additions: file.additions,
          deletions: file.deletions,
          ...(file.patch ? { patch: file.patch } : {}),
        }),
      );
    },
    async comments(number) {
      const [discussion, reviews, lines] = await Promise.all([
        json<{ id: number; user: GitHubUser | null; body: string; created_at: string }[]>(`${repoPath}/issues/${number}/comments?per_page=100`),
        json<{ id: number; user: GitHubUser | null; body: string | null; submitted_at: string; state: ProposalComment["reviewState"] }[]>(`${pulls}/${number}/reviews?per_page=100`),
        json<{ id: number; user: GitHubUser | null; body: string; created_at: string; path: string; line: number | null; original_line?: number; side?: "LEFT" | "RIGHT" }[]>(`${pulls}/${number}/comments?per_page=100`),
      ]);
      const who = (user: GitHubUser | null) => ({ author: user?.login ?? "ghost", ...(user?.avatar_url ? { avatarUrl: user.avatar_url } : {}) });
      const all: ProposalComment[] = [
        ...discussion.map((c): ProposalComment => ({ id: `c${c.id}`, kind: "comment", ...who(c.user), body: c.body, createdAt: c.created_at })),
        // A review with no summary and only line comments shows through those comments.
        ...reviews
          .filter((r) => r.body || r.state === "APPROVED" || r.state === "CHANGES_REQUESTED")
          .map((r): ProposalComment => ({ id: `r${r.id}`, kind: "review", ...who(r.user), body: r.body ?? "", createdAt: r.submitted_at, ...(r.state ? { reviewState: r.state } : {}) })),
        ...lines.map(
          (c): ProposalComment => ({
            id: `l${c.id}`,
            kind: "line",
            ...who(c.user),
            body: c.body,
            createdAt: c.created_at,
            path: c.path,
            ...((c.line ?? c.original_line) ? { line: (c.line ?? c.original_line)! } : {}),
            side: c.side ?? "RIGHT",
          }),
        ),
      ];
      return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },
    async comment(number, body) {
      await json(`${repoPath}/issues/${number}/comments`, { method: "POST", body: JSON.stringify({ body }) });
    },
    async lineComment(number, { path, line, side, body, commitId }) {
      await json(`${pulls}/${number}/comments`, { method: "POST", body: JSON.stringify({ body, commit_id: commitId, path, line, side }) });
    },
    async review(number, event, body) {
      await json(`${pulls}/${number}/reviews`, { method: "POST", body: JSON.stringify({ event, ...(body ? { body } : {}) }) });
    },
    async merge(number, method) {
      await json(`${pulls}/${number}/merge`, { method: "PUT", body: JSON.stringify({ merge_method: method }) });
    },
  };

  return {
    kind: "github",
    proposals,
    ref: () => ref,
    async access(): Promise<WorkspaceAccess> {
      if (!input.token) return "read";
      return (await info()).permissions?.push ? "write" : "propose";
    },
    async listTree() {
      const branch = await resolveRef();
      const { tree } = await json<{ tree: GitTreeItem[]; truncated: boolean }>(
        `${repoPath}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      );
      return tree
        .filter((item) => item.type !== "commit")
        .map(
          (item) =>
            ({
              path: item.path,
              kind: item.type === "tree" ? "dir" : "file",
              sha: item.sha,
              ...(item.size === undefined ? {} : { size: item.size }),
            }) satisfies TreeEntry,
        );
    },
    async readText(path) {
      return (await fetchFile(path, await resolveRef())).text();
    },
    async readBlobUrl(path) {
      const blob = await (await fetchFile(path, await resolveRef())).blob();
      return URL.createObjectURL(new Blob([blob], { type: mimeTypeOf(path) }));
    },
    async readTextAt(path, at) {
      return (await fetchFile(path, at)).text();
    },
    async history(path) {
      const branch = await resolveRef();
      const commits = await json<
        { sha: string; commit: { message: string; author: { name: string; date: string } } }[]
      >(`${repoPath}/commits?sha=${encodeURIComponent(branch)}&path=${encodeURIComponent(path)}&per_page=30`);
      return commits.map(
        (entry): FileVersion => ({
          ref: entry.sha,
          message: entry.commit.message.split("\n")[0] ?? "",
          author: entry.commit.author.name,
          date: entry.commit.author.date,
        }),
      );
    },
    async recentCommits(since, limit) {
      const branch = await resolveRef();
      const commits = await json<{ sha: string; commit: { message: string; author: { name: string; date: string } } }[]>(
        `${repoPath}/commits?sha=${encodeURIComponent(branch)}&since=${encodeURIComponent(since)}&per_page=${Math.min(limit, 100)}`,
      );
      // The list leaves out files; each commit's own call has them (one request per commit).
      return Promise.all(
        commits.slice(0, limit).map(async (entry): Promise<CommitSummary> => {
          const detail = await json<{ files?: { filename: string }[] }>(`${repoPath}/commits/${entry.sha}`).catch(() => ({ files: [] }));
          return {
            ref: entry.sha,
            message: entry.commit.message.split("\n")[0] ?? "",
            author: entry.commit.author.name,
            date: entry.commit.author.date,
            files: (detail.files ?? []).map((file) => file.filename),
          };
        }),
      );
    },
    async commit(changes, message) {
      const branch = await resolveRef();
      const head = await headOf(repoPath, branch);
      await assertNoConflicts(head.treeSha, changes);
      const commit = await writeCommit(repoPath, head, changes, message);
      // Not forced: if the branch moved meanwhile, GitHub rejects the update and nothing is lost.
      await request(`${repoPath}/git/refs/heads/${encodePath(branch)}`, {
        method: "PATCH",
        body: JSON.stringify({ sha: commit.sha, force: false }),
      });
    },
    async propose(changes, title, body): Promise<ProposeResult> {
      const base = await resolveRef();
      const head = await headOf(repoPath, base);
      await assertNoConflicts(head.treeSha, changes);
      const canPush = (await info()).permissions?.push === true;
      let headRepoPath = repoPath;
      let headOwner = input.owner;
      if (!canPush) {
        // A fork shares the upstream's objects, so the new commit can sit on the upstream head.
        const fork = await json<{ full_name: string; owner: { login: string } }>(`${repoPath}/forks`, {
          method: "POST",
          body: JSON.stringify({ default_branch_only: true }),
        });
        headRepoPath = `/repos/${fork.full_name}`;
        headOwner = fork.owner.login;
        for (let attempt = 0; ; attempt++) {
          try {
            await json(headRepoPath);
            break;
          } catch (error) {
            if (attempt >= 15) throw error;
            await new Promise((resolve) => setTimeout(resolve, 2000));
          }
        }
      }
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "changes";
      const branchName = `unfold/${slug}-${Date.now().toString(36)}`;
      const commit = await writeCommit(headRepoPath, head, changes, title);
      await json(`${headRepoPath}/git/refs`, {
        method: "POST",
        body: JSON.stringify({ ref: `refs/heads/${branchName}`, sha: commit.sha }),
      });
      const pull = await json<{ html_url: string; number: number }>(`${repoPath}/pulls`, {
        method: "POST",
        body: JSON.stringify({ title, body, head: `${headOwner}:${branchName}`, base }),
      });
      return { url: pull.html_url, number: pull.number };
    },
    rawUrl(path) {
      if (input.token || !ref) return null;
      return `${RAW}/${encodeURIComponent(input.owner)}/${encodeURIComponent(input.repo)}/${encodeURIComponent(ref)}/${encodePath(path)}`;
    },
    githubUrl(path, view) {
      const repoUrl = `https://github.com/${input.owner}/${input.repo}`;
      if (!path) return repoUrl;
      return `${repoUrl}/${view}/${encodeURIComponent(ref)}/${encodePath(path)}`;
    },
  };
}
