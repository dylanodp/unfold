import { CheckIcon, GitPullRequestIcon, Undo2Icon } from "lucide-react";
import { useEffect, useState } from "react";

import { diffLines } from "../lib/diff";
import { CommitConflictError } from "../lib/githubSource";
import { useWorkspace } from "../lib/store";
import type { FileChange } from "../lib/types";
import { Button, cn, inputClass } from "./ui";

/** Pseudo-path for the review tab; real paths never start with a colon. */
export { CHANGES_TAB } from "../lib/specialTabs";
import { proposalTab } from "../lib/specialTabs";

function ChangeDiff(props: { readonly change: FileChange }) {
  const source = useWorkspace((state) => state.source);
  const baseText = useWorkspace((state) => state.base[props.change.path]?.text);
  const [before, setBefore] = useState<string | null>(baseText ?? null);
  useEffect(() => {
    if (baseText !== undefined) {
      setBefore(baseText);
      return;
    }
    if (props.change.baseSha === undefined) {
      setBefore("");
      return;
    }
    source
      ?.readText(props.change.path)
      .then(setBefore)
      .catch(() => setBefore(""));
  }, [source, baseText, props.change.path, props.change.baseSha]);
  if (before === null) return <p className="px-4 py-2 text-xs text-muted-foreground">Loading…</p>;
  if (props.change.content === null) {
    return <p className="px-4 py-2 text-xs text-removed">File deleted.</p>;
  }
  if (props.change.encoding === "base64") {
    return <p className="px-4 py-2 text-xs text-muted-foreground">Uploaded file ({Math.round((props.change.content.length * 3) / 4 / 1024)} KB).</p>;
  }
  const lines = diffLines(before, props.change.content);
  // Show changed lines with two lines of context around each.
  const keep = new Set<number>();
  lines.forEach((line, index) => {
    if (line.kind === "same") return;
    for (let k = index - 2; k <= index + 2; k++) keep.add(k);
  });
  return (
    <pre className="overflow-x-auto font-mono text-[12px] leading-5">
      {lines.map((line, index) =>
        keep.has(index) ? (
          <div
            key={index}
            className={cn(
              "px-4 whitespace-pre-wrap",
              line.kind === "added" && "bg-added-bg text-added",
              line.kind === "removed" && "bg-removed-bg text-removed",
            )}
          >
            {line.kind === "added" ? "+ " : line.kind === "removed" ? "- " : "  "}
            {line.text || " "}
          </div>
        ) : keep.has(index - 1) ? (
          <div key={index} className="px-4 text-muted-foreground">
            ⋯
          </div>
        ) : null,
      )}
    </pre>
  );
}

export function ChangesView() {
  const changes = useWorkspace((state) => state.changes);
  const discard = useWorkspace((state) => state.discard);
  const commit = useWorkspace((state) => state.commit);
  const propose = useWorkspace((state) => state.propose);
  const rebase = useWorkspace((state) => state.rebase);
  const openTab = useWorkspace((state) => state.openTab);
  const access = useWorkspace((state) => state.access);
  const canPropose = useWorkspace((state) => state.source?.propose !== undefined);
  const list = Object.values(changes).sort((a, b) => a.path.localeCompare(b.path));
  const [message, setMessage] = useState("");
  const [description, setDescription] = useState("");
  const [asPullRequest, setAsPullRequest] = useState(false);
  const [status, setStatus] = useState<
    | { kind: "busy" }
    | { kind: "error"; text: string }
    | { kind: "conflict"; paths: ReadonlyArray<string> }
    | { kind: "done"; text: string; url?: string; number?: number }
    | null
  >(null);
  const proposing = access === "propose" || (asPullRequest && canPropose);

  const submit = async () => {
    setStatus({ kind: "busy" });
    const title = message.trim() || defaultMessage(list);
    try {
      if (proposing) {
        const pull = await propose(title, description.trim());
        setStatus({ kind: "done", text: `Proposal #${pull.number} opened.`, url: pull.url, number: pull.number });
      } else {
        await commit(title);
        setStatus({ kind: "done", text: "Published." });
      }
      setMessage("");
      setDescription("");
    } catch (error) {
      if (error instanceof CommitConflictError) setStatus({ kind: "conflict", paths: error.paths });
      else setStatus({ kind: "error", text: (error as Error).message });
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl px-8 py-6">
        <h1 className="text-xl font-semibold tracking-tight">
          {access === "propose" ? "Your suggested changes" : "Unpublished changes"}
        </h1>
        {status?.kind === "done" ? (
          <p className="mt-2 flex items-center gap-2 text-sm text-added">
            <CheckIcon className="size-4" />
            {status.text}
            {status.number !== undefined ? (
              <button type="button" className="cursor-pointer text-primary underline" onClick={() => openTab(proposalTab(status.number!))}>
                Open it
              </button>
            ) : null}
            {status.url ? (
              <a className="text-primary underline" href={status.url} target="_blank" rel="noopener noreferrer">
                View on GitHub
              </a>
            ) : null}
          </p>
        ) : null}
        {list.length === 0 ? (
          status?.kind === "done" ? null : (
            <p className="mt-2 text-sm text-muted-foreground">
              No changes yet. Edits you and the agent make show up here.
            </p>
          )
        ) : (
          <>
            <form
              className="mt-4 flex flex-col gap-2 rounded-xl border border-border bg-card p-3 shadow-xs/5"
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <input
                className={inputClass}
                placeholder={defaultMessage(list)}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                aria-label={proposing ? "Pull request title" : "Description of these changes"}
              />
              {proposing ? (
                <textarea
                  className={cn(inputClass, "h-20 py-2")}
                  placeholder="Describe what you changed and why (optional)"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  aria-label="Pull request description"
                />
              ) : null}
              <div className="flex items-center gap-3">
                {access === "write" && canPropose ? (
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                    <input type="checkbox" checked={asPullRequest} onChange={(event) => setAsPullRequest(event.target.checked)} />
                    Open a pull request instead of publishing
                  </label>
                ) : access === "propose" ? (
                  <span className="text-xs text-muted-foreground">
                    You can't push to this repository, so Unfold opens a pull request from your fork.
                  </span>
                ) : null}
                <span className="flex-1" />
                <Button type="submit" variant="primary" disabled={access === "read" || status?.kind === "busy"}>
                  {proposing ? <GitPullRequestIcon /> : <CheckIcon />}
                  {status?.kind === "busy"
                    ? proposing
                      ? "Opening pull request…"
                      : "Publishing…"
                    : proposing
                      ? "Propose changes"
                      : `Publish ${list.length} ${list.length === 1 ? "file" : "files"}`}
                </Button>
              </div>
            </form>
            {status?.kind === "error" ? <p className="mt-2 text-sm text-removed">{status.text}</p> : null}
            {status?.kind === "conflict" ? (
              <div className="mt-3 rounded-xl border border-removed/30 bg-removed-bg p-3 text-sm">
                <p className="font-medium text-removed">Someone changed these files on GitHub since you opened them:</p>
                <ul className="mt-1 list-disc pl-5 text-foreground">
                  {status.paths.map((path) => (
                    <li key={path}>{path}</li>
                  ))}
                </ul>
                <div className="mt-3 flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void rebase(status.paths).then(() => setStatus(null))}
                    title="Your version replaces theirs when you publish"
                  >
                    Keep my version
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      for (const path of status.paths) discard(path);
                      void rebase([]).then(() => setStatus(null));
                    }}
                  >
                    Use theirs (discard mine)
                  </Button>
                </div>
              </div>
            ) : null}
            <ul className="mt-6 flex flex-col gap-4">
              {list.map((change) => (
                <li key={change.path} className="overflow-hidden rounded-xl border border-border bg-card shadow-xs/5">
                  <div className="flex items-center gap-2 border-b border-border bg-muted px-4 py-2">
                    <span
                      className={cn(
                        "text-xs font-semibold",
                        change.content === null ? "text-removed" : change.baseSha === undefined ? "text-added" : "text-primary",
                      )}
                    >
                      {change.content === null ? "Deleted" : change.baseSha === undefined ? "New" : "Edited"}
                    </span>
                    <button
                      type="button"
                      className="min-w-0 flex-1 cursor-pointer truncate text-left text-sm hover:underline"
                      onClick={() => change.content !== null && openTab(change.path)}
                    >
                      {change.path}
                    </button>
                    <Button size="sm" variant="danger" onClick={() => discard(change.path)}>
                      <Undo2Icon />
                      Discard
                    </Button>
                  </div>
                  <ChangeDiff change={change} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

function defaultMessage(list: ReadonlyArray<FileChange>): string {
  if (list.length === 1) {
    const [only] = list;
    const verb = only!.content === null ? "Delete" : only!.baseSha === undefined ? "Add" : "Update";
    return `${verb} ${only!.path}`;
  }
  return `Update ${list.length} files`;
}
