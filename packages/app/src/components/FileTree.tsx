import { PencilIcon, Trash2Icon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { displayName, documentEntries, isListedInDocuments } from "../lib/documents";
import { documentCategoryOf, fileLogoUrl, folderLogoUrl } from "../lib/fileIcons";
import { DocumentIcon } from "./FileIcon";
import { fileKindOf, nameOf } from "../lib/paths";
import type { FileChange, TreeEntry } from "../lib/types";
import { cn } from "./ui";

interface Node {
  readonly entry: TreeEntry;
  readonly children: Node[];
}

const README = /^(readme|index)\.(md|markdown|mdx)$/i;

/** How the sidebar orders a folder's contents. */
export type TreeOrder = "folders-last" | "folders-first" | "mixed";

export const TREE_ORDERS: ReadonlyArray<{ id: TreeOrder; label: string }> = [
  { id: "folders-last", label: "Files first, then folders" },
  { id: "folders-first", label: "Folders first, then files" },
  { id: "mixed", label: "Name only (A–Z)" },
];

/**
 * Nests the entries and orders each folder: files and folders by name, with folders before or
 * after the files (or mixed in). In the Documents view a folder's README always comes first.
 */
function buildTree(entries: ReadonlyArray<TreeEntry>, documentsOnly: boolean, order: TreeOrder): Node[] {
  const nodes = new Map<string, Node>();
  const roots: Node[] = [];
  const sorted = [...entries].sort((a, b) => a.path.localeCompare(b.path));
  for (const entry of sorted) nodes.set(entry.path, { entry, children: [] });
  for (const node of nodes.values()) {
    const slash = node.entry.path.lastIndexOf("/");
    const parent = slash < 0 ? undefined : nodes.get(node.entry.path.slice(0, slash));
    (parent ? parent.children : roots).push(node);
  }
  const label = (node: Node) => (documentsOnly ? displayName(node.entry.path) : nameOf(node.entry.path));
  const sortList = (list: Node[]) => {
    list.sort((a, b) => {
      if (documentsOnly && README.test(nameOf(a.entry.path)) !== README.test(nameOf(b.entry.path))) {
        return README.test(nameOf(a.entry.path)) ? -1 : 1;
      }
      if (order !== "mixed" && a.entry.kind !== b.entry.kind) {
        return (a.entry.kind === "dir") === (order === "folders-first") ? -1 : 1;
      }
      return label(a).localeCompare(label(b), undefined, { numeric: true, sensitivity: "base" });
    });
    for (const node of list) sortList(node.children);
    return list;
  };
  return sortList(roots);
}

/** The small disclosure triangle beside a folder. */
function Disclosure(props: { readonly open: boolean }) {
  return (
    <svg viewBox="0 0 8 8" className={cn("size-2! text-muted-foreground/70 transition-transform", props.open && "rotate-90")} aria-hidden>
      <path d="M2.5 1.25 6 4 2.5 6.75Z" fill="currentColor" />
    </svg>
  );
}

/** Files tab: the file type's logo (PHP, TypeScript, Docker...). */
function Logo(props: { readonly src: string }) {
  return <img src={props.src} alt="" aria-hidden draggable={false} className="size-4 shrink-0" />;
}

export function FileTree(props: {
  readonly entries: ReadonlyArray<TreeEntry>;
  readonly changes: Readonly<Record<string, FileChange>>;
  readonly activePath: string | null;
  /** Rename and delete show only where the visitor can edit. */
  readonly editable: boolean;
  /** Show only documents, by their reader-friendly names. */
  readonly documentsOnly?: boolean;
  readonly order: TreeOrder;
  readonly onOpen: (path: string) => void;
  readonly onRename: (path: string) => void;
  readonly onDelete: (path: string) => void;
}) {
  // Small workspaces start fully open; large repositories start with folders closed.
  const startOpen = props.entries.length <= 80;
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  // Folders above the open document are open too, so the tree shows where you are.
  const isOpen = (path: string) =>
    toggled.has(path) !== startOpen || (props.activePath?.startsWith(`${path}/`) === true && !toggled.has(path));
  const changedFolders = new Set<string>();
  for (const path of Object.keys(props.changes)) {
    const segments = path.split("/");
    for (let i = 1; i < segments.length; i++) changedFolders.add(segments.slice(0, i).join("/"));
  }
  const toggle = (path: string) => {
    const next = new Set(toggled);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    setToggled(next);
  };

  const render = (nodes: ReadonlyArray<Node>, depth: number): ReactNode =>
    nodes.map(({ entry, children }) => {
      const isDir = entry.kind === "dir";
      const open = isDir && isOpen(entry.path);
      const change = props.changes[entry.path];
      const marker = change ? (change.baseSha === undefined ? "A" : "M") : null;
      return (
        <li key={entry.path}>
          <div
            className={cn(
              "group flex h-8 items-center gap-2 rounded-lg border border-transparent pr-2 text-[13.5px] text-foreground/90 transition-colors hover:bg-accent [&_svg]:size-3.5 [&_svg]:shrink-0",
              props.activePath === entry.path &&
                "border-border bg-card font-medium text-foreground shadow-xs/5 hover:bg-card",
            )}
            style={{ paddingLeft: 8 + depth * 16 }}
          >
            <button
              type="button"
              className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
              onClick={() => (isDir ? toggle(entry.path) : props.onOpen(entry.path))}
              title={entry.path}
            >
              <span className="flex w-2 shrink-0 justify-center">{isDir ? <Disclosure open={open} /> : null}</span>
              {props.documentsOnly ? (
                <DocumentIcon name={isDir ? (open ? "folder-open" : "folder") : documentCategoryOf(entry.path)} />
              ) : (
                <Logo src={isDir ? folderLogoUrl(open) : fileLogoUrl(entry.path)} />
              )}
              <span className="truncate">{props.documentsOnly ? displayName(entry.path) : nameOf(entry.path)}</span>
              {isDir && !open && changedFolders.has(entry.path) ? (
                <span className="ml-auto size-1.5 rounded-full bg-primary" aria-label="Contains changes" />
              ) : null}
            </button>
            {marker ? (
              <span
                className={cn("mr-1 size-1.5 shrink-0 rounded-full bg-primary", props.editable && "group-hover:hidden")}
                role="img"
                aria-label={marker === "A" ? "New, not published" : "Edited, not published"}
                title={marker === "A" ? "New, not published yet" : "Edited, not published yet"}
              />
            ) : null}
            {!isDir && props.editable ? (
              <span className="hidden items-center group-hover:flex">
                <button
                  type="button"
                  className="cursor-pointer rounded p-1 text-muted-foreground hover:text-foreground"
                  aria-label={`Rename ${nameOf(entry.path)}`}
                  onClick={() => props.onRename(entry.path)}
                >
                  <PencilIcon />
                </button>
                <button
                  type="button"
                  className="cursor-pointer rounded p-1 text-muted-foreground hover:text-removed"
                  aria-label={`Delete ${nameOf(entry.path)}`}
                  onClick={() => props.onDelete(entry.path)}
                >
                  <Trash2Icon />
                </button>
              </span>
            ) : null}
          </div>
          {open && children.length > 0 ? <ul>{render(children, depth + 1)}</ul> : null}
        </li>
      );
    });

  return <ul className="px-2 py-1.5">{render(buildTree(props.documentsOnly ? documentEntries(props.entries, isListedInDocuments) : props.entries, props.documentsOnly === true, props.order), 0)}</ul>;
}
