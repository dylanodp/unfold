import { CornerDownLeftIcon, FileTextIcon, SearchIcon, TextSearchIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { fileKindOf, nameOf } from "../lib/paths";
import { searchFiles, type SearchHit } from "../lib/search";
import { effectiveTree, useWorkspace } from "../lib/store";
import { cn, Kbd } from "./ui";

export interface PaletteCommand {
  readonly id: string;
  readonly label: string;
  readonly icon: ReactNode;
  readonly shortcut?: string;
  readonly run: () => void;
}

type Item =
  | { kind: "command"; command: PaletteCommand }
  | { kind: "file"; path: string }
  | { kind: "hit"; hit: SearchHit };

/** Scores a fuzzy match of `query` in `text`: higher is better, -1 is no match. */
function fuzzyScore(query: string, text: string): number {
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  if (!q) return 0;
  const direct = t.indexOf(q);
  if (direct >= 0) return 1000 - direct - (t.length - q.length) * 0.1;
  let score = 0;
  let position = 0;
  for (const char of q) {
    const found = t.indexOf(char, position);
    if (found < 0) return -1;
    score += found === position ? 5 : 1;
    position = found + 1;
  }
  return score;
}

export function CommandPalette(props: {
  readonly mode: "go" | "search";
  readonly commands: ReadonlyArray<PaletteCommand>;
  readonly onClose: () => void;
  readonly onOpenFile: (path: string) => void;
}) {
  const [mode, setMode] = useState(props.mode);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [progress, setProgress] = useState<{ searched: number; total: number } | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const tree = useWorkspace((state) => state.tree);
  const changes = useWorkspace((state) => state.changes);
  const files = effectiveTree(tree, changes)
    .filter((entry) => entry.kind === "file")
    .map((entry) => entry.path);

  useEffect(() => {
    if (mode !== "search") return;
    const abort = new AbortController();
    setHits([]);
    setProgress(null);
    const timer = setTimeout(() => {
      void searchFiles(
        query,
        (next, searched, total) => {
          if (abort.signal.aborted) return;
          setHits(next);
          setProgress({ searched, total });
        },
        abort.signal,
      );
    }, 200);
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [mode, query]);

  const items: Item[] =
    mode === "search"
      ? hits.map((hit) => ({ kind: "hit", hit }))
      : [
          ...props.commands
            .map((command) => ({ command, score: fuzzyScore(query, command.label) }))
            .filter((entry) => entry.score >= 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, query ? 5 : 8)
            .map(({ command }): Item => ({ kind: "command", command })),
          ...files
            .map((path) => ({ path, score: Math.max(fuzzyScore(query, nameOf(path)) + 50, fuzzyScore(query, path)) }))
            .filter((entry) => query && entry.score >= 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, 30)
            .map(({ path }): Item => ({ kind: "file", path })),
        ];
  const clamped = Math.min(selected, Math.max(0, items.length - 1));

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${clamped}"]`)?.scrollIntoView({ block: "nearest" });
  }, [clamped]);

  const choose = (item: Item | undefined) => {
    if (!item) return;
    props.onClose();
    if (item.kind === "command") item.command.run();
    else if (item.kind === "file") props.onOpenFile(item.path);
    else props.onOpenFile(item.hit.path);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/24 p-4 pt-[14vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <div
        role="dialog"
        aria-label={mode === "search" ? "Search in files" : "Command palette"}
        className="flex max-h-[60vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-popover shadow-2xl shadow-black/15"
      >
        <div className="flex items-center gap-2 border-b border-border px-4">
          {mode === "search" ? (
            <TextSearchIcon className="size-4 text-muted-foreground" />
          ) : (
            <SearchIcon className="size-4 text-muted-foreground" />
          )}
          <input
            autoFocus
            className="h-12 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
            placeholder={mode === "search" ? "Search text in every file…" : "Go to a file or run a command…"}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelected(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") props.onClose();
              else if (event.key === "ArrowDown") {
                event.preventDefault();
                setSelected(Math.min(clamped + 1, items.length - 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setSelected(Math.max(clamped - 1, 0));
              } else if (event.key === "Enter") {
                event.preventDefault();
                choose(items[clamped]);
              } else if (event.key === "Tab") {
                event.preventDefault();
                setMode(mode === "search" ? "go" : "search");
              }
            }}
            aria-label="Query"
          />
          <Kbd>Tab</Kbd>
          <span className="text-[11px] text-muted-foreground">{mode === "search" ? "files" : "search text"}</span>
        </div>
        <ul ref={listRef} className="min-h-0 flex-1 overflow-y-auto p-1.5" role="listbox">
          {items.map((item, index) => (
            <li
              key={index}
              data-index={index}
              role="option"
              aria-selected={index === clamped}
              className={cn(
                "flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground",
                index === clamped && "bg-accent",
              )}
              onMouseMove={() => setSelected(index)}
              onClick={() => choose(item)}
            >
              {item.kind === "command" ? (
                <>
                  {item.command.icon}
                  <span className="flex-1">{item.command.label}</span>
                  {item.command.shortcut ? <Kbd>{item.command.shortcut}</Kbd> : null}
                </>
              ) : item.kind === "file" ? (
                <>
                  <FileTextIcon />
                  <span className="truncate">{nameOf(item.path)}</span>
                  <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{item.path}</span>
                </>
              ) : (
                <>
                  <FileTextIcon />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs text-muted-foreground">
                      {item.hit.path}
                      {item.hit.line ? `:${item.hit.line}` : ""}
                    </span>
                    {item.hit.line ? (
                      <span className="block truncate text-[13px]">
                        {item.hit.before}
                        <mark className="rounded bg-primary/20 text-foreground">{item.hit.match}</mark>
                        {item.hit.after}
                      </span>
                    ) : null}
                  </span>
                </>
              )}
              {index === clamped ? <CornerDownLeftIcon /> : null}
            </li>
          ))}
          {items.length === 0 ? (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">
              {mode === "search"
                ? query.trim()
                  ? progress && progress.searched === progress.total
                    ? "No matches."
                    : "Searching…"
                  : "Type to search every text file in this workspace."
                : "No matches."}
            </li>
          ) : null}
        </ul>
        {mode === "search" && progress ? (
          <div className="border-t border-border px-4 py-1.5 text-[11px] text-muted-foreground">
            Searched {progress.searched} of {progress.total} files
            {files.some((path) => !["markdown", "text"].includes(fileKindOf(path))) ? " (text files only)" : ""}
          </div>
        ) : null}
      </div>
    </div>
  );
}
