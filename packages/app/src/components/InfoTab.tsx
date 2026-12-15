import { InfoIcon, LinkIcon, LockIcon, PencilIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { parseDelimited } from "../lib/csv";
import { displayName } from "../lib/documents";
import { outlineOf, relativeTime, useBacklinks, useLastChange, useMinuteTick, wordCount } from "../lib/documentInfo";
import { documentCategoryOf } from "../lib/fileIcons";
import { extensionOf, fileKindOf, mimeTypeOf, nameOf, parentOf } from "../lib/paths";
import { useWorkspace } from "../lib/store";
import { DocumentIcon, FileKindIcon } from "./FileIcon";
import { cn, EmptyState } from "./ui";

/** The file open in the document area, if it is a file (not a folder or a special tab). */
export function useOpenFile() {
  return useWorkspace((state) => {
    const path = state.activePath;
    if (!path || path.startsWith(":")) return null;
    return state.tree.some((entry) => entry.path === path && entry.kind === "file") || state.changes[path] ? path : null;
  });
}

/** The file's text if it is a text file: the unpublished edit, else the loaded copy. */
function useText(path: string) {
  return useWorkspace((state) => {
    const change = state.changes[path];
    if (change) return change.encoding === "base64" ? undefined : (change.content ?? undefined);
    return state.base[path]?.text;
  });
}

/** The file's bytes, for facts only a parser can tell (PDF pages, image size, workbook rows). */
async function fileBlob(path: string): Promise<Blob | null> {
  const { changes, source } = useWorkspace.getState();
  const change = changes[path];
  if (change?.encoding === "base64" && change.content) {
    return new Blob([Uint8Array.from(atob(change.content), (char) => char.charCodeAt(0))], { type: mimeTypeOf(path) });
  }
  if (!source) return null;
  const url = await source.readBlobUrl(path);
  try {
    return await (await fetch(url)).blob();
  } finally {
    if (url.startsWith("blob:")) URL.revokeObjectURL(url);
  }
}

type Fact = { readonly label: string; readonly value: string };

/** Rows that depend on the kind of file: pages, pixels, rows and columns. */
function useFileFacts(path: string): Fact[] | null {
  const kind = fileKindOf(path);
  const text = useText(path);
  const [facts, setFacts] = useState<{ path: string; facts: Fact[] } | null>(null);
  const binary = kind === "pdf" || kind === "image" || kind === "excel";
  useEffect(() => {
    if (!binary) return;
    let cancelled = false;
    void (async () => {
      try {
        const blob = await fileBlob(path);
        if (!blob) return;
        let found: Fact[] = [];
        if (kind === "pdf") {
          const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist");
          if (!GlobalWorkerOptions.workerSrc) {
            GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
          }
          const task = getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
          const pdf = await task.promise;
          found = [{ label: "Pages", value: pdf.numPages.toLocaleString() }];
          void task.destroy();
        } else if (kind === "image") {
          const url = URL.createObjectURL(blob);
          const size = await new Promise<{ width: number; height: number }>((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
            image.onerror = () => reject(new Error("unreadable"));
            image.src = url;
          }).finally(() => URL.revokeObjectURL(url));
          if (size.width > 0) found = [{ label: "Size", value: `${size.width.toLocaleString()} × ${size.height.toLocaleString()} px` }];
        } else if (kind === "excel") {
          const { default: readXlsxFile } = await import("read-excel-file/browser");
          const sheets = await readXlsxFile(blob);
          const rows = sheets[0]?.data ?? [];
          found = [
            { label: "Rows", value: Math.max(0, rows.length - 1).toLocaleString() },
            { label: "Columns", value: Math.max(0, ...rows.map((row) => row.length)).toLocaleString() },
            ...(sheets.length > 1 ? [{ label: "Sheets", value: sheets.length.toLocaleString() }] : []),
          ];
        }
        if (!cancelled) setFacts({ path, facts: found });
      } catch {
        if (!cancelled) setFacts({ path, facts: [] });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [path, binary, kind]);

  if (kind === "markdown" || kind === "text") {
    if (typeof text !== "string") return null;
    const { words, minutes } = wordCount(text);
    return [{ label: "Length", value: `${words.toLocaleString()} words · ${minutes} min read` }];
  }
  if (kind === "csv") {
    if (typeof text !== "string") return null;
    const rows = parseDelimited(text, extensionOf(path) === "tsv" ? "\t" : ",").filter((row) => row.some((cell) => cell.trim()));
    return [
      { label: "Rows", value: Math.max(0, rows.length - 1).toLocaleString() },
      { label: "Columns", value: Math.max(0, ...rows.map((row) => row.length)).toLocaleString() },
    ];
  }
  if (binary) return facts?.path === path ? facts.facts : null;
  return [];
}

const initialsOf = (name: string) => {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words.length > 1 ? (words.at(-1)?.[0] ?? "") : (words[0]?.[1] ?? ""))).toUpperCase() || "?";
};

function DetailRow(props: { readonly label: string; readonly children: ReactNode; readonly title?: string }) {
  return (
    <div className="flex min-h-10 items-center gap-3 border-b border-border py-2 text-[13.5px] last:border-b-0">
      <span className="w-24 shrink-0 text-muted-foreground">{props.label}</span>
      <span className="flex min-w-0 flex-1 items-center gap-2" title={props.title}>
        {props.children}
      </span>
    </div>
  );
}

function Block(props: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="flex flex-col">
      <h3 className="mb-2 text-[13px] font-medium text-muted-foreground">{props.title}</h3>
      {props.children}
    </section>
  );
}

export function AccessPill(props: { readonly className?: string }) {
  const access = useWorkspace((state) => state.access);
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-accent px-2.5 text-xs font-medium text-foreground/80 [&_svg]:size-3",
        props.className,
      )}
    >
      {access === "read" ? <LockIcon /> : <PencilIcon />}
      {access === "write" ? "You can edit" : access === "propose" ? "You can suggest changes" : "Read only"}
    </span>
  );
}

/** Scrolls to a heading in the reader (by id) or the editor (by its text). */
function headingElement(heading: { id: string; text: string }) {
  return (
    document.getElementById(heading.id) ??
    [...document.querySelectorAll<HTMLElement>(".ProseMirror h1, .ProseMirror h2, .ProseMirror h3, .ProseMirror h4")].find(
      (element) => element.textContent?.trim() === heading.text.trim(),
    ) ??
    null
  );
}

/** The heading whose section is at the top of the document view as it scrolls. */
function useActiveHeading(headings: ReadonlyArray<{ id: string; text: string }>) {
  const [active, setActive] = useState<string | null>(null);
  const key = headings.map((heading) => heading.id).join("\n");
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      let current: string | null = headings[0]?.id ?? null;
      for (const heading of headings) {
        const element = headingElement(heading);
        if (element && element.getBoundingClientRect().top <= 200) current = heading.id;
      }
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    document.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("scroll", onScroll, true);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [key]);
  return active;
}

function Outline(props: { readonly text: string }) {
  const headings = outlineOf(props.text).filter((heading) => heading.depth >= 2 && heading.depth <= 3);
  const active = useActiveHeading(headings);
  if (headings.length === 0) return null;
  return (
    <Block title="On this page">
      <nav className="flex flex-col gap-0.5" aria-label="On this page">
        {headings.map((heading) => (
          <button
            key={heading.id}
            type="button"
            aria-current={active === heading.id ? "location" : undefined}
            className={cn(
              "relative block h-9 w-full shrink-0 cursor-pointer truncate rounded-lg pr-3 text-left text-[13.5px] transition-colors",
              heading.depth === 3 ? "pl-7" : "pl-4",
              active === heading.id
                ? "bg-accent font-medium text-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-foreground"
                : "text-foreground/75 hover:bg-accent/60 hover:text-foreground",
            )}
            onClick={() => headingElement(heading)?.scrollIntoView({ behavior: "smooth", block: "start" })}
          >
            {heading.text}
          </button>
        ))}
      </nav>
    </Block>
  );
}

function LinkedFrom(props: { readonly path: string }) {
  const openTab = useWorkspace((state) => state.openTab);
  const backlinks = useBacklinks(props.path);
  if (!backlinks.manual && !(backlinks.links && backlinks.links.length > 0)) return null;
  const row = "flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 text-left text-[13.5px] text-foreground/85 hover:bg-accent";
  return (
    <Block title="Linked from">
      {backlinks.manual ? (
        <button type="button" className={row} onClick={backlinks.search}>
          <LinkIcon className="size-4 text-muted-foreground" />
          <span className="flex-1 truncate">Find pages that link here</span>
        </button>
      ) : (
        backlinks.links!.map((link) => (
          <button key={link} type="button" className={row} title={link} onClick={() => openTab(link)}>
            <FileKindIcon path={link} />
            <span className="flex-1 truncate">{displayName(link)}</span>
          </button>
        ))
      )}
    </Block>
  );
}

/** The side panel's Info tab: what this file is, who changed it, what links here, and its outline. */
export function InfoTab(props: { readonly onOpenSettings: () => void }) {
  const path = useOpenFile();
  if (!path) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <EmptyState icon={<InfoIcon />} title="No document open">
          Open a document to see its details.
        </EmptyState>
      </div>
    );
  }
  return <FileInfo key={path} path={path} />;
}

function FileInfo(props: { readonly path: string }) {
  const { path } = props;
  const github = useWorkspace((state) => state.active.github);
  const editedAt = useWorkspace((state) => state.changes[path]?.editedAt);
  useMinuteTick();
  const text = useText(path);
  const lastChange = useLastChange(path);
  const facts = useFileFacts(path);
  const folder = parentOf(path);
  const kind = fileKindOf(path);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto p-5">
      <header className="flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/8">
          <DocumentIcon name={documentCategoryOf(path)} className="size-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-semibold tracking-tight">{nameOf(path)}</span>
          <span className="block truncate text-[13px] text-muted-foreground">
            {folder || (github ? `${github.owner}/${github.repo}` : "Workspace home")}
          </span>
        </span>
      </header>

      <Block title="Details">
        <div className="flex flex-col">
          <DetailRow label="Updated" title={lastChange ? new Date(lastChange.date).toLocaleString() : undefined}>
            {lastChange ? relativeTime(lastChange.date) : lastChange === undefined ? <span className="text-muted-foreground">Loading…</span> : "Not published yet"}
          </DetailRow>
          {editedAt ? (
            // The same edit time as the document header's "Edited by you, …", so the two agree.
            <DetailRow label="Your edits" title={new Date(editedAt).toLocaleString()}>
              <span className="truncate">
                {relativeTime(new Date(editedAt).toISOString())} · <span className="font-medium text-warning">not published</span>
              </span>
            </DetailRow>
          ) : null}
          {lastChange ? (
            <DetailRow label="By" title={lastChange.message}>
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-foreground text-[10px] font-semibold text-background">
                {initialsOf(lastChange.author)}
              </span>
              <span className="truncate">{lastChange.author}</span>
            </DetailRow>
          ) : null}
          {facts === null ? (
            kind === "markdown" || kind === "text" || kind === "csv" || kind === "pdf" || kind === "image" || kind === "excel" ? (
              <DetailRow label={kind === "pdf" ? "Pages" : kind === "image" ? "Size" : kind === "markdown" || kind === "text" ? "Length" : "Rows"}>
                <span className="text-muted-foreground">Loading…</span>
              </DetailRow>
            ) : null
          ) : (
            facts.map((fact) => (
              <DetailRow key={fact.label} label={fact.label}>
                {fact.value}
              </DetailRow>
            ))
          )}
          <DetailRow label="Access">
            <AccessPill />
          </DetailRow>
        </div>
      </Block>

      {kind === "markdown" ? <LinkedFrom path={path} /> : null}
      {kind === "markdown" && typeof text === "string" ? <Outline text={text} /> : null}
    </div>
  );
}
