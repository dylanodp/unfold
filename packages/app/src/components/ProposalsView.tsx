import {
  CheckIcon,
  CircleDotIcon,
  ExternalLinkIcon,
  GitMergeIcon,
  GitPullRequestClosedIcon,
  GitPullRequestIcon,
  MessageSquareIcon,
  XIcon,
} from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";

import { parsePatch } from "../lib/diff";
import { renderMarkdown } from "../lib/markdown";
import { noteProposalsChanged, proposalTab } from "../lib/specialTabs";
import { useWorkspace } from "../lib/store";
import type { Proposal, ProposalComment, ProposalFile } from "../lib/types";
import { relativeTime } from "../lib/documentInfo";
import { DiffView } from "./DiffView";
import { Button, cn, ColumnHeader, EmptyState } from "./ui";

function StateBadge(props: { readonly proposal: Proposal }) {
  const { state, draft } = props.proposal;
  const style =
    state === "merged"
      ? "bg-violet-500/12 text-violet-600 dark:text-violet-300"
      : state === "closed"
        ? "bg-removed-bg text-removed"
        : draft
          ? "bg-muted text-muted-foreground"
          : "bg-added-bg text-added";
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium [&_svg]:size-3", style)}>
      {state === "merged" ? <GitMergeIcon /> : state === "closed" ? <GitPullRequestClosedIcon /> : <GitPullRequestIcon />}
      {state === "merged" ? "Merged" : state === "closed" ? "Closed" : draft ? "Draft" : "Open"}
    </span>
  );
}

function Avatar(props: { readonly name: string; readonly url?: string | undefined }) {
  return props.url ? (
    <img src={props.url} alt="" className="size-6 shrink-0 rounded-full bg-muted" />
  ) : (
    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-semibold uppercase">{props.name[0]}</span>
  );
}

function Markdown(props: { readonly text: string }) {
  if (!props.text.trim()) return <p className="text-[13px] text-muted-foreground italic">No description.</p>;
  // Sanitized by renderMarkdown (DOMPurify).
  return <div className="doc chat text-[13px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(props.text, { path: null }).html }} />;
}

/** Suggested changes waiting for review (GitHub pull requests), newest activity first. */
export function ProposalsList() {
  const source = useWorkspace((state) => state.source);
  const replaceTab = useWorkspace((state) => state.replaceTab);
  const [state, setState] = useState<"open" | "closed">("open");
  const [list, setList] = useState<Proposal[] | { error: string } | null>(null);
  useEffect(() => {
    if (!source?.proposals) return;
    let cancelled = false;
    setList(null);
    source.proposals
      .list(state)
      .then((items) => !cancelled && setList(items))
      .catch((error: unknown) => !cancelled && setList({ error: (error as Error).message }));
    return () => {
      cancelled = true;
    };
  }, [source, state]);
  if (!source?.proposals) {
    return (
      <EmptyState icon={<GitPullRequestIcon />} title="No proposals here">
        Proposals are suggested changes waiting for review. Connect a GitHub repository to see them.
      </EmptyState>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ColumnHeader className="gap-2 px-6">
        <span className="flex-1 text-sm font-semibold">Proposals</span>
        <div className="flex rounded-lg bg-muted p-0.5" role="radiogroup" aria-label="Show">
          {(["open", "closed"] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={state === option}
              onClick={() => setState(option)}
              className={cn("h-6 cursor-pointer rounded-md px-2.5 text-xs capitalize", state === option ? "bg-card font-medium shadow-xs/5" : "text-muted-foreground")}
            >
              {option}
            </button>
          ))}
        </div>
      </ColumnHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {list === null ? <p className="p-6 text-sm text-muted-foreground">Loading…</p> : null}
        {list && "error" in list ? <p className="p-6 text-sm text-removed">{list.error}</p> : null}
        {Array.isArray(list) && list.length === 0 ? (
          <EmptyState icon={<GitPullRequestIcon />} title={state === "open" ? "Nothing waiting for review" : "No closed proposals"}>
            {state === "open" ? "When someone suggests changes, they show up here." : null}
          </EmptyState>
        ) : null}
        <ul className="mx-auto max-w-4xl divide-y divide-border px-6 py-2">
          {Array.isArray(list)
            ? list.map((proposal) => (
                <li key={proposal.number}>
                  <button
                    type="button"
                    className="flex w-full cursor-pointer items-start gap-3 rounded-lg px-2 py-3 text-left hover:bg-accent/60"
                    onClick={() => replaceTab(proposalTab(proposal.number))}
                  >
                    <Avatar name={proposal.author} url={proposal.avatarUrl} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{proposal.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        #{proposal.number} · {proposal.author} · updated {relativeTime(proposal.updatedAt)}
                      </span>
                    </span>
                    {proposal.comments > 0 ? (
                      <span className="flex items-center gap-1 text-xs text-muted-foreground [&_svg]:size-3.5">
                        <MessageSquareIcon />
                        {proposal.comments}
                      </span>
                    ) : null}
                    <StateBadge proposal={proposal} />
                  </button>
                </li>
              ))
            : null}
        </ul>
      </div>
    </div>
  );
}

function TimelineItem(props: { readonly comment: ProposalComment; readonly onJump?: () => void }) {
  const { comment } = props;
  const verb =
    comment.kind === "review"
      ? comment.reviewState === "APPROVED"
        ? "approved these changes"
        : comment.reviewState === "CHANGES_REQUESTED"
          ? "asked for changes"
          : "reviewed"
      : comment.kind === "line"
        ? "commented on"
        : "commented";
  return (
    <li className="flex gap-3">
      <Avatar name={comment.author} url={comment.avatarUrl} />
      <div className="min-w-0 flex-1 rounded-xl border border-border bg-card px-4 py-3 shadow-xs/5">
        <p className="mb-1.5 flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{comment.author}</span>
          {comment.reviewState === "APPROVED" ? <CheckIcon className="size-3.5 text-added" /> : null}
          {comment.reviewState === "CHANGES_REQUESTED" ? <CircleDotIcon className="size-3.5 text-removed" /> : null}
          {verb}
          {comment.kind === "line" ? (
            <button type="button" className="cursor-pointer font-mono text-foreground underline-offset-2 hover:underline" onClick={props.onJump}>
              {comment.path}:{comment.line}
            </button>
          ) : null}
          <span aria-hidden>·</span>
          <span>{relativeTime(comment.createdAt)}</span>
        </p>
        {comment.body ? <Markdown text={comment.body} /> : null}
      </div>
    </li>
  );
}

function FileDiff(props: {
  readonly file: ProposalFile;
  readonly comments: ReadonlyArray<ProposalComment>;
  readonly onComment?: ((line: { side: "LEFT" | "RIGHT"; line: number }, body: string) => Promise<void>) | undefined;
}) {
  const { file } = props;
  return (
    <section id={`file-${file.path}`} className="overflow-hidden rounded-xl border border-border bg-card shadow-xs/5">
      <header className="flex items-center gap-2 border-b border-border bg-muted/40 px-4 py-2 text-[13px]">
        <span className="min-w-0 flex-1 truncate font-medium">
          {file.previousPath ? `${file.previousPath} → ` : ""}
          {file.path}
        </span>
        <span className="text-xs text-added">+{file.additions}</span>
        <span className="text-xs text-removed">−{file.deletions}</span>
        <span className="rounded bg-muted px-1.5 text-[11px] text-muted-foreground capitalize">{file.status}</span>
      </header>
      {file.patch ? (
        <DiffView
          lines={parsePatch(file.patch)}
          comments={props.comments
            .filter((comment) => comment.kind === "line" && comment.path === file.path && comment.line !== undefined)
            .map((comment) => ({
              id: comment.id,
              side: comment.side ?? "RIGHT",
              line: comment.line!,
              content: (
                <div className="flex gap-2">
                  <Avatar name={comment.author} url={comment.avatarUrl} />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">{comment.author}</span> · {relativeTime(comment.createdAt)}
                    </p>
                    <Markdown text={comment.body} />
                  </div>
                </div>
              ),
            }))}
          {...(props.onComment ? { onComment: props.onComment } : {})}
        />
      ) : (
        <p className="px-4 py-3 text-xs text-muted-foreground">No preview for this file (binary or too large).</p>
      )}
    </section>
  );
}

/** One proposal: what it changes, the discussion, and review and merge for those allowed. */
export function ProposalView(props: { readonly number: number }) {
  const source = useWorkspace((state) => state.source);
  const access = useWorkspace((state) => state.access);
  const refreshTree = useWorkspace((state) => state.refreshTree);
  const replaceTab = useWorkspace((state) => state.replaceTab);
  const api = source?.proposals;
  const [data, setData] = useState<{ proposal: Proposal; files: ProposalFile[]; comments: ProposalComment[] } | { error: string } | null>(null);
  const [tab, setTab] = useState<"conversation" | "files">("conversation");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mergeMethod, setMergeMethod] = useState<"squash" | "merge">("squash");

  const load = useCallback(async () => {
    if (!api) return;
    try {
      const [proposal, files, comments] = await Promise.all([api.get(props.number), api.files(props.number), api.comments(props.number)]);
      setData({ proposal, files, comments });
    } catch (error) {
      setData({ error: (error as Error).message });
    }
  }, [api, props.number]);
  useEffect(() => {
    setData(null);
    void load();
  }, [load]);

  const run = async (label: string, action: () => Promise<void>, done?: string) => {
    setBusy(label);
    setNotice(null);
    try {
      await action();
      await load();
      if (done) setNotice(done);
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (!api) return null;
  if (data === null) return <p className="p-8 text-sm text-muted-foreground">Loading…</p>;
  if ("error" in data) return <p className="p-8 text-sm text-removed">{data.error}</p>;
  const { proposal, files, comments } = data;
  const signedIn = access !== "read";
  const open = proposal.state === "open";
  const canMerge = access === "write" && open;
  const lineComment = signedIn
    ? (file: ProposalFile) => (line: { side: "LEFT" | "RIGHT"; line: number }, body: string) =>
        run("comment", () => api.lineComment(proposal.number, { path: file.path, line: line.line, side: line.side, body, commitId: proposal.headSha }))
    : () => undefined;
  const approvals = comments.filter((comment) => comment.reviewState === "APPROVED").length;

  const tabButton = (id: "conversation" | "files", label: ReactNode) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => setTab(id)}
      className={cn("-mb-px cursor-pointer border-b-2 px-1 pb-2 text-[13px]", tab === id ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}
    >
      {label}
    </button>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto" data-proposal>
      <div className="mx-auto w-full max-w-4xl px-6 pt-6">
        <button type="button" className="mb-3 cursor-pointer text-xs text-muted-foreground hover:text-foreground" onClick={() => replaceTab(":proposals")}>
          ← All proposals
        </button>
        <div className="flex items-start gap-3">
          <h1 className="min-w-0 flex-1 text-xl font-semibold tracking-tight">
            {proposal.title} <span className="font-normal text-muted-foreground">#{proposal.number}</span>
          </h1>
          {proposal.url !== "#" ? (
            <a href={proposal.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-3.5">
              <ExternalLinkIcon />
              GitHub
            </a>
          ) : null}
        </div>
        <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <StateBadge proposal={proposal} />
          <span>
            <span className="font-medium text-foreground">{proposal.author}</span> suggests changes from <code className="rounded bg-muted px-1">{proposal.headRef}</code> into{" "}
            <code className="rounded bg-muted px-1">{proposal.baseRef}</code> · {relativeTime(proposal.createdAt)}
          </span>
        </p>
        <div className="mt-5 flex gap-5 border-b border-border" role="tablist">
          {tabButton("conversation", <>Conversation <span className="text-muted-foreground">{comments.length}</span></>)}
          {tabButton("files", <>Changes <span className="text-muted-foreground">{files.length}</span></>)}
        </div>
      </div>

      <div className="mx-auto w-full max-w-4xl flex-1 px-6 py-5">
        {tab === "conversation" ? (
          <ol className="flex flex-col gap-4">
            <TimelineItem comment={{ id: "body", kind: "comment", author: proposal.author, ...(proposal.avatarUrl ? { avatarUrl: proposal.avatarUrl } : {}), body: proposal.body || "_No description._", createdAt: proposal.createdAt }} />
            {comments.map((comment) => (
              <TimelineItem key={comment.id} comment={comment} onJump={() => setTab("files")} />
            ))}
          </ol>
        ) : (
          <div className="flex flex-col gap-4">
            {files.length === 0 ? <p className="text-sm text-muted-foreground">No file changes to show.</p> : null}
            {files.map((file) => (
              <FileDiff key={file.path} file={file} comments={comments} onComment={signedIn ? lineComment(file) : undefined} />
            ))}
            {signedIn ? <p className="text-xs text-muted-foreground">Hover a line and click the speech bubble to comment on it.</p> : null}
          </div>
        )}
      </div>

      <div className="sticky bottom-0 border-t border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-2 px-6 py-3">
          {notice ? <p className="text-xs text-muted-foreground">{notice}</p> : null}
          {!signedIn ? (
            <p className="text-xs text-muted-foreground">Sign in with GitHub to comment, review or merge.</p>
          ) : (
            <>
              <textarea
                rows={2}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={open ? "Leave a comment, or a note with your review" : "Leave a comment"}
                className="w-full resize-y rounded-lg border border-border bg-card px-3 py-2 text-[13px] outline-none focus:border-ring"
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!draft.trim() || busy !== null}
                  onClick={() => void run("comment", async () => {
                    await api.comment(proposal.number, draft.trim());
                    setDraft("");
                  })}
                >
                  <MessageSquareIcon />
                  Comment
                </Button>
                {open ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy !== null}
                      onClick={() => void run("approve", async () => {
                        await api.review(proposal.number, "APPROVE", draft.trim());
                        setDraft("");
                      }, "Approved.")}
                    >
                      <CheckIcon className="text-added" />
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!draft.trim() || busy !== null}
                      title="Say what should change in the comment box"
                      onClick={() => void run("changes", async () => {
                        await api.review(proposal.number, "REQUEST_CHANGES", draft.trim());
                        setDraft("");
                      })}
                    >
                      <XIcon className="text-removed" />
                      Ask for changes
                    </Button>
                  </>
                ) : null}
                <span className="flex-1" />
                {canMerge ? (
                  <span className="flex items-center gap-1">
                    <select
                      aria-label="Merge method"
                      value={mergeMethod}
                      onChange={(event) => setMergeMethod(event.target.value as "squash" | "merge")}
                      className="h-8 rounded-lg border border-border bg-card px-2 text-xs"
                    >
                      <option value="squash">One commit</option>
                      <option value="merge">Keep all commits</option>
                    </select>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={busy !== null || proposal.mergeable === false}
                      title={proposal.mergeable === false ? "These changes conflict with newer edits; resolve them on GitHub first." : approvals === 0 ? "No one has approved this yet" : undefined}
                      onClick={() => {
                        if (!window.confirm(`Merge "${proposal.title}" into ${proposal.baseRef}?`)) return;
                        void run("merge", async () => {
                          await api.merge(proposal.number, mergeMethod);
                          noteProposalsChanged();
                          await refreshTree();
                        }, `Merged into ${proposal.baseRef}.`);
                      }}
                    >
                      <GitMergeIcon />
                      {busy === "merge" ? "Merging…" : "Merge"}
                    </Button>
                  </span>
                ) : null}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
