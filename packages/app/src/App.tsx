import {
  AppWindowIcon,
  BookmarkPlusIcon,
  SparklesIcon,
  ChevronsUpDownIcon,
  FilePlusIcon,
  GitBranchIcon,
  GitCommitHorizontalIcon,
  GitPullRequestIcon,
  LogOutIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
  SettingsIcon,
  TextSearchIcon,
  UploadIcon,
  XIcon,
  InfoIcon,
  HouseIcon,
  ArrowDownAZIcon,
  LogInIcon,
  UserIcon,
  CheckIcon,
  ExternalLinkIcon,
  LockIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { AgentPanel } from "./components/AgentPanel";
import { CHANGES_TAB } from "./components/ChangesView";
import { HOME_TAB, isSpecialTab, PROPOSALS_TAB } from "./lib/specialTabs";
import { CommandPalette, type PaletteCommand } from "./components/CommandPalette";
import { AddWorkspaceDialog, NameDialog, SettingsDialog } from "./components/Dialogs";
import { DocumentArea } from "./components/DocumentArea";
import { FileTree, TREE_ORDERS, type TreeOrder } from "./components/FileTree";
import { Button, cn, ColumnHeader, Kbd } from "./components/ui";
import { useMenu, type MenuItem } from "./components/Menu";
import { isDocument } from "./lib/documents";
import { showPanelTab, usePanel } from "./lib/events";
import { useOpenProposalCount } from "./lib/documentInfo";
import { useAgent } from "./lib/agentStore";
import { completeSignIn, signInWithGitHub, useAuth } from "./lib/auth";
import { normalizePath } from "./lib/paths";
import { navigate, repoUrl, routeTab, useRoute } from "./lib/router";
import { effectiveTree, githubWorkspaceId, readStorage, useWorkspace, writeStorage } from "./lib/store";
import type { WorkspaceConfig } from "./lib/types";
import unfoldMarkOnDark from "./assets/brand/unfold-mark-on-dark.svg";
import unfoldMark from "./assets/brand/unfold-mark.svg";

type DialogState =
  | { kind: "settings" }
  | { kind: "add-workspace" }
  | { kind: "new-file"; folder: string }
  | { kind: "rename"; path: string }
  | { kind: "palette"; mode: "go" | "search" }
  | null;

const LAYOUT_KEY = "unfold:layout:v2";
interface Layout {
  sidebarWidth: number;
  agentWidth: number;
  sidebarOpen: boolean;
  agentOpen: boolean;
}
// Most visitors read; the agent opens when someone asks for it.
const DEFAULT_LAYOUT: Layout = { sidebarWidth: 272, agentWidth: 400, sidebarOpen: true, agentOpen: false };
/** Uploads are kept in the browser until committed, so they have to fit its storage. */
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const mod = isMac ? "⌘" : "Ctrl+";

function GitHubMark() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

/** Unfold's mark, in the version for the current theme. */
function BrandMark() {
  return (
    <span className="flex size-5 shrink-0" aria-hidden>
      <img src={unfoldMark} alt="" draggable={false} className="theme-light-only size-full" />
      <img src={unfoldMarkOnDark} alt="" draggable={false} className="theme-dark-only size-full" />
    </span>
  );
}

/**
 * Drag handle for a column edge. The width is worked out from where the drag started, and the drag
 * ends on release, cancel or lost capture, so a missed pointerup can never leave the column
 * following the pointer around.
 */
function ResizeHandle(props: {
  readonly side: "left" | "right";
  readonly width: number;
  readonly min: number;
  readonly max: number;
  readonly onResize: (width: number) => void;
  readonly onDone: () => void;
}) {
  const drag = useRef<{ x: number; width: number; pointerId: number } | null>(null);
  const end = () => {
    if (!drag.current) return;
    drag.current = null;
    document.body.style.removeProperty("cursor");
    document.body.style.removeProperty("user-select");
    props.onDone();
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      className={cn(
        "group absolute inset-y-0 z-20 w-1.5 cursor-col-resize touch-none",
        props.side === "right" ? "-right-0.75" : "-left-0.75",
      )}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, width: props.width, pointerId: event.pointerId };
        document.body.style.cursor = "col-resize";
        document.body.style.userSelect = "none";
      }}
      onPointerMove={(event) => {
        const current = drag.current;
        if (!current || event.pointerId !== current.pointerId) return;
        if (event.buttons === 0) return end();
        const delta = event.clientX - current.x;
        const width = current.width + (props.side === "right" ? delta : -delta);
        props.onResize(Math.min(props.max, Math.max(props.min, width)));
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-transparent transition-colors group-hover:bg-ring/50" />
    </div>
  );
}

const CHIP =
  "inline-flex h-7 items-center gap-1.5 rounded-full bg-accent px-2.5 text-xs font-medium text-foreground/80 [&_svg]:size-3.5 [&_svg]:text-muted-foreground";
const MENU_ROW =
  "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13.5px] hover:bg-accent [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground";

function WorkspaceSwitcher(props: { readonly onAdd: () => void }) {
  const workspaces = useWorkspace((state) => state.workspaces);
  const active = useWorkspace((state) => state.active);
  const activate = useWorkspace((state) => state.activate);
  const removeWorkspace = useWorkspace((state) => state.removeWorkspace);
  const saveActiveWorkspace = useWorkspace((state) => state.saveActiveWorkspace);
  const branch = useWorkspace((state) => state.source?.ref() || state.active.github?.branch || "");
  const source = useWorkspace((state) => state.source);
  const access = useWorkspace((state) => state.access);
  const openProposals = useOpenProposalCount();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const saved = workspaces.some((workspace) => workspace.id === active.id);
  return (
    <div className="relative min-w-0 flex-1">
      <button
        type="button"
        className="flex h-12 w-full cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-card px-2.5 text-left text-sm font-medium shadow-xs/5 transition-colors hover:bg-accent [&_svg]:size-4 [&_svg]:shrink-0"
        onClick={() => setOpen(!open)}
        onPointerDown={(event) => event.stopPropagation()}
        aria-expanded={open}
        aria-label="Switch workspace"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-[13px] font-semibold text-primary uppercase">
          {active.label.slice(0, 1)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-semibold">{active.label}</span>
          <span className="block truncate text-xs font-normal text-muted-foreground">
            {active.github ? (branch && branch !== "HEAD" ? `${active.github.owner} · ${branch}` : active.github.owner) : "Sample files in your browser"}
          </span>
        </span>
        <ChevronsUpDownIcon className="text-muted-foreground" />
      </button>
      {open ? (
        <div
          className="absolute top-14 left-0 z-40 w-full overflow-hidden rounded-2xl border border-border bg-popover p-1.5 shadow-xl shadow-black/10"
          role="menu"
          onPointerDown={(event) => event.stopPropagation()}
        >
          <div className="flex flex-wrap gap-1.5 px-2 pt-1.5 pb-2.5">
            {active.github ? (
              <>
                <span className={CHIP}>
                  <GitBranchIcon />
                  {branch && branch !== "HEAD" ? branch : "default branch"}
                </span>
              </>
            ) : (
              <span className={cn(CHIP, "max-w-full")}>
                <AppWindowIcon />
                <span className="truncate">In this tab only</span>
              </span>
            )}
            <span className={CHIP}>
              {access === "read" ? <LockIcon /> : <PencilIcon />}
              {access === "write" ? "You can edit" : access === "propose" ? "You can suggest changes" : "Read only"}
            </span>
          </div>
          {source?.proposals || source?.githubUrl ? (
            <div className="border-t border-border py-1">
              {source?.proposals ? (
                <button
                  type="button"
                  role="menuitem"
                  className={MENU_ROW}
                  onClick={() => {
                    setOpen(false);
                    useWorkspace.getState().openTab(PROPOSALS_TAB);
                  }}
                >
                  <GitPullRequestIcon />
                  <span className="flex-1">Proposals</span>
                  {openProposals ? (
                    <span className="rounded-full bg-primary/12 px-1.5 text-[11px] font-semibold text-primary">{openProposals}</span>
                  ) : null}
                </button>
              ) : null}
              {source?.githubUrl ? (
                <a
                  role="menuitem"
                  className={MENU_ROW}
                  href={source.githubUrl(null, "blob")}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpen(false)}
                >
                  <ExternalLinkIcon />
                  <span className="flex-1">Open on GitHub</span>
                </a>
              ) : null}
            </div>
          ) : null}
          <div className="border-t border-border pt-1">
            <p className="px-2.5 pt-1.5 pb-1 text-xs text-muted-foreground">Switch workspace</p>
            {!saved ? (
              <button
                type="button"
                role="menuitem"
                className={cn(MENU_ROW, "text-primary")}
                onClick={() => {
                  saveActiveWorkspace();
                  setOpen(false);
                }}
              >
                <BookmarkPlusIcon />
                <span className="min-w-0 flex-1 truncate" title={`Save ${active.label} to my workspaces`}>Save to my workspaces</span>
              </button>
            ) : null}
            {workspaces.map((workspace) => (
              <div
                key={workspace.id}
                className={cn("group flex items-center rounded-lg hover:bg-accent", workspace.id === active.id && "bg-accent")}
              >
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={workspace.id === active.id}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 px-2 py-1.5 text-left text-[13.5px]"
                  title={workspace.github ? `${workspace.github.owner}/${workspace.github.repo}${workspace.github.branch ? ` · ${workspace.github.branch}` : ""}` : undefined}
                  onClick={() => {
                    setOpen(false);
                    if (workspace.github) navigate(repoUrl({ ...workspace.github, ref: workspace.github.branch || null }));
                    else {
                      navigate("/");
                      void activate(workspace.id);
                    }
                  }}
                >
                  <span
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold uppercase",
                      workspace.id === active.id ? "bg-primary/10 text-primary" : "bg-accent text-muted-foreground",
                    )}
                  >
                    {workspace.label.slice(0, 1)}
                  </span>
                  <span className={cn("min-w-0 flex-1 truncate", workspace.id === active.id && "font-semibold")}>{workspace.label}</span>
                  {workspace.id === active.id ? <CheckIcon className="text-foreground" /> : null}
                </button>
                {workspace.kind === "github" && workspace.id !== active.id ? (
                  <button
                    type="button"
                    aria-label={`Remove ${workspace.label}`}
                    title={`Remove ${workspace.label} from this list`}
                    className="mr-1 hidden cursor-pointer rounded p-1 text-muted-foreground group-hover:block hover:text-removed [&_svg]:size-3.5"
                    onClick={() => removeWorkspace(workspace.id)}
                  >
                    <XIcon />
                  </button>
                ) : null}
              </div>
            ))}
            <button
              type="button"
              role="menuitem"
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13.5px] hover:bg-accent [&_svg]:size-3.5"
              onClick={() => {
                setOpen(false);
                props.onAdd();
              }}
            >
              <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-dashed border-input text-muted-foreground">
                <PlusIcon />
              </span>
              Open a repository…
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** The sidebar's footer card: how much is waiting to be published, and the way to publish it. */
function ChangesCard(props: {
  readonly count: number;
  readonly documents: number;
  readonly proposing: boolean;
  readonly onReview: () => void;
}) {
  return (
    <div className="mx-2 mb-2 rounded-xl border border-border bg-card p-3 shadow-xs/5">
      <div className="flex items-center gap-2 text-[13px]">
        <span className={cn("size-2 shrink-0 rounded-full", props.count > 0 ? "bg-warning" : "bg-success")} />
        <span className="min-w-0 flex-1 truncate font-medium">
          {props.count === 0
            ? "Everything is published"
            : `${props.count} unpublished ${props.count === 1 ? "change" : "changes"}`}
        </span>
        {props.documents > 0 ? (
          <span className="shrink-0 text-xs text-muted-foreground">
            {props.documents} {props.documents === 1 ? "doc" : "docs"}
          </span>
        ) : null}
      </div>
      {props.count > 0 ? (
        <Button size="md" variant="solid" className="mt-2.5 w-full" onClick={props.onReview}>
          {props.proposing ? "Review & propose" : "Review & publish"}
        </Button>
      ) : null}
    </div>
  );
}

function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words.length > 1 ? (words.at(-1)?.[0] ?? "") : (words[0]?.[1] ?? ""))).toUpperCase();
}

/** For visitors who are not signed in and cannot edit: what they can do by signing in. */
function ReadingCard(props: { readonly onSettings: () => void }) {
  const signInAvailable = useAuth((state) => state.signInAvailable);
  return (
    <div className="mx-2 mb-2 rounded-xl border border-border bg-card p-3.5 shadow-xs/5">
      <p className="flex items-center gap-2 text-[13.5px] font-semibold [&_svg]:size-4 [&_svg]:text-muted-foreground">
        <LockIcon />
        You're reading
      </p>
      <p className="mt-1.5 text-[13px] leading-snug text-muted-foreground">
        Sign in to edit, suggest changes and keep your workspaces.
      </p>
      <Button
        size="md"
        variant="solid"
        className="mt-3 w-full"
        onClick={() => (signInAvailable ? signInWithGitHub() : props.onSettings())}
        title={signInAvailable ? undefined : "Sign-in isn't set up on this site; add a GitHub token in Settings instead"}
      >
        <GitHubMark />
        Sign in with GitHub
      </Button>
    </div>
  );
}

function Account(props: {
  readonly onSettings: () => void;
  readonly sortMenu: { readonly label: string; readonly items: ReadonlyArray<MenuItem> };
}) {
  const user = useAuth((state) => state.user);
  const signInAvailable = useAuth((state) => state.signInAvailable);
  const signOut = useAuth((state) => state.signOut);
  const access = useWorkspace((state) => state.access);
  const menu = useMenu({ above: true, alignRight: true });
  const accessLabel = access === "write" ? "Can edit" : access === "propose" ? "Can suggest" : "Read only";
  const name = user ? user.name || user.login : null;
  return (
    <div className="flex items-center gap-2.5 px-3 pt-1 pb-3">
      {name ? (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground text-[11px] font-semibold text-background" title={`@${user!.login}`}>
          {initialsOf(name)}
        </span>
      ) : (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-dashed border-input text-muted-foreground [&_svg]:size-4">
          <UserIcon />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium">{name ?? "Not signed in"}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {name ? `${accessLabel} · GitHub` : accessLabel}
        </span>
      </span>
      <Button size="icon" variant="muted" aria-label="Settings and sorting" title="Settings" onClick={menu.open}>
        <SettingsIcon />
      </Button>
      {menu.render(
        [
          { label: "Settings…", icon: <SettingsIcon />, run: props.onSettings },
          { label: props.sortMenu.label, icon: <ArrowDownAZIcon />, run: () => undefined, submenu: props.sortMenu.items },
          null,
          user
            ? { label: "Sign out", icon: <LogOutIcon />, run: signOut }
            : {
                label: "Sign in with GitHub",
                icon: <LogInIcon />,
                run: () => (signInAvailable ? signInWithGitHub() : props.onSettings()),
              },
        ],
        240,
      )}
    </div>
  );
}

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const onChange = () => setMatches(list.matches);
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

const DOCUMENTS_ONLY_KEY = "unfold:documents-only:v1";
const TREE_ORDER_KEY = "unfold:tree-order:v1";

export function App() {
  const [dialog, setDialog] = useState<DialogState>(null);
  // Visitors reading a shared repository see its documents; editors see every file.
  const [documentsOnlyChoice, setDocumentsOnlyChoice] = useState<boolean | null>(() => readStorage<boolean | null>(DOCUMENTS_ONLY_KEY, null));
  const setDocumentsOnly = (value: boolean) => {
    setDocumentsOnlyChoice(value);
    writeStorage(DOCUMENTS_ONLY_KEY, value);
  };
  const [layout, setLayoutState] = useState<Layout>(() => ({ ...DEFAULT_LAYOUT, ...readStorage<Partial<Layout>>(LAYOUT_KEY, {}) }));
  const [notice, setNotice] = useState<string | null>(null);
  const [fileDrop, setFileDrop] = useState(false);
  const route = useRoute();
  const active = useWorkspace((state) => state.active);
  const activeId = useWorkspace((state) => state.activeId);
  const activate = useWorkspace((state) => state.activate);
  const openConfig = useWorkspace((state) => state.openConfig);
  const workspaces = useWorkspace((state) => state.workspaces);
  const source = useWorkspace((state) => state.source);
  const tree = useWorkspace((state) => state.tree);
  const changes = useWorkspace((state) => state.changes);
  const treeStatus = useWorkspace((state) => state.treeStatus);
  const treeError = useWorkspace((state) => state.treeError);
  const access = useWorkspace((state) => state.access);
  const user = useAuth((state) => state.user);
  const documentsOnly = documentsOnlyChoice ?? access === "read";
  // Each view keeps its own order: Documents lists files before folders, Files folders first.
  const [treeOrders, setTreeOrders] = useState<Record<"documents" | "files", TreeOrder>>(() => ({
    documents: "folders-last",
    files: "folders-first",
    ...readStorage<Partial<Record<"documents" | "files", TreeOrder>>>(TREE_ORDER_KEY, {}),
  }));
  const treeView = documentsOnly ? "documents" : "files";
  const treeOrder = treeOrders[treeView];
  const sortMenu = {
    label: documentsOnly ? "Sort documents" : "Sort files",
    items: TREE_ORDERS.map((option) => ({
      label: option.label,
      checked: option.id === treeOrder,
      run: () => {
        const next = { ...treeOrders, [treeView]: option.id };
        setTreeOrders(next);
        writeStorage(TREE_ORDER_KEY, next);
      },
    })),
  };
  const view = useWorkspace((state) => state.view);
  const activePath = useWorkspace((state) => state.activePath);
  const openTab = useWorkspace((state) => state.openTab);
  const refreshTree = useWorkspace((state) => state.refreshTree);
  const writeFile = useWorkspace((state) => state.writeFile);
  const writeBinary = useWorkspace((state) => state.writeBinary);
  const deleteFile = useWorkspace((state) => state.deleteFile);
  const moveFile = useWorkspace((state) => state.moveFile);
  const setView = useWorkspace((state) => state.setView);
  const loadConversations = useAgent((state) => state.load);
  const authError = useAuth((state) => state.error);
  const changeCount = Object.keys(changes).length;
  const changedDocuments = Object.keys(changes).filter(isDocument).length;
  const addMenu = useMenu();
  const isMobile = useMediaQuery("(max-width: 767px)");
  const [mobilePanel, setMobilePanel] = useState<"files" | "agent" | null>(null);
  const sidebarShown = isMobile ? mobilePanel === "files" : layout.sidebarOpen;
  const agentShown = isMobile ? mobilePanel === "agent" : layout.agentOpen;
  // Show the side panel on Info, or close it if Info is already showing.
  const toggleInfo = () => {
    const tab = usePanel.getState().tab ?? (access === "read" ? "info" : "agent");
    if (agentShown && tab === "info") toggleAgent();
    else showPanelTab("info");
  };
  // "Ask agent" (editor toolbar): open the agent column if it is closed.
  const panelRequests = usePanel((state) => state.openRequests);
  useEffect(() => {
    if (panelRequests > 0 && !agentShown) toggleAgent();
  }, [panelRequests]);
  const toggleSidebar = () =>
    isMobile ? setMobilePanel(mobilePanel === "files" ? null : "files") : setLayout({ sidebarOpen: !layout.sidebarOpen });
  // A page action asks the agent something: show the agent so the answer is visible.
  const agentRequest = useAgent((state) => state.request);
  useEffect(() => {
    if (!agentRequest) return;
    if (isMobile) setMobilePanel("agent");
    else if (!layout.agentOpen) setLayout({ agentOpen: true });
  }, [agentRequest]);

  const toggleAgent = () =>
    isMobile ? setMobilePanel(mobilePanel === "agent" ? null : "agent") : setLayout({ agentOpen: !layout.agentOpen });
  // On phones the file list is a drawer: picking a document closes it.
  useEffect(() => {
    if (isMobile) setMobilePanel((panel) => (panel === "files" ? null : panel));
  }, [activePath, isMobile]);
  const editable = view === "edit" && access !== "read";

  const setLayout = (next: Partial<Layout>, persist = true) => {
    setLayoutState((current) => {
      const merged = { ...current, ...next };
      if (persist) writeStorage(LAYOUT_KEY, merged);
      return merged;
    });
  };

  // Sign-in returns here first; then the remembered page loads.
  useEffect(() => {
    const result = completeSignIn();
    if (result?.error) setNotice(result.error);
    const auth = useAuth.getState();
    void auth.check();
    void auth.loadUser();
  }, []);

  // The URL decides the workspace and document; the store follows it.
  useEffect(() => {
    if (route.kind === "home") {
      const stored = workspaces.find((workspace) => workspace.id === readStorage<string>("unfold:active-workspace:v1", "demo"));
      if (stored?.github) {
        navigate(repoUrl({ ...stored.github, ref: stored.github.branch || null }), { replace: true });
      } else if (active.github || useWorkspace.getState().treeStatus === "idle") {
        // Every workspace opens on Home.
        void activate(stored?.id ?? "demo").then(() => openTab(HOME_TAB));
      }
      return;
    }
    const github = { owner: route.owner, repo: route.repo, branch: route.ref ?? "" };
    const id = githubWorkspaceId(github);
    const savedConfig = workspaces.find((workspace) => workspace.id === id);
    const sameRepo =
      active.github &&
      active.github.owner.toLowerCase() === route.owner.toLowerCase() &&
      active.github.repo.toLowerCase() === route.repo.toLowerCase() &&
      (!route.ref || route.ref === (source?.ref() || active.github.branch));
    if (!sameRepo) {
      const config: WorkspaceConfig = savedConfig ?? { id, kind: "github", label: route.repo, github };
      if (savedConfig) writeStorage("unfold:active-workspace:v1", savedConfig.id);
      // A workspace's root URL opens Home; a file or folder URL opens that tab.
      void openConfig(config, { view: savedConfig ? "edit" : "read" }).then(() => openTab(routeTab(route)));
    } else if (route.path !== useWorkspace.getState().activePath && !(route.path === null && isSpecialTab(useWorkspace.getState().activePath))) {
      openTab(routeTab(route));
    }
  }, [route]);

  // ...and the URL follows the open document, so every page can be shared.
  useEffect(() => {
    if (!active.github || route.kind !== "repo" || isSpecialTab(activePath)) return;
    const ref = source?.ref() || route.ref;
    const url = repoUrl({
      owner: active.github.owner,
      repo: active.github.repo,
      ref: activePath || route.ref ? ref : null,
      path: activePath,
      view: activePath && tree.some((entry) => entry.path === activePath && entry.kind === "dir") ? "tree" : "blob",
    });
    if (url !== window.location.pathname) navigate(url);
  }, [activePath, active, source, tree]);

  useEffect(() => {
    loadConversations(activeId);
  }, [activeId, loadConversations]);

  const upload = async (folder: string, files: ReadonlyArray<File>) => {
    for (const file of files) {
      if (file.size > MAX_UPLOAD_BYTES) {
        setNotice(`${file.name} is larger than 4 MB. Add it with git directly.`);
        continue;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let index = 0; index < bytes.length; index += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
      }
      const path = normalizePath(folder ? `${folder}/${file.name}` : file.name);
      if (!path) continue;
      writeBinary(path, btoa(binary));
      openTab(path);
    }
  };
  const pickFiles = (folder: string) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept = "image/*,application/pdf";
    input.addEventListener("change", () => void upload(folder, [...(input.files ?? [])]));
    input.click();
  };

  const commands: PaletteCommand[] = [
    { id: "home", label: "Go to Home", icon: <HouseIcon />, run: () => openTab(HOME_TAB) },
    { id: "search", label: "Search text in files", icon: <TextSearchIcon />, shortcut: `${mod}⇧F`, run: () => setDialog({ kind: "palette", mode: "search" }) },
    ...(editable
      ? [
          { id: "new", label: "New document", icon: <FilePlusIcon />, run: () => setDialog({ kind: "new-file", folder: "" }) },
          { id: "upload", label: "Upload images or PDFs", icon: <UploadIcon />, run: () => pickFiles("") },
          { id: "changes", label: "Review changes", icon: <GitCommitHorizontalIcon />, run: () => openTab(CHANGES_TAB) },
          ...(source?.proposals ? [{ id: "proposals", label: "Proposals", icon: <GitPullRequestIcon />, run: () => openTab(PROPOSALS_TAB) }] : []),
          { id: "read", label: "Switch to reading view", icon: <BookmarkPlusIcon />, run: () => setView("read") },
        ]
      : access !== "read"
        ? [{ id: "edit", label: "Switch to editing", icon: <FilePlusIcon />, run: () => setView("edit") }]
        : []),
    { id: "sidebar", label: layout.sidebarOpen ? "Hide sidebar" : "Show sidebar", icon: <PanelLeftCloseIcon />, shortcut: `${mod}B`, run: toggleSidebar },
    { id: "info", label: "Show info", icon: <InfoIcon />, run: toggleInfo },
    { id: "agent", label: layout.agentOpen ? "Hide agent" : "Show agent", icon: <SparklesIcon />, shortcut: `${mod}J`, run: toggleAgent },
    { id: "open-repo", label: "Open a GitHub repository…", icon: <PlusIcon />, run: () => setDialog({ kind: "add-workspace" }) },
    { id: "reload", label: "Reload files", icon: <RefreshCwIcon />, run: () => void refreshTree() },
    { id: "settings", label: "Settings", icon: <SettingsIcon />, run: () => setDialog({ kind: "settings" }) },
  ];

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(isMac ? event.metaKey : event.ctrlKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === "k" || (key === "p" && !event.shiftKey)) {
        event.preventDefault();
        setDialog({ kind: "palette", mode: "go" });
      } else if (key === "f" && event.shiftKey) {
        event.preventDefault();
        setDialog({ kind: "palette", mode: "search" });
      } else if (key === "b" && !event.shiftKey) {
        event.preventDefault();
        toggleSidebar();
      } else if (key === "j" && !event.shiftKey) {
        event.preventDefault();
        toggleAgent();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [layout, isMobile, mobilePanel]);

  return (
    <div className="flex h-full flex-col">
      {notice || authError ? (
        <div className="flex items-center gap-2 border-b border-border bg-removed-bg px-4 py-1.5 text-xs text-removed">
          <span className="flex-1">{notice ?? authError}</span>
          <button type="button" className="cursor-pointer underline" onClick={() => {
            setNotice(null);
            useAuth.setState({ error: null });
          }}>
            Dismiss
          </button>
        </div>
      ) : null}
      <div className="flex min-h-0 flex-1">
        {isMobile && mobilePanel ? (
          <div className="fixed inset-0 z-30 bg-black/30" onClick={() => setMobilePanel(null)} aria-hidden />
        ) : null}
        {sidebarShown ? (
          <nav
            className={cn(
              "flex shrink-0 flex-col border-r border-border bg-sidebar",
              isMobile ? "fixed inset-y-0 left-0 z-40 w-[85vw] max-w-sm shadow-2xl" : "relative",
            )}
            style={isMobile ? undefined : { width: layout.sidebarWidth }}
            aria-label="Files"
          >
            <ColumnHeader className="gap-2 border-b-0 pr-2 pl-4">
              <BrandMark />
              <a href="/" className="text-[15px] font-semibold tracking-tight" onClick={(event) => {
                event.preventDefault();
                navigate("/");
              }}>
                Unfold
              </a>
              <span className="flex-1" />
              <Button size="icon" variant="muted" aria-label="Hide sidebar" title={`Hide sidebar (${mod}B)`} onClick={toggleSidebar}>
                <PanelLeftCloseIcon />
              </Button>
            </ColumnHeader>
            <div className="px-2">
              <WorkspaceSwitcher onAdd={() => setDialog({ kind: "add-workspace" })} />
            </div>
            <div className="px-2 pt-2">
              <button
                type="button"
                className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-2.5 text-left text-[13px] text-muted-foreground shadow-xs/5 transition-colors hover:text-foreground [&_svg]:size-4"
                onClick={() => setDialog({ kind: "palette", mode: "go" })}
              >
                <SearchIcon />
                <span className="flex-1 truncate">Search or jump to…</span>
                <Kbd>{mod}K</Kbd>
              </button>
            </div>
            <div className="flex items-center gap-2 px-2 pt-3 pb-1">
              <div className="flex h-9 flex-1 items-center rounded-lg bg-accent p-0.5" role="radiogroup" aria-label="Show">
                {(["documents", "files"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={(option === "documents") === documentsOnly}
                    onClick={() => setDocumentsOnly(option === "documents")}
                    className={cn(
                      "h-full flex-1 cursor-pointer rounded-md text-[13px] font-medium capitalize transition-colors",
                      (option === "documents") === documentsOnly
                        ? "bg-card text-foreground shadow-xs/5"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {option}
                  </button>
                ))}
              </div>
              {access !== "read" ? (
                <>
              <Button
                  size="icon"
                  variant="outline"
                  className="size-9 rounded-lg"
                  aria-label="Add"
                  title={editable ? "New document, upload, reload" : "Reload files"}
                  onClick={addMenu.open}
                >
                  <PlusIcon className={cn(treeStatus === "loading" && "animate-pulse")} />
                </Button>
                {addMenu.render([
                  ...(editable
                    ? [
                        { label: "New document", icon: <FilePlusIcon />, run: () => setDialog({ kind: "new-file", folder: "" }) },
                        { label: "Upload images or PDFs", icon: <UploadIcon />, run: () => pickFiles("") },
                        null,
                      ]
                    : []),
                  { label: "Open a GitHub repository…", icon: <GitBranchIcon />, run: () => setDialog({ kind: "add-workspace" }) },
                  { label: "Reload files", icon: <RefreshCwIcon />, run: () => void refreshTree() },
                ])}
                </>
              ) : null}
            </div>
            <div
              className={cn("min-h-0 flex-1 overflow-y-auto", fileDrop && "bg-primary/5 outline-2 -outline-offset-4 outline-primary/40 outline-dashed")}
              onDragOver={(event) => {
                if (!editable || !event.dataTransfer.types.includes("Files")) return;
                event.preventDefault();
                setFileDrop(true);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFileDrop(false);
              }}
              onDrop={(event) => {
                setFileDrop(false);
                if (!editable || event.dataTransfer.files.length === 0) return;
                event.preventDefault();
                void upload("", [...event.dataTransfer.files]);
              }}
            >
              {treeStatus === "error" ? (
                <div className="m-2 rounded-lg border border-removed/30 bg-removed-bg p-3 text-xs text-removed">
                  {treeError}
                </div>
              ) : (
                <FileTree
                  entries={effectiveTree(tree, changes)}
                  changes={changes}
                  activePath={activePath}
                  editable={editable}
                  documentsOnly={documentsOnly}
                  order={treeOrder}
                  onOpen={openTab}
                  onRename={(path) => setDialog({ kind: "rename", path })}
                  onDelete={(path) => {
                    if (window.confirm(`Delete ${path}? You can undo this from Changes until you publish.`)) void deleteFile(path);
                  }}
                />
              )}
            </div>
            {editable || changeCount > 0 ? (
              <ChangesCard
                count={changeCount}
                documents={changedDocuments}
                proposing={access === "propose"}
                onReview={() => {
                  setView("edit");
                  openTab(CHANGES_TAB);
                }}
              />
            ) : null}
            {access === "read" && !user ? <ReadingCard onSettings={() => setDialog({ kind: "settings" })} /> : null}
            <Account onSettings={() => setDialog({ kind: "settings" })} sortMenu={sortMenu} />
            {isMobile ? null : <ResizeHandle
              side="right"
              width={layout.sidebarWidth}
              min={200}
              max={440}
              onResize={(width) => setLayout({ sidebarWidth: width }, false)}
              onDone={() => setLayout({})}
            />}
          </nav>
        ) : isMobile ? null : (
          <div className="flex w-11 shrink-0 flex-col items-center gap-1 border-r border-border bg-sidebar py-3">
            <Button size="icon" variant="muted" aria-label="Show sidebar" title={`Show sidebar (${mod}B)`} onClick={toggleSidebar}>
              <PanelLeftOpenIcon />
            </Button>
            <Button size="icon" variant="muted" aria-label="Search" title={`Search (${mod}K)`} onClick={() => setDialog({ kind: "palette", mode: "go" })}>
              <SearchIcon />
            </Button>
          </div>
        )}
        <DocumentArea
          onSignIn={() => (useAuth.getState().signInAvailable ? signInWithGitHub() : setDialog({ kind: "settings" }))}
          onNewDocument={() => setDialog({ kind: "new-file", folder: "" })}
          onUpload={() => pickFiles("")}
          mobile={isMobile ? { onOpenFiles: toggleSidebar, onOpenAgent: toggleAgent } : null}
          onShowAgent={!isMobile && !agentShown ? toggleAgent : null}
          panelOpen={agentShown}
          onOpenPalette={(mode) => setDialog({ kind: "palette", mode })}
          onCopyLink={(path) => {
            const github = useWorkspace.getState().active.github;
            if (!github) return;
            const url = repoUrl({ owner: github.owner, repo: github.repo, ref: path ? source?.ref() || github.branch || "HEAD" : null, path });
            void navigator.clipboard.writeText(`${window.location.origin}${url}`).then(() => setNotice(null));
          }}
        />
        {agentShown ? (
          <div
            className={cn("relative flex shrink-0", isMobile && "fixed inset-0 z-40")}
            style={isMobile ? undefined : { width: layout.agentWidth }}
          >
            {isMobile ? null : <ResizeHandle
              side="left"
              width={layout.agentWidth}
              min={320}
              max={720}
              onResize={(width) => setLayout({ agentWidth: width }, false)}
              onDone={() => setLayout({})}
            />}
            <AgentPanel
              readOnly={!editable}
              onOpenSettings={() => setDialog({ kind: "settings" })}
              onClose={toggleAgent}
            />
          </div>
        ) : null}
      </div>

      {dialog?.kind === "palette" ? (
        <CommandPalette mode={dialog.mode} commands={commands} onClose={() => setDialog(null)} onOpenFile={openTab} />
      ) : null}
      {dialog?.kind === "settings" ? <SettingsDialog onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === "add-workspace" ? (
        <AddWorkspaceDialog onClose={() => setDialog(null)} onNeedToken={() => setDialog({ kind: "settings" })} />
      ) : null}
      {dialog?.kind === "new-file" ? (
        <NameDialog
          title="New document"
          initial={dialog.folder ? `${dialog.folder}/Untitled.md` : "Untitled.md"}
          confirm="Create"
          onClose={() => setDialog(null)}
          onSubmit={(path) => {
            const file = /\.[^./]+$/.test(path) ? path : `${path}.md`;
            const title = file.slice(file.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "");
            void writeFile(file, file.endsWith(".md") ? `# ${title}\n` : "").then(() => {
              useWorkspace.setState({ focusPath: file });
              openTab(file);
            });
            setDialog(null);
          }}
        />
      ) : null}
      {dialog?.kind === "rename" ? (
        <NameDialog
          title="Rename or move"
          initial={dialog.path}
          confirm="Rename"
          onClose={() => setDialog(null)}
          onSubmit={(path) => {
            if (path !== dialog.path) void moveFile(dialog.path, path);
            setDialog(null);
          }}
        />
      ) : null}
      <span className="sr-only">
        <Kbd>{mod}K</Kbd>
      </span>
    </div>
  );
}
