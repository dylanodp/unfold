import { MessageSquarePlusIcon } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";

import { wordDiff, type PatchLine } from "../lib/diff";
import { cn } from "./ui";

type Side = "LEFT" | "RIGHT";
const sideOf = (line: PatchLine): Side => (line.kind === "removed" ? "LEFT" : "RIGHT");
const numberOf = (line: PatchLine) => (line.kind === "removed" ? line.oldLine : line.newLine);

/** Word-level highlights for a removed line followed by its replacement. */
function pairWords(lines: ReadonlyArray<PatchLine>) {
  const words = new Map<number, ReturnType<typeof wordDiff>["before"]>();
  for (let index = 0; index < lines.length; index++) {
    if (lines[index]!.kind !== "removed") continue;
    let end = index;
    while (lines[end + 1]?.kind === "removed") end++;
    const removed = lines.slice(index, end + 1);
    const added: number[] = [];
    for (let next = end + 1; lines[next]?.kind === "added"; next++) added.push(next);
    // Only one-for-one rewrites read well word by word.
    removed.forEach((line, offset) => {
      const partner = added[offset];
      if (partner === undefined || removed.length !== added.length) return;
      const result = wordDiff(line.text, lines[partner]!.text);
      words.set(index + offset, result.before);
      words.set(partner, result.after);
    });
    index = end;
  }
  return words;
}

export interface LineComment {
  readonly id: string;
  readonly side: Side;
  readonly line: number;
  readonly content: ReactNode;
}

/**
 * A diff for reading: line numbers, changed words marked, wrapped text (documents have long
 * lines), and optionally comments under lines with a button to add one.
 */
export function DiffView(props: {
  readonly lines: ReadonlyArray<PatchLine>;
  readonly comments?: ReadonlyArray<LineComment>;
  readonly onComment?: (line: { side: Side; line: number }, body: string) => Promise<void>;
}) {
  const words = pairWords(props.lines);
  const [composer, setComposer] = useState<{ side: Side; line: number } | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="overflow-hidden font-mono text-[12.5px] leading-6" data-diff-view>
      {props.lines.map((line, index) => {
        if (line.kind === "hunk") {
          return (
            <div key={index} className="border-y border-border bg-muted/60 px-3 py-0.5 text-[11px] text-muted-foreground first:border-t-0">
              {line.text || "⋯"}
            </div>
          );
        }
        const side = sideOf(line);
        const number = numberOf(line);
        const attached = props.comments?.filter((comment) => comment.side === side && comment.line === number) ?? [];
        const segments = words.get(index);
        return (
          <Fragment key={index}>
            <div
              className={cn(
                "group flex",
                line.kind === "added" && "bg-added-bg",
                line.kind === "removed" && "bg-removed-bg",
              )}
            >
              <span className="w-10 shrink-0 pr-2 text-right text-[11px] text-muted-foreground/70 select-none tabular-nums">{line.oldLine ?? ""}</span>
              <span className="w-10 shrink-0 pr-2 text-right text-[11px] text-muted-foreground/70 select-none tabular-nums">{line.newLine ?? ""}</span>
              <span className={cn("w-5 shrink-0 text-center select-none", line.kind === "added" ? "text-added" : line.kind === "removed" ? "text-removed" : "text-transparent")}>
                {line.kind === "added" ? "+" : line.kind === "removed" ? "−" : " "}
              </span>
              <span className="min-w-0 flex-1 pr-3 break-words whitespace-pre-wrap">
                {segments
                  ? segments.map((segment, at) => (
                      <span
                        key={at}
                        className={cn(segment.changed && segment.text.trim() !== "" && (line.kind === "added" ? "rounded-sm bg-added/25" : "rounded-sm bg-removed/25"))}
                      >
                        {segment.text}
                      </span>
                    ))
                  : line.text || " "}
              </span>
              {props.onComment && number !== undefined ? (
                <button
                  type="button"
                  aria-label={`Comment on line ${number}`}
                  className="mr-1 shrink-0 cursor-pointer rounded px-1 text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-accent hover:text-foreground focus:opacity-100 [&_svg]:size-3.5"
                  onClick={() => {
                    setComposer({ side, line: number });
                    setDraft("");
                  }}
                >
                  <MessageSquarePlusIcon />
                </button>
              ) : null}
            </div>
            {attached.map((comment) => (
              <div key={comment.id} className="border-y border-border bg-background px-4 py-2 font-sans text-[13px] leading-normal">
                {comment.content}
              </div>
            ))}
            {composer && composer.side === side && composer.line === number ? (
              <form
                className="flex flex-col gap-2 border-y border-border bg-background p-3 font-sans"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!draft.trim() || !props.onComment) return;
                  setBusy(true);
                  void props
                    .onComment(composer, draft.trim())
                    .then(() => setComposer(null))
                    .finally(() => setBusy(false));
                }}
              >
                <textarea
                  autoFocus
                  rows={3}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder={`Comment on line ${number}`}
                  className="w-full resize-y rounded-lg border border-border bg-card px-3 py-2 text-[13px] outline-none focus:border-ring"
                />
                <div className="flex justify-end gap-2">
                  <button type="button" className="h-7 cursor-pointer rounded-md px-2.5 text-xs hover:bg-accent" onClick={() => setComposer(null)}>
                    Cancel
                  </button>
                  <button type="submit" disabled={busy || !draft.trim()} className="h-7 cursor-pointer rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground disabled:opacity-50">
                    {busy ? "Posting…" : "Comment"}
                  </button>
                </div>
              </form>
            ) : null}
          </Fragment>
        );
      })}
    </div>
  );
}
