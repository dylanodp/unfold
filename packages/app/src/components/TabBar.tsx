import {
  FilePlusIcon,
  HouseIcon,
  GitCompareIcon,
  GitPullRequestIcon,
  PlusIcon,
  SearchIcon,
  TextSearchIcon,
  XIcon,
  InfoIcon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { fileKindOf, nameOf } from "../lib/paths";
import { useWorkspace } from "../lib/store";
import { CHANGES_TAB } from "./ChangesView";
import { HOME_TAB, isSpecialTab, proposalNumberOf, PROPOSALS_TAB } from "../lib/specialTabs";
import { cn, ColumnHeader } from "./ui";
import { Menu } from "./Menu";
import { DocumentIcon, FileKindIcon } from "./FileIcon";
import { displayName, isListedInDocuments } from "../lib/documents";

function tabIcon(path: string, isDir: boolean): ReactNode {
  if (path === CHANGES_TAB) return <GitCompareIcon className="text-muted-foreground" />;
  if (isSpecialTab(path)) return <GitPullRequestIcon className="text-muted-foreground" />;
  if (isDir) return <DocumentIcon name="folder" />;
  return <FileKindIcon path={path} />;
}

/** Open documents as pill tabs: reorder by drag, middle-click to close. */
export function TabBar(props: {
  readonly editable: boolean;
  readonly onNewDocument: () => void;
  readonly onOpenPalette: (mode: "go" | "search") => void;
  readonly onCopyLink: (path: string) => void;
  /** Set while the side panel's Info tab is not showing, so it can be opened from the menus. */
  readonly onShowInfo: (() => void) | null;
  readonly leading?: ReactNode;
  readonly trailing?: ReactNode;
}) {
  const tabs = useWorkspace((state) => state.tabs);
  const activePath = useWorkspace((state) => state.activePath);
  const tree = useWorkspace((state) => state.tree);
  const changes = useWorkspace((state) => state.changes);
  const openTab = useWorkspace((state) => state.openTab);
  const closeTab = useWorkspace((state) => state.closeTab);
  const closeOtherTabs = useWorkspace((state) => state.closeOtherTabs);
  const closeTabsToRight = useWorkspace((state) => state.closeTabsToRight);
  const moveTab = useWorkspace((state) => state.moveTab);
  const setView = useWorkspace((state) => state.setView);
  const [menu, setMenu] = useState<{ x: number; y: number; path: string | null } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const changeCount = Object.keys(changes).length;
  const homeActive = activePath === null || activePath === HOME_TAB;
  const hasProposals = useWorkspace((state) => state.source?.proposals !== undefined);
  const isDir = (path: string) => tree.some((entry) => entry.path === path && entry.kind === "dir");

  return (
    <ColumnHeader className="items-end gap-1 px-2 pb-0">
      {props.leading ? <div className="mb-1.5 flex items-center self-end">{props.leading}</div> : null}
      <div className="flex min-w-0 flex-1 items-end gap-0.5 self-stretch overflow-x-auto pt-2 [scrollbar-width:none]" role="tablist">
        {/* Home: always first, docked; it cannot be closed, dragged or replaced. */}
        <div
          role="tab"
          aria-selected={homeActive}
          aria-label="Home"
          title="Home"
          onClick={() => openTab(HOME_TAB)}
          className={cn(
            "relative -mb-px flex h-10 w-12 shrink-0 cursor-pointer items-center justify-center rounded-t-lg border border-b-0 transition-colors select-none [&_svg]:size-4",
            homeActive ? "border-border bg-background text-foreground" : "border-transparent text-muted-foreground hover:bg-accent/70 hover:text-foreground",
          )}
        >
          <HouseIcon />
        </div>
        <span className="mx-1 mb-2.5 h-5 w-px shrink-0 self-end bg-border" aria-hidden />
        {tabs.map((tab, index) => {
          const active = tab === activePath;
          const duplicate = tabs.some((other) => other !== tab && nameOf(other) === nameOf(tab)) || (isListedInDocuments(tab) && tabs.some((other) => other !== tab && isListedInDocuments(other) && displayName(other) === displayName(tab)));
          const folder = tab.includes("/") ? nameOf(tab.slice(0, tab.lastIndexOf("/"))) : "";
          const proposal = proposalNumberOf(tab);
          const label = tab === CHANGES_TAB ? "Changes" : tab === PROPOSALS_TAB ? "Proposals" : proposal !== null ? `Proposal #${proposal}` : isListedInDocuments(tab) ? displayName(tab) : nameOf(tab);
          return (
            <div
              key={tab}
              role="tab"
              aria-selected={active}
              title={tab === CHANGES_TAB ? "Unpublished changes" : isSpecialTab(tab) ? label : tab}
              draggable
              onDragStart={(event) => {
                setDragging(tab);
                event.dataTransfer.effectAllowed = "move";
              }}
              onDragEnd={() => setDragging(null)}
              onDragOver={(event) => {
                if (!dragging || dragging === tab) return;
                event.preventDefault();
                moveTab(dragging, index);
              }}
              onMouseDown={(event) => {
                if (event.button === 1) {
                  event.preventDefault();
                  closeTab(tab);
                }
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                setMenu({ x: event.clientX, y: event.clientY, path: tab });
              }}
              onClick={() => openTab(tab)}
              className={cn(
                "group relative -mb-px flex h-10 max-w-60 shrink-0 cursor-pointer items-center gap-2 rounded-t-lg border border-b-0 pr-1.5 pl-3 text-[13.5px] transition-colors select-none [&_svg]:size-3.5 [&_svg]:shrink-0",
                active
                  ? "border-border bg-background font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:bg-accent/70 hover:text-foreground",
                dragging === tab && "opacity-50",
              )}
            >
              {tabIcon(tab, isDir(tab))}
              <span className="min-w-0 truncate">
                {label}
                {duplicate && !isSpecialTab(tab) ? (
                  <span className="ml-1 text-muted-foreground">{folder || "root"}</span>
                ) : null}
              </span>
              {tab === CHANGES_TAB && changeCount > 0 ? (
                <span className="rounded-full bg-primary/12 px-1.5 text-[10px] font-semibold text-primary">{changeCount}</span>
              ) : null}
              {changes[tab] ? <span className="size-1.5 shrink-0 rounded-full bg-primary group-hover:hidden" aria-label="Edited" /> : null}
              <button
                type="button"
                aria-label={`Close ${label}`}
                className={cn(
                  "cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-3",
                  active ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                  changes[tab] && "hidden group-hover:block",
                )}
                onClick={(event) => {
                  event.stopPropagation();
                  closeTab(tab);
                }}
              >
                <XIcon />
              </button>
            </div>
          );
        })}
        <button
          type="button"
          aria-label="Open"
          title="Open a file, search, or start a document"
          className="mb-1.5 flex size-7 shrink-0 cursor-pointer items-center justify-center self-end rounded-md text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-4"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            setMenu({ x: rect.left, y: rect.bottom + 4, path: null });
          }}
        >
          <PlusIcon />
        </button>
      </div>
      <div className="mb-1.5 flex items-center gap-1 self-end">{props.trailing}</div>
      {menu ? (
        <Menu
          at={menu}
          onClose={() => setMenu(null)}
          items={
            menu.path
              ? [
                  { label: "Close", run: () => closeTab(menu.path!) },
                  { label: "Close other tabs", run: () => closeOtherTabs(menu.path!) },
                  { label: "Close tabs to the right", run: () => closeTabsToRight(menu.path!) },
                  ...(!isSpecialTab(menu.path) ? [null, { label: "Copy link", run: () => props.onCopyLink(menu.path!) }] : []),
                  ...(props.onShowInfo && menu.path === activePath ? [{ label: "Show info", run: props.onShowInfo }] : []),
                ]
              : [
                  { label: "Open a file…", icon: <SearchIcon />, run: () => props.onOpenPalette("go") },
                  { label: "Search in files…", icon: <TextSearchIcon />, run: () => props.onOpenPalette("search") },
                  ...(hasProposals ? [{ label: "Proposals", icon: <GitPullRequestIcon />, run: () => openTab(PROPOSALS_TAB) }] : []),
                  ...(props.onShowInfo ? [{ label: "Show info", icon: <InfoIcon />, run: props.onShowInfo }] : []),
                  ...(props.editable
                    ? [
                        null,
                        { label: "New document", icon: <FilePlusIcon />, run: props.onNewDocument },
                        {
                          label: "Review changes",
                          icon: <GitCompareIcon />,
                          run: () => {
                            setView("edit");
                            openTab(CHANGES_TAB);
                          },
                        },
                      ]
                    : []),
                ]
          }
        />
      ) : null}
    </ColumnHeader>
  );
}
