import {
  ExternalLinkIcon,
  LanguagesIcon,
  PencilLineIcon,
  WandSparklesIcon,
  CheckIcon,
  EllipsisIcon,
  HistoryIcon,
  LinkIcon,
  EyeIcon,
  InfoIcon,
  GitCompareIcon,
  BookOpenIcon,
  SparklesIcon,
  MenuIcon,
  CodeIcon,
  FileTextIcon,
  PenSquareIcon,
  PresentationIcon,
  SlidersHorizontalIcon,
  PrinterIcon,
  RotateCcwIcon,
  TableIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { fileKindOf, isTextKind, mimeTypeOf, parentOf, resolveLink } from "../lib/paths";
import { richMarkdownUnsupportedReason } from "../lib/richMarkdownSupport";
import { readStorage, useWorkspace, writeStorage } from "../lib/store";
import type { FileVersion } from "../lib/types";
import { ChangesView, CHANGES_TAB } from "./ChangesView";
import { agentPrompts, LANGUAGE_CODES, relativeTime, useMinuteTick, useLastChange } from "../lib/documentInfo";
import { showPanelTab, usePanel } from "../lib/events";
import { useAgent } from "../lib/agentStore";
import { AccessPill } from "./InfoTab";
import { useMenu, type MenuItem } from "./Menu";
import { usePendingSuggestion, useSuggestions } from "../lib/suggestions";
import { Reader, useWorkspaceHref, useWorkspaceImages } from "./Reader";
import { expandWikiLinks } from "../lib/links";
import { renderMarkdown } from "../lib/markdown";
import { isListItem, isWholeBlock, markedSuggestion, suggestionParts } from "../lib/suggestionDiff";
import { TabBar } from "./TabBar";
import { RichMarkdownEditor } from "./RichMarkdownEditor";
import { FilePreview, HtmlPreview } from "./viewers/FileViewers";
import { DelimitedView } from "./viewers/OfficeViewers";
import { Present } from "./Present";
import { displayName, readingOrder } from "../lib/documents";
import { printArticle } from "../lib/print";
import { joinFrontMatter, splitFrontMatter } from "../lib/frontMatter";
import { relativeHref } from "../lib/links";
import { PropertiesPanel } from "./PropertiesPanel";
import { CompareDialog } from "./CompareDialog";
import { ProposalsList, ProposalView } from "./ProposalsView";
import { HOME_TAB, isSpecialTab, proposalNumberOf, PROPOSALS_TAB } from "../lib/specialTabs";
import { HomeView } from "./HomeView";
import { Button, cn, EmptyState } from "./ui";

/** The file's current text (uncommitted edit, else the source's), loading it on first use. */
function useFileText(path: string) {
  const readFile = useWorkspace((state) => state.readFile);
  const text = useWorkspace((state) => {
    const change = state.changes[path];
    if (change) return change.content;
    return state.base[path]?.text;
  });
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setError(null);
    // Images, PDFs and media load through FilePreview; reading them as text would fail.
    if (!isTextKind(fileKindOf(path))) return;
    readFile(path).catch((cause: unknown) => setError((cause as Error).message));
  }, [path, readFile]);
  return { text, error };
}

function SourceEditor(props: { readonly text: string; readonly onChange: (text: string) => void }) {
  return (
    <textarea
      className="block h-full min-h-0 w-full flex-1 resize-none bg-background px-8 py-6 font-mono text-[13px] leading-relaxed outline-none"
      spellCheck={false}
      value={props.text}
      onChange={(event) => props.onChange(event.target.value)}
      aria-label="Source"
    />
  );
}

/** Versions of a file, to read, compare and restore. Embedded in the agent column's History tab, or as a side panel. */
export function HistoryPanel(props: { readonly path: string; readonly onClose: () => void; readonly embedded?: boolean }) {
  const source = useWorkspace((state) => state.source);
  const writeFile = useWorkspace((state) => state.writeFile);
  const [versions, setVersions] = useState<FileVersion[] | null>(null);
  const [selected, setSelected] = useState<{ ref: string; text: string } | null>(null);
  const [comparing, setComparing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setVersions(null);
    source
      ?.history(props.path)
      .then(setVersions)
      .catch((cause: unknown) => setError((cause as Error).message));
  }, [source, props.path]);
  const open = (ref: string) => {
    source
      ?.readTextAt(props.path, ref)
      .then((text) => setSelected({ ref, text }))
      .catch((cause: unknown) => setError((cause as Error).message));
  };
  return (
    <aside
      className={cn("flex flex-col", props.embedded ? "min-h-0 flex-1" : "w-80 shrink-0 border-l border-border bg-sidebar")}
      aria-label="Version history"
    >
      {props.embedded ? null : (
        <div className="flex h-10 items-center justify-between px-3">
          <span className="text-sm font-medium">History</span>
          <Button size="icon" aria-label="Close history" onClick={props.onClose}>
            <XIcon />
          </Button>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error ? <p className="p-3 text-xs text-removed">{error}</p> : null}
        {versions === null && !error ? <p className="p-3 text-xs text-muted-foreground">Loading…</p> : null}
        {versions?.length === 0 ? (
          <p className="p-3 text-xs text-muted-foreground">No published versions yet.</p>
        ) : null}
        <ul>
          {versions?.map((version) => (
            <li key={version.ref}>
              <button
                type="button"
                className={cn(
                  "mx-2 my-0.5 w-[calc(100%-1rem)] cursor-pointer rounded-md border border-transparent px-2.5 py-2 text-left transition-colors hover:bg-accent",
                  selected?.ref === version.ref && "border-border bg-sidebar-row-selected shadow-xs/5",
                )}
                onClick={() => open(version.ref)}
              >
                <div className="truncate text-[13px]">{version.message || "(no message)"}</div>
                <div className="text-[11px] text-muted-foreground">
                  {version.author} · {new Date(version.date).toLocaleString()}
                </div>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {versions && versions.length > 0 ? (
        <div className="border-t border-border p-2">
          <Button variant="muted" size="sm" className="w-full" onClick={() => setComparing(selected?.ref ?? versions[Math.min(1, versions.length - 1)]!.ref)}>
            <GitCompareIcon />
            {selected ? "Compare this version…" : "Compare versions…"}
          </Button>
        </div>
      ) : null}
      {comparing && versions ? <CompareDialog path={props.path} versions={versions} from={comparing} onClose={() => setComparing(null)} /> : null}
      {selected ? (
        <div className="flex max-h-[45%] flex-col border-t border-border">
          <pre className="min-h-0 flex-1 overflow-auto p-3 font-mono text-[11px] whitespace-pre-wrap">
            {selected.text}
          </pre>
          <div className="border-t border-border p-2">
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => void writeFile(props.path, selected.text)}
            >
              <RotateCcwIcon />
              Restore this version
            </Button>
          </div>
        </div>
      ) : null}
    </aside>
  );
}

/** The strip under the tabs: where the document is, plus the view's own controls. */
function Breadcrumb(props: { readonly path: string | null; readonly children?: ReactNode }) {
  const active = useWorkspace((state) => state.active);
  const replaceTab = useWorkspace((state) => state.replaceTab);
  const segments = props.path ? props.path.split("/") : [];
  return (
    <div className="flex h-10 shrink-0 items-center gap-1 px-4">
      <nav className="flex min-w-0 flex-1 items-center gap-1 text-xs" aria-label="Breadcrumb">
        <button
          type="button"
          className="cursor-pointer truncate text-muted-foreground hover:text-foreground hover:underline"
          onClick={() => useWorkspace.setState({ activePath: null })}
        >
          {active.github ? active.github.repo : active.label}
        </button>
        {segments.map((segment, index) => (
          <span key={index} className="flex min-w-0 items-center gap-1">
            <span className="text-muted-foreground/60">/</span>
            {index === segments.length - 1 ? (
              <span className="truncate text-foreground">{segment}</span>
            ) : (
              <button
                type="button"
                className="cursor-pointer truncate text-muted-foreground hover:text-foreground hover:underline"
                onClick={() => replaceTab(segments.slice(0, index + 1).join("/"))}
              >
                {segment}
              </button>
            )}
          </span>
        ))}
      </nav>
      {props.children}
    </div>
  );
}

/** Who last changed the document and whether it is published, under the folder it lives in. */
function DocStatus(props: { readonly path: string }) {
  const change = useWorkspace((state) => state.changes[props.path]);
  const tree = useWorkspace((state) => state.tree);
  const isFile = tree.some((entry) => entry.path === props.path && entry.kind === "file");
  const lastChange = useLastChange(isFile && !change ? props.path : null);
  // Re-render each minute so "2 min ago" stays true.
  useMinuteTick();
  if (change) {
    const when = change.editedAt ? `, ${relativeTime(new Date(change.editedAt).toISOString())}` : "";
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate">{change.baseSha === undefined ? `Created by you${when}` : change.content === null ? `Deleted by you${when}` : `Edited by you${when}`}</span>
        <span aria-hidden>·</span>
        <span className="flex shrink-0 items-center gap-1.5 font-medium text-warning">
          <span className="size-1.5 rounded-full bg-warning" />
          Not published yet
        </span>
      </span>
    );
  }
  if (!lastChange) return <span className="truncate">{lastChange === null ? "Not published yet" : " "}</span>;
  return (
    <span className="truncate" title={new Date(lastChange.date).toLocaleString()}>
      Updated by {lastChange.author}, {relativeTime(lastChange.date)}
    </span>
  );
}

function DocHeader(props: { readonly path: string; readonly children?: ReactNode }) {
  const active = useWorkspace((state) => state.active);
  const access = useWorkspace((state) => state.access);
  const replaceTab = useWorkspace((state) => state.replaceTab);
  const folder = parentOf(props.path);
  return (
    <div className="flex shrink-0 items-center gap-3 px-10 pt-4 pb-3 @max-2xl:gap-2 @max-2xl:px-4 @max-md:flex-wrap">
      <div className="min-w-0 flex-1 text-[13px] leading-5 text-muted-foreground @max-md:basis-full">
        <span className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            className="min-w-0 cursor-pointer truncate text-left hover:text-foreground hover:underline"
            onClick={() => (folder ? replaceTab(folder) : useWorkspace.setState({ activePath: null }))}
            title={folder || "Workspace home"}
          >
            {folder ? displayName(folder) : active.github ? active.github.repo : active.label}
          </button>
          {access === "read" ? <AccessPill className="h-5 px-2" /> : null}
        </span>
        <DocStatus path={props.path} />
      </div>
      <div className="flex shrink-0 items-center gap-2">{props.children}</div>
    </div>
  );
}

/** Edit or Read, for the whole workspace. */
function ViewSwitch() {
  const view = useWorkspace((state) => state.view);
  const access = useWorkspace((state) => state.access);
  const setView = useWorkspace((state) => state.setView);
  return (
    <div className="flex h-9 items-center rounded-lg bg-accent p-0.5" role="radiogroup" aria-label="Mode">
      {(["edit", "read"] as const).map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={view === option}
          className={cn(
            "h-full cursor-pointer rounded-md px-3.5 text-[13.5px] font-medium transition-colors @max-md:px-2.5",
            view === option ? "bg-card text-foreground shadow-xs/5" : "text-muted-foreground hover:text-foreground",
          )}
          onClick={() => setView(option)}
        >
          {option === "edit" ? (access === "propose" ? "Suggest" : "Edit") : "Read"}
        </button>
      ))}
    </div>
  );
}

function CopyLinkButton(props: { readonly path: string; readonly onCopyLink: (path: string) => void }) {
  const github = useWorkspace((state) => state.active.github);
  const [copied, setCopied] = useState(false);
  if (!github) return null;
  return (
    <Button
      size="md"
      variant="outline"
      className="h-9 @max-3xl:w-9 @max-3xl:px-0"
      aria-label="Copy link"
      title="Copy link"
      onClick={() => {
        props.onCopyLink(props.path);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <CheckIcon /> : <LinkIcon />}
      <span className="@max-3xl:hidden">{copied ? "Copied" : "Copy link"}</span>
    </Button>
  );
}

function MoreButton(props: { readonly items: ReadonlyArray<MenuItem | null> }) {
  const menu = useMenu({ alignRight: true });
  return (
    <>
      <Button size="icon" variant="outline" className="size-9" aria-label="More actions" title="More actions" onClick={menu.open}>
        <EllipsisIcon />
      </Button>
      {menu.render(props.items, 260)}
    </>
  );
}

/** What the document area passes down to each header. */
interface HeaderActions {
  readonly onCopyLink: (path: string) => void;
}

/** Joins non-empty groups of menu items with separators between them. */
const menuGroups = (...groups: ReadonlyArray<ReadonlyArray<MenuItem>>): Array<MenuItem | null> =>
  groups.filter((group) => group.length > 0).flatMap((group, index) => (index === 0 ? [...group] : [null, ...group]));

/** The ··· menu groups every document shares: ask the agent, and history and GitHub links. */
function useSharedMenu(path: string) {
  const access = useWorkspace((state) => state.access);
  const source = useWorkspace((state) => state.source);
  const kind = fileKindOf(path);
  const ask = (prompt: string) => {
    showPanelTab("agent");
    useAgent.getState().ask(prompt);
  };
  const agent: MenuItem[] =
    kind === "markdown"
      ? [
          { label: "Summarise", icon: <SparklesIcon />, run: () => ask(agentPrompts.summarise(path)) },
          ...(access !== "read" ? [{ label: "Improve writing", icon: <WandSparklesIcon />, run: () => ask(agentPrompts.improve(path)) }] : []),
          {
            label: "Translate…",
            icon: <LanguagesIcon />,
            run: () => undefined,
            submenu: Object.keys(LANGUAGE_CODES).map((language) => ({
              label: language,
              run: () => ask(agentPrompts.translate(path, language, access !== "read")),
            })),
          },
        ]
      : [];
  const open = (url: string) => window.open(url, "_blank", "noopener,noreferrer");
  const links: MenuItem[] = [
    { label: "Version history", icon: <HistoryIcon />, run: () => showPanelTab("history") },
    ...(access === "read" && source?.githubUrl && (kind === "markdown" || kind === "text")
      ? [{ label: "Suggest an edit on GitHub", icon: <PencilLineIcon />, external: true, run: () => open(source.githubUrl!(path, "edit")) }]
      : []),
    ...(source?.githubUrl ? [{ label: "Open on GitHub", icon: <ExternalLinkIcon />, external: true, run: () => open(source.githubUrl!(path, "blob")) }] : []),
  ];
  return { agent, links };
}

/** A strip under the document while the agent's edits to it wait to be accepted or rejected. */
function SuggestionsBar(props: { readonly path: string }) {
  const pending = usePendingSuggestion(props.path);
  if (!pending) return null;
  return (
    <div className="shrink-0 border-t border-border bg-background px-10 py-3 @max-2xl:px-3" role="status">
      <div className="mx-auto flex w-full max-w-3xl items-center gap-3 text-[13.5px]">
        <SparklesIcon className="size-4 shrink-0 text-primary" />
        <span className="min-w-0 flex-1 truncate">
          <span className="font-semibold">
            {pending.hunks} {pending.hunks === 1 ? "suggestion" : "suggestions"} from the agent
          </span>
          <span className="text-muted-foreground @max-2xl:hidden"> · shown in green and red</span>
        </span>
        <Button size="sm" variant="outline" className="h-8" onClick={() => void useSuggestions.getState().reject(props.path)}>
          Reject all
        </Button>
        <Button size="sm" variant="solid" className="h-8" onClick={() => useSuggestions.getState().accept(props.path)}>
          Accept all
        </Button>
      </div>
    </div>
  );
}

/**
 * The document with the agent's suggestions in it: added words in green, removed ones struck
 * through in red. Each suggestion can be kept or undone on its own; the bar below does all.
 * Editing resumes once every suggestion is decided.
 */
function SuggestionReview(props: { readonly path: string; readonly before: string | null; readonly current: string }) {
  const source = useWorkspace((state) => state.source);
  const tree = useWorkspace((state) => state.tree);
  const replaceTab = useWorkspace((state) => state.replaceTab);
  const href = useWorkspaceHref();
  const articleRef = useRef<HTMLElement>(null);
  const parts = useMemo(() => suggestionParts(props.before ?? "", props.current), [props.before, props.current]);
  const documents = readingOrder(tree);
  const render = (markdown: string) =>
    renderMarkdown(expandWikiLinks(markdown, props.path, documents), {
      path: props.path,
      linkHref: href,
      imageUrl: (path) => source?.rawUrl?.(path) ?? null,
    }).html;
  useWorkspaceImages(articleRef, props.current + (props.before ?? ""));
  const html = (markdown: string, className?: string) => (
    // renderMarkdown sanitizes (DOMPurify); <ins> and <del> are allowed through.
    <div className={className} dangerouslySetInnerHTML={{ __html: render(markdown) }} />
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <article
        ref={articleRef}
        className="doc suggestion-review mx-auto w-full max-w-3xl px-8 pt-8 pb-16 @max-2xl:px-4"
        aria-label="Document with suggestions"
        onClick={(event) => {
          const link = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[data-workspace-path]");
          if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
          event.preventDefault();
          replaceTab(link.dataset.workspacePath!);
        }}
      >
        {parts.map((part, position) =>
          part.kind === "same" ? (
            <div key={`same-${position}`} className={cn(isListItem(part.text) && "list-unit")}>
              {html(part.text)}
            </div>
          ) : (
            <div
              key={`change-${part.index}`}
              className={cn(
                "group relative -mx-3 rounded-lg px-3 transition-colors hover:bg-accent/60 focus-within:bg-accent/60",
                (isListItem(part.after) || (!part.after.trim() && isListItem(part.before))) && "list-unit",
              )}
            >
              {isWholeBlock(part.before) || isWholeBlock(part.after) ? (
                <>
                  {part.before.trim() ? html(part.before, "suggestion-removed") : null}
                  {part.after.trim() ? html(part.after, "suggestion-added") : null}
                </>
              ) : (
                html(markedSuggestion(part.before, part.after))
              )}
              <div className="absolute top-1 right-1 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                <Button
                  size="xs"
                  variant="outline"
                  aria-label="Reject this suggestion"
                  title="Reject this suggestion"
                  onClick={() => void useSuggestions.getState().rejectOne(props.path, part.index)}
                >
                  <XIcon />
                  Reject
                </Button>
                <Button
                  size="xs"
                  variant="solid"
                  aria-label="Accept this suggestion"
                  title="Accept this suggestion"
                  onClick={() => useSuggestions.getState().acceptOne(props.path, part.index)}
                >
                  <CheckIcon />
                  Accept
                </Button>
              </div>
            </div>
          ),
        )}
      </article>
    </div>
  );
}

/** What the rich editor needs from the workspace: documents to link to, and image loading and saving. */
function useEditorSupport(path: string) {
  const tree = useWorkspace((state) => state.tree);
  const source = useWorkspace((state) => state.source);
  const writeBinary = useWorkspace((state) => state.writeBinary);
  const documents = readingOrder(tree);
  const resolveImage = async (src: string) => {
    const target = resolveLink(path, src);
    if (!target) return null;
    const { changes } = useWorkspace.getState();
    const change = changes[target];
    if (change?.encoding === "base64" && change.content) return `data:${mimeTypeOf(target)};base64,${change.content}`;
    return source?.rawUrl?.(target) ?? (await source?.readBlobUrl(target).catch(() => null)) ?? null;
  };
  const uploadImage = async (file: File) => {
    if (file.size > 4 * 1024 * 1024) {
      window.alert(`${file.name || "This image"} is larger than 4 MB. Make it smaller, or add it with git directly.`);
      return null;
    }
    const { changes, tree: entries } = useWorkspace.getState();
    const taken = new Set([...entries.map((entry) => entry.path), ...Object.keys(changes)]);
    const extension = (file.type.split("/")[1] ?? "png").replace("jpeg", "jpg").replace("svg+xml", "svg");
    // Screenshots arrive as "image.png"; give them a dated name instead.
    const base = !file.name || /^image\.\w+$/.test(file.name)
      ? `pasted-${new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-")}`
      : file.name.replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "-");
    const folder = parentOf(path) ? `${parentOf(path)}/images` : "images";
    let target = `${folder}/${base}.${extension}`;
    for (let n = 2; taken.has(target); n++) target = `${folder}/${base}-${n}.${extension}`;
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = "";
    for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    writeBinary(target, btoa(binary));
    return relativeHref(path, target);
  };
  return { documents, resolveImage, uploadImage };
}

function FileView(props: { readonly path: string; readonly actions: HeaderActions }) {
  const writeFile = useWorkspace((state) => state.writeFile);
  const autoFocus = useWorkspace((state) => state.focusPath === props.path);
  const { text, error } = useFileText(props.path);
  const kind = fileKindOf(props.path);
  const [mode, setMode] = useState<"rich" | "source">("rich");
  const [htmlPreview, setHtmlPreview] = useState(false);
  const [csvSource, setCsvSource] = useState(false);
  const isText = isTextKind(kind);
  // Front matter is edited as properties; the editor gets the body.
  const split = kind === "markdown" && typeof text === "string" ? splitFrontMatter(text) : null;
  const [addingProperties, setAddingProperties] = useState(false);
  const unsupported = split ? richMarkdownUnsupportedReason(split.body) : null;
  const showRich = kind === "markdown" && mode === "rich" && unsupported === null;
  const onChange = (next: string) => void writeFile(props.path, next);
  const editorSupport = useEditorSupport(props.path);
  const pending = usePendingSuggestion(props.path);
  const shared = useSharedMenu(props.path);

  return (
    <div className="flex min-h-0 flex-1">
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <DocHeader path={props.path}>
          <ViewSwitch />
          <CopyLinkButton path={props.path} onCopyLink={props.actions.onCopyLink} />
          <MoreButton
            items={menuGroups(
              [
                ...(kind === "markdown"
                  ? [
                      {
                        label: mode === "rich" && unsupported === null ? "Edit as Markdown" : "Edit as document",
                        icon: mode === "rich" && unsupported === null ? <CodeIcon /> : <FileTextIcon />,
                        disabled: unsupported !== null,
                        run: () => setMode(mode === "rich" ? "source" : "rich"),
                      },
                      ...(showRich && split?.frontMatter === null && !addingProperties
                        ? [{ label: "Add properties", icon: <SlidersHorizontalIcon />, run: () => setAddingProperties(true) }]
                        : []),
                    ]
                  : []),
                ...(kind === "html"
                  ? [{ label: htmlPreview ? "Show source" : "Show preview", icon: htmlPreview ? <CodeIcon /> : <EyeIcon />, run: () => setHtmlPreview(!htmlPreview) }]
                  : []),
                ...(kind === "csv"
                  ? [{ label: csvSource ? "Show as table" : "Show source", icon: csvSource ? <TableIcon /> : <CodeIcon />, run: () => setCsvSource(!csvSource) }]
                  : []),
              ],
              shared.agent,
              shared.links,
            )}
          />
        </DocHeader>
        {unsupported && kind === "markdown" ? (
          <p className="border-b border-border px-8 py-1.5 text-xs text-muted-foreground">
            This document uses {unsupported}, which the document editor can't keep yet, so it opens as Markdown.
          </p>
        ) : null}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {!isText ? (
            <FilePreview path={props.path} />
          ) : error ? (
            <p className="p-8 text-sm text-removed">{error}</p>
          ) : text === undefined ? (
            <p className="p-8 text-sm text-muted-foreground">Loading…</p>
          ) : text === null ? (
            <p className="p-8 text-sm text-muted-foreground">This file is deleted in your unpublished changes.</p>
          ) : kind === "html" && htmlPreview ? (
            <HtmlPreview path={props.path} text={text} />
          ) : kind === "csv" && !csvSource ? (
            <DelimitedView path={props.path} text={text} onChange={onChange} />
          ) : kind === "markdown" && mode === "rich" && pending && typeof pending.current === "string" ? (
            <SuggestionReview path={props.path} before={pending.before} current={pending.current} />
          ) : showRich && split ? (
            <RichMarkdownEditor
              key={props.path}
              path={props.path}
              contents={split.body}
              onChange={(body) => onChange(joinFrontMatter(split.frontMatter, body))}
              autoFocus={autoFocus}
              {...editorSupport}
              header={
                split.frontMatter !== null || addingProperties ? (
                  <PropertiesPanel
                    frontMatter={split.frontMatter ?? ""}
                    onChange={(frontMatter) => {
                      setAddingProperties(false);
                      onChange(joinFrontMatter(frontMatter, split.body));
                    }}
                  />
                ) : null
              }
            />
          ) : (
            <SourceEditor text={text} onChange={onChange} />
          )}
        </div>
        <SuggestionsBar path={props.path} />
      </div>
    </div>
  );
}

function ReadHtml(props: { readonly path: string }) {
  const { text, error } = useFileText(props.path);
  if (error) return <p className="p-8 text-sm text-removed">{error}</p>;
  if (typeof text !== "string") return <p className="p-8 text-sm text-muted-foreground">Loading…</p>;
  return <HtmlPreview path={props.path} text={text} />;
}

function ReadBody(props: { readonly path: string | null; readonly onSignIn: () => void; readonly actions: HeaderActions }) {
  const access = useWorkspace((state) => state.access);
  const active = useWorkspace((state) => state.active);
  const setView = useWorkspace((state) => state.setView);
  const replaceTab = useWorkspace((state) => state.replaceTab);
  const kind = props.path ? fileKindOf(props.path) : null;
  const [presenting, setPresenting] = useState(false);
  const isMarkdown = kind === "markdown";
  const shared = useSharedMenu(props.path ?? "");
  const isFolder = useWorkspace((state) => props.path !== null && state.tree.some((entry) => entry.path === props.path && entry.kind === "dir"));
  return (
    <div className="flex min-h-0 flex-1">
      {presenting && props.path ? <Present path={props.path} onClose={() => setPresenting(false)} /> : null}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {props.path && !isFolder ? (
          <DocHeader path={props.path}>
          {access === "read" ? (
            active.github ? (
              <Button size="md" variant="solid" className="h-9" onClick={props.onSignIn}>
                <PenSquareIcon />
                Sign in to edit
              </Button>
            ) : null
          ) : (
            <ViewSwitch />
          )}
            <CopyLinkButton path={props.path} onCopyLink={props.actions.onCopyLink} />
            <MoreButton
              items={menuGroups(
                shared.agent,
                isMarkdown
                  ? [
                      { label: "Present", icon: <PresentationIcon />, run: () => setPresenting(true) },
                      {
                        label: "Print or save as PDF",
                        icon: <PrinterIcon />,
                        run: () => printArticle(document.getElementById("reader-article"), displayName(props.path!)),
                      },
                    ]
                  : [],
                shared.links,
              )}
            />
          </DocHeader>
        ) : (
          <Breadcrumb path={props.path}>
          {access === "read" ? (
            active.github ? (
              <Button size="md" variant="solid" className="h-9" onClick={props.onSignIn}>
                <PenSquareIcon />
                Sign in to edit
              </Button>
            ) : null
          ) : (
            <ViewSwitch />
          )}
          </Breadcrumb>
        )}
        {props.path && kind !== null && !isTextKind(kind) ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <FilePreview path={props.path} />
          </div>
        ) : props.path && kind === "html" ? (
          <ReadHtml path={props.path} />
        ) : (
          <Reader key={props.path ?? ""} path={props.path} onOpen={replaceTab} />
        )}
      </div>
    </div>
  );
}

export function DocumentArea(props: {
  readonly onSignIn: () => void;
  readonly onNewDocument: () => void;
  readonly onUpload: () => void;
  readonly onOpenPalette: (mode: "go" | "search") => void;
  readonly onCopyLink: (path: string | null) => void;
  /** On phones the file list and agent are full-screen panels opened from the tab bar. */
  readonly mobile: { readonly onOpenFiles: () => void; readonly onOpenAgent: () => void } | null;
  /** On wider screens, set while the side panel is closed: a button in the tab bar opens it. */
  readonly onShowAgent: (() => void) | null;
  /** Whether the side panel is showing, so the Info button hides while Info is on screen. */
  readonly panelOpen: boolean;
}) {
  const view = useWorkspace((state) => state.view);
  const access = useWorkspace((state) => state.access);
  const activePath = useWorkspace((state) => state.activePath);
  const tree = useWorkspace((state) => state.tree);
  const panelTab = usePanel((state) => state.tab);
  const infoShowing = props.panelOpen && (panelTab ?? (access === "read" ? "info" : "agent")) === "info";
  const showInfo = !isSpecialTab(activePath) && !infoShowing ? () => showPanelTab("info") : null;
  const editable = view === "edit" && access !== "read";
  const isDir = (path: string) => tree.some((entry) => entry.path === path && entry.kind === "dir");
  const headerActions: HeaderActions = { onCopyLink: props.onCopyLink };

  return (
    <main className="@container relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <TabBar
        editable={editable}
        onNewDocument={props.onNewDocument}
        onOpenPalette={props.onOpenPalette}
        onCopyLink={(path) => props.onCopyLink(path)}
        onShowInfo={showInfo}
        leading={
          props.mobile ? (
            <Button size="icon" variant="muted" aria-label="Files" onClick={props.mobile.onOpenFiles}>
              <MenuIcon />
            </Button>
          ) : null
        }
        trailing={
          <>
          {props.mobile ? (
            <Button size="icon" variant="muted" aria-label="Agent" onClick={props.mobile.onOpenAgent}>
              <SparklesIcon />
            </Button>
          ) : null}
          {props.onShowAgent ? (
            <Button size="icon" variant="muted" aria-label="Show agent" title="Show agent" onClick={props.onShowAgent}>
              <SparklesIcon />
            </Button>
          ) : null}
          </>
        }
      />
      <div className="flex min-h-0 flex-1 flex-col">
        {activePath === null || activePath === HOME_TAB ? (
          <HomeView onUpload={props.onUpload} onNewDocument={props.onNewDocument} />
        ) : activePath === CHANGES_TAB ? (
          <ChangesView />
        ) : activePath === PROPOSALS_TAB ? (
          <ProposalsList />
        ) : proposalNumberOf(activePath) !== null ? (
          <ProposalView key={activePath} number={proposalNumberOf(activePath)!} />
        ) : view === "read" || (activePath !== null && isDir(activePath)) ? (
          <ReadBody path={activePath} onSignIn={props.onSignIn} actions={headerActions} />
        ) : (
          <FileView key={activePath} path={activePath} actions={headerActions} />
        )}
      </div>
    </main>
  );
}
