import { ArrowLeftIcon, ArrowRightIcon, FileTextIcon, FolderIcon } from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent } from "react";

import { renderMarkdown } from "../lib/markdown";
import { extensionOf, fileKindOf, nameOf, parentOf } from "../lib/paths";
import { displayName, neighbours, readingOrder } from "../lib/documents";
import { splitFrontMatter } from "../lib/frontMatter";
import { expandWikiLinks } from "../lib/links";
import { PropertiesSummary } from "./PropertiesPanel";
import { highlight, languageForExtension } from "../lib/highlight";
import { drawMermaid } from "../lib/mermaid";
import { DelimitedView } from "./viewers/OfficeViewers";
import { repoUrl } from "../lib/router";
import { useWorkspace } from "../lib/store";
import { cn, EmptyState } from "./ui";

const README = /^readme(\.(md|markdown|txt))?$/i;

/** The folder's README, if it has one. */
export function readmeIn(tree: ReadonlyArray<{ path: string; kind: string }>, folder: string) {
  return (
    tree.find((entry) => entry.kind === "file" && parentOf(entry.path) === folder && README.test(nameOf(entry.path)))
      ?.path ?? null
  );
}

/** Builds the in-app href for a workspace path; GitHub workspaces use shareable /gh/ URLs. */
export function useWorkspaceHref() {
  const active = useWorkspace((state) => state.active);
  const source = useWorkspace((state) => state.source);
  const tree = useWorkspace((state) => state.tree);
  return (path: string, hash = "") => {
    if (!active.github) return `#${path}${hash}`;
    const isDir = tree.some((entry) => entry.path === path && entry.kind === "dir");
    return `${repoUrl({
      owner: active.github.owner,
      repo: active.github.repo,
      ref: source?.ref() || active.github.branch || "HEAD",
      path,
      view: isDir ? "tree" : "blob",
    })}${hash}`;
  };
}

/** A plain text or code file, highlighted when its language is known. */
function CodeView(props: { readonly path: string; readonly text: string }) {
  const language = languageForExtension(extensionOf(props.path));
  const highlighted = language ? highlight(props.text, language) : null;
  return (
    <pre className="mx-auto w-full max-w-5xl px-8 py-10 font-mono text-[13px] whitespace-pre-wrap">
      {highlighted === null ? (
        props.text
      ) : (
        // highlight.js escapes the source text.
        <code className="hljs" dangerouslySetInnerHTML={{ __html: highlighted }} />
      )}
    </pre>
  );
}

/** Previous and next documents in reading order, like a book. */
function PageLinks(props: { readonly path: string; readonly onOpen: (path: string) => void }) {
  const tree = useWorkspace((state) => state.tree);
  const href = useWorkspaceHref();
  const { previous, next } = neighbours(tree, props.path);
  if (!previous && !next) return null;
  const link = (path: string, direction: "previous" | "next") => (
    <a
      href={href(path, "")}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        props.onOpen(path);
      }}
      className={cn(
        "group flex min-w-0 flex-1 flex-col gap-0.5 rounded-xl border border-border px-4 py-3 transition-colors hover:border-primary/40 hover:bg-accent/50",
        direction === "next" && "items-end text-right",
      )}
    >
      <span className="flex items-center gap-1 text-xs text-muted-foreground [&_svg]:size-3.5">
        {direction === "previous" ? <ArrowLeftIcon /> : null}
        {direction === "previous" ? "Previous" : "Next"}
        {direction === "next" ? <ArrowRightIcon /> : null}
      </span>
      <span className="max-w-full truncate text-sm font-medium group-hover:text-primary">{displayName(path)}</span>
    </a>
  );
  return (
    <nav aria-label="Pages" className="mt-14 flex gap-3 border-t border-border pt-6 print:hidden">
      {previous ? link(previous, "previous") : <span className="flex-1" />}
      {next ? link(next, "next") : <span className="flex-1" />}
    </nav>
  );
}

/** Loads workspace images in rendered Markdown (private repositories need an authenticated fetch). */
export function useWorkspaceImages(ref: { readonly current: HTMLElement | null }, html: string) {
  const source = useWorkspace((state) => state.source);
  useEffect(() => {
    const created: string[] = [];
    let cancelled = false;
    for (const image of ref.current?.querySelectorAll<HTMLImageElement>("img[data-workspace-path]") ?? []) {
      const path = image.dataset.workspacePath!;
      source
        ?.readBlobUrl(path)
        .then((url) => {
          created.push(url);
          if (!cancelled) image.src = url;
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
      for (const url of created) URL.revokeObjectURL(url);
    };
  }, [html, source]);

}

function MarkdownArticle(props: { readonly path: string; readonly text: string; readonly onOpen: (path: string) => void; readonly embedded?: boolean }) {
  const source = useWorkspace((state) => state.source);
  const href = useWorkspaceHref();
  const ref = useRef<HTMLElement>(null);
  const tree = useWorkspace((state) => state.tree);
  const { frontMatter, body } = splitFrontMatter(props.text);
  const { html } = renderMarkdown(expandWikiLinks(body, props.path, readingOrder(tree)), {
    path: props.path,
    linkHref: href,
    imageUrl: (path) => source?.rawUrl?.(path) ?? null,
  });

  useWorkspaceImages(ref, html);

  // Mermaid diagrams draw after the text, from the library loaded on first use.
  useEffect(() => drawMermaid(ref.current), [html]);

  const onClick = (event: MouseEvent) => {
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[data-workspace-path]");
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    props.onOpen(link.dataset.workspacePath!);
  };

  return (
    <div className={props.embedded ? "w-full max-w-[760px] pt-6" : "mx-auto w-full max-w-3xl px-5 py-8 sm:px-8 sm:py-10"}>
      {frontMatter ? <PropertiesSummary frontMatter={frontMatter} /> : null}
      <article
        ref={ref}
        id="reader-article"
        className="doc min-w-0 flex-1"
        onClick={onClick}
        // Sanitized by renderMarkdown (DOMPurify).
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <PageLinks path={props.path} onOpen={props.onOpen} />
    </div>
  );
}

function FolderListing(props: { readonly folder: string; readonly onOpen: (path: string) => void }) {
  const tree = useWorkspace((state) => state.tree);
  const entries = tree
    .filter((entry) => parentOf(entry.path) === props.folder)
    .sort((a, b) => (a.kind === b.kind ? a.path.localeCompare(b.path) : a.kind === "dir" ? -1 : 1));
  return (
    <div className="mx-auto w-full max-w-3xl px-8 pt-10">
      <ul className="overflow-hidden rounded-xl border border-border bg-card shadow-xs/5">
        {entries.map((entry) => (
          <li key={entry.path} className="border-b border-border last:border-b-0">
            <button
              type="button"
              className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2.5 text-left text-sm hover:bg-accent [&_svg]:size-4 [&_svg]:text-muted-foreground"
              onClick={() => props.onOpen(entry.path)}
            >
              {entry.kind === "dir" ? <FolderIcon /> : <FileTextIcon />}
              {nameOf(entry.path)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The reader: a document rendered for reading, or a folder with its README. `path` null is the
 * repository's home.
 */
/**
 * Reads a file, or a folder's README. `embedded` drops the reader's own scrolling and centred
 * column, for a README shown inside another page (Home, for visitors who are only reading).
 */
export function Reader(props: { readonly path: string | null; readonly onOpen: (path: string) => void; readonly embedded?: boolean }) {
  const tree = useWorkspace((state) => state.tree);
  const treeStatus = useWorkspace((state) => state.treeStatus);
  const readFile = useWorkspace((state) => state.readFile);
  const changeText = useWorkspace((state) => {
    const path = props.path;
    return path ? state.changes[path]?.content : undefined;
  });
  const isDir = props.path === null || tree.some((entry) => entry.path === props.path && entry.kind === "dir");
  const folder = isDir ? (props.path ?? "") : null;
  const docPath = isDir ? readmeIn(tree, folder ?? "") : props.path;
  const [state, setState] = useState<{ path: string; text: string } | { path: string; error: string } | null>(null);

  useEffect(() => {
    if (!docPath || treeStatus !== "ready") return;
    if (!["markdown", "text", "csv"].includes(fileKindOf(docPath))) return;
    let cancelled = false;
    readFile(docPath)
      .then((text) => !cancelled && setState({ path: docPath, text }))
      .catch((error: unknown) => !cancelled && setState({ path: docPath, error: (error as Error).message }));
    return () => {
      cancelled = true;
    };
  }, [docPath, readFile, treeStatus, changeText]);

  const note = props.embedded ? "pt-6 text-sm" : "p-10 text-sm";
  if (treeStatus === "loading" && tree.length === 0) {
    return <p className={cn(note, "text-muted-foreground")}>Loading…</p>;
  }

  const current = state && docPath && state.path === docPath ? state : null;
  return (
    <div className={props.embedded ? "flex min-w-0 flex-col" : "flex min-h-0 flex-1 flex-col overflow-y-auto"} data-reader>
      {folder !== null && props.path !== null ? <FolderListing folder={folder} onOpen={props.onOpen} /> : null}
      {docPath && fileKindOf(docPath) === "markdown" ? (
        current && "text" in current ? (
          <MarkdownArticle path={docPath} text={current.text} onOpen={props.onOpen} embedded={props.embedded} />
        ) : current && "error" in current ? (
          <p className={cn(note, "text-removed")}>{current.error}</p>
        ) : (
          <p className={cn(note, "text-muted-foreground")}>Loading…</p>
        )
      ) : docPath && fileKindOf(docPath) === "csv" && current && "text" in current ? (
        <DelimitedView path={docPath} text={current.text} />
      ) : docPath && fileKindOf(docPath) === "text" && current && "text" in current ? (
        <CodeView path={docPath} text={current.text} />
      ) : !docPath && props.path === null && props.embedded ? (
        <p className={cn(note, "text-muted-foreground")}>This workspace has no Read me yet.</p>
      ) : !docPath && props.path === null ? (
        <EmptyState icon={<FileTextIcon />} title="No README">
          This repository has no README. Pick a file on the left.
        </EmptyState>
      ) : null}
    </div>
  );
}
