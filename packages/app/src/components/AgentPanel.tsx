import {
  ArrowUpIcon,
  ChevronDownIcon,
  GitPullRequestIcon,
  ListTreeIcon,
  MessageSquareIcon,
  MessagesSquareIcon,
  PanelRightCloseIcon,
  FileEditIcon,
  FileSearchIcon,
  PlusIcon,
  SettingsIcon,
  SquareIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import type { AgentWorkspace } from "../lib/agent";
import { currentProvider, MODEL_KEY, PROVIDER_KEY, providerCredentials, useAgent, type ChatItem } from "../lib/agentStore";
import { displayName, isListedInDocuments } from "../lib/documents";
import { setPanelTab, useAskAgent, usePanel, type PanelTab } from "../lib/events";
import { fileKindOf, nameOf } from "../lib/paths";
import { readStorage, writeStorage } from "../lib/store";
import { usePendingSuggestion, useSuggestions } from "../lib/suggestions";
import { InfoTab, useOpenFile } from "./InfoTab";
import { HistoryPanel } from "./DocumentArea";
import { FileKindIcon } from "./FileIcon";
import { useMenu } from "./Menu";
import { renderMarkdown } from "../lib/markdown";
import { effectiveTree, useWorkspace } from "../lib/store";
import { CHANGES_TAB } from "./ChangesView";
import { unifiedPatch } from "../lib/diff";
import { proposalTab } from "../lib/specialTabs";
import { Button, cn, ColumnHeader, EmptyState } from "./ui";

const TOOL_LABELS: Record<string, string> = {
  recent_changes: "Looked at recent changes",
  compare_file: "Compared",
  propose_changes: "Opened a proposal",
  list_files: "Looked at the file list",
  read_file: "Read",
  write_file: "Edited",
  delete_file: "Deleted",
};

function ToolChip(props: { readonly tool: ChatItem["tools"][number] }) {
  const openTab = useWorkspace((state) => state.openTab);
  const icon = props.tool.name === "write_file" || props.tool.name === "delete_file" ? <FileEditIcon /> : <FileSearchIcon />;
  return (
    <button
      type="button"
      disabled={!props.tool.path || props.tool.name === "delete_file"}
      onClick={() => props.tool.path && openTab(props.tool.path)}
      className={cn(
        "flex w-full max-w-full cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-left text-[12px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:cursor-default disabled:hover:bg-transparent [&_svg]:size-3.5 [&_svg]:shrink-0",
        !props.tool.ok && "text-removed",
      )}
    >
      {icon}
      <span className="truncate">
        {TOOL_LABELS[props.tool.name] ?? props.tool.name} {props.tool.path ?? ""}
        {props.tool.ok ? "" : " (failed)"}
      </span>
    </button>
  );
}

function AssistantText(props: { readonly text: string }) {
  const openTab = useWorkspace((state) => state.openTab);
  // Sanitized by renderMarkdown (DOMPurify); workspace links open the file.
  const { html } = renderMarkdown(props.text.trim(), { path: null });
  return (
    <div
      className="doc chat text-[13.5px] leading-relaxed text-foreground/95"
      onClick={(event) => {
        const link = (event.target as HTMLElement).closest("a");
        const href = link?.getAttribute("href");
        if (!href || /^[a-z]+:|^\/\//i.test(href) || href.startsWith("#")) return;
        event.preventDefault();
        openTab(href.replace(/^\.?\//, ""));
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/** A file the agent changed in this turn: its size of change, and a way to open it. */
function ChangeCard(props: { readonly path: string; readonly summary: string | null }) {
  const openTab = useWorkspace((state) => state.openTab);
  const pending = usePendingSuggestion(props.path);
  const name = isListedInDocuments(props.path) ? displayName(props.path) : nameOf(props.path);
  return (
    <button
      type="button"
      className="w-full cursor-pointer overflow-hidden rounded-xl border border-border bg-card text-left shadow-xs/5 transition-colors hover:border-ring/30"
      onClick={() => openTab(props.path)}
    >
      <div className="flex items-center gap-2 border-b border-border bg-muted px-3 py-2.5 text-[13.5px] font-medium">
        <FileKindIcon path={props.path} />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {pending ? (
          <span className="flex gap-1.5 text-xs font-semibold tabular-nums">
            <span className="text-added">+{pending.added}</span>
            <span className="text-removed">−{pending.removed}</span>
          </span>
        ) : (
          <span className="text-xs font-normal text-muted-foreground">Reviewed</span>
        )}
      </div>
      {props.summary ? (
        <ul className="flex flex-col gap-1 px-3 py-2.5 text-[13px] leading-snug text-foreground/85">
          {props.summary
            .split("\n")
            .map((line) => line.replace(/^\s*[-*•]\s*/, "").trim())
            .filter(Boolean)
            .slice(0, 4)
            .map((line, index) => (
              <li key={index}>{line}</li>
            ))}
        </ul>
      ) : (
        <div className="px-3 py-2.5 text-[12.5px] leading-relaxed text-muted-foreground">
          {pending
            ? `${pending.hunks} ${pending.hunks === 1 ? "suggestion" : "suggestions"} waiting for you in the document`
            : "You accepted or rejected these suggestions."}
        </div>
      )}
    </button>
  );
}

function Message(props: { readonly item: ChatItem; readonly pending: boolean }) {
  const pendingChanges = useWorkspace((state) => Object.keys(state.changes).length);
  if (props.item.role === "user") {
    return (
      <div className="ml-auto max-w-[88%] rounded-2xl bg-message px-3.5 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap">
        {props.item.text}
      </div>
    );
  }
  const edited = props.item.tools.filter((tool) => tool.ok && (tool.name === "write_file" || tool.name === "delete_file"));
  const visibleTools = props.item.tools.filter((tool) => !(tool.ok && (tool.name === "write_file" || tool.name === "delete_file")));
  // The latest summary the agent gave for each file it wrote in this reply.
  const summaries = new Map(edited.filter((tool) => tool.path && tool.summary).map((tool) => [tool.path!, tool.summary!]));
  const editedPaths = [...new Set(edited.map((tool) => tool.path).filter((path): path is string => Boolean(path)))];
  return (
    <div className="flex flex-col gap-2 text-[13px] leading-relaxed">
      {/* Successful edits show as change cards below, so only reads and failures are listed here. */}
      {visibleTools.length > 0 ? (
        <div className="-mx-1.5 flex flex-col">
          {visibleTools.map((tool, index) => (
            <ToolChip key={index} tool={tool} />
          ))}
        </div>
      ) : null}
      {props.item.text ? <AssistantText text={props.item.text} /> : null}
      {props.pending && !props.item.text ? (
        <div className="flex items-center gap-2 text-muted-foreground">
          <span className="size-1.5 animate-pulse rounded-full bg-primary" />
          Working…
        </div>
      ) : null}
      {props.item.notices.map((notice, index) => (
        <div key={index} className="text-xs text-muted-foreground italic">
          {notice}
        </div>
      ))}
      {editedPaths.length > 0 && !props.pending ? (
        <div className="flex flex-col gap-2">
          {editedPaths.map((path) => (
            <ChangeCard key={path} path={path} summary={summaries.get(path) ?? null} />
          ))}
          {pendingChanges > 0 ? (
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">
              Suggestions stay in the document until you accept or reject them. Nothing is published.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const PANEL_TABS: ReadonlyArray<{ id: PanelTab; label: string }> = [
  { id: "agent", label: "Agent" },
  { id: "info", label: "Info" },
  { id: "comments", label: "Comments" },
  { id: "history", label: "History" },
];
/** Survives the panel closing and opening, so an old "Ask agent" is not handled twice. */
let handledAskCount = 0;

const CLAUDE_MODELS = [
  { id: "claude-opus-5-5", label: "Opus 5.5", hint: "Most capable" },
  { id: "claude-sonnet-5-5", label: "Sonnet 5.5", hint: "Balanced" },
  { id: "claude-haiku-5-5", label: "Haiku 5.5", hint: "Fastest" },
];

function PanelEmpty(props: { readonly icon: ReactNode; readonly title: string; readonly children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <EmptyState icon={props.icon} title={props.title}>
        {props.children}
      </EmptyState>
    </div>
  );
}

/** Comments are not built yet: this is the empty state and the box they will be written in. */
function CommentsTab() {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <EmptyState icon={<MessageSquareIcon />} title="No comments yet">
        Comments on this document will appear here. Commenting is coming soon.
      </EmptyState>
      <div className="m-3 mt-1 rounded-2xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground opacity-60" aria-disabled>
        Add a comment…
      </div>
    </div>
  );
}

function HistoryTab() {
  const path = useOpenFile();
  if (!path) {
    return (
      <PanelEmpty icon={<FileEditIcon />} title="No document open">
        Open a document to see its published versions.
      </PanelEmpty>
    );
  }
  return <HistoryPanel key={path} path={path} embedded onClose={() => undefined} />;
}

export function AgentPanel(props: {
  readonly readOnly: boolean;
  readonly onOpenSettings: () => void;
  readonly onClose: () => void;
}) {
  const { conversations, activeId, running, error, send, stop, select, newConversation } = useAgent();
  const conversation = conversations.find((candidate) => candidate.id === activeId) ?? null;
  const [prompt, setPrompt] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // Agent by default; read-only visitors, who cannot have the agent edit, start on Info.
  const readOnlyVisitor = useWorkspace((state) => state.access === "read");
  const tab = usePanel((state) => state.tab) ?? (readOnlyVisitor ? "info" : "agent");
  const chooseTab = setPanelTab;
  const conversationsMenu = useMenu({ alignRight: true });
  const modelMenu = useMenu({ above: true });
  const [, setModelVersion] = useState(0);
  // A conversation keeps the provider it started with, so switching provider starts a new one.
  const chooseModel = (provider: "anthropic" | "openai", model: string | null) => {
    if (model) writeStorage(MODEL_KEY, model);
    writeStorage(PROVIDER_KEY, provider);
    if (conversation && (conversation.provider ?? "anthropic") !== provider) newConversation();
    setModelVersion((n) => n + 1);
  };
  const [contextDismissed, setContextDismissed] = useState<string | null>(null);
  const commentCount = 0;
  // "Ask agent" from the toolbar: show the Agent tab and put the cursor in the message box.
  const askCount = useAskAgent((state) => state.count);
  const handledAsk = useRef(handledAskCount);
  useEffect(() => {
    if (askCount === handledAsk.current) return;
    handledAsk.current = handledAskCount = askCount;
    chooseTab("agent");
    setContextDismissed(null);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [askCount]);
  const activePath = useWorkspace((state) => state.activePath);
  const source = useWorkspace((state) => state.source);
  const access = useWorkspace((state) => state.access);
  const confirmation = useAgent((state) => state.confirmation);
  const request = useAgent((state) => state.request);
  const labelProvider = conversation?.provider ?? (conversation ? "anthropic" : currentProvider());
  const isFileOpen = activePath !== null && !activePath.startsWith(":") && useWorkspace.getState().tree.some((entry) => entry.path === activePath && entry.kind === "file");
  const contextPath = isFileOpen && contextDismissed !== activePath ? activePath : null;
  const modelLabel = providerCredentials(labelProvider).model.replace(/^claude-/, "").replace(/-(\d)-(\d)$/, " $1.$2").replace(/^./, (c) => c.toUpperCase());

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [conversation?.items]);

  const workspace: AgentWorkspace = {
    listFiles: () => {
      const { tree, changes } = useWorkspace.getState();
      return effectiveTree(tree, changes)
        .filter((entry) => entry.kind === "file")
        .map((entry) => entry.path)
        .sort();
    },
    readFile: (path) => useWorkspace.getState().readFile(path),
    writeFile: async (path, content) => {
      await useSuggestions.getState().record(path);
      return useWorkspace.getState().writeFile(path, content);
    },
    deleteFile: async (path) => {
      await useSuggestions.getState().record(path);
      return useWorkspace.getState().deleteFile(path);
    },
    ...(source?.recentCommits
      ? {
          recentChanges: async (days: number) => {
            const since = new Date(Date.now() - days * 86_400_000).toISOString();
            const commits = await source.recentCommits!(since, 30);
            if (commits.length === 0) return `No commits in the last ${days} days.`;
            return commits
              .map((commit) => `${commit.date.slice(0, 10)} ${commit.ref} by ${commit.author}: ${commit.message}\n  files: ${commit.files.join(", ") || "(not listed)"}`)
              .join("\n");
          },
          compareFile: async (path: string, ref: string) => {
            const before = await source.readTextAt(path, ref).catch(() => "");
            const after = await useWorkspace.getState().readFile(path).catch(() => "");
            return unifiedPatch(before, after);
          },
        }
      : {}),
    ...(source?.propose && access !== "read"
      ? {
          proposeChanges: async (title: string, description: string) => {
            const files = Object.keys(useWorkspace.getState().changes);
            if (files.length === 0) return "There are no unpublished changes to propose.";
            const confirmed = await useAgent.getState().requestConfirmation({ title, description, files });
            if (!confirmed) return "The user chose not to open this proposal. Do not try again unless they ask.";
            const result = await useWorkspace.getState().propose(title, description);
            useWorkspace.getState().openTab(proposalTab(result.number));
            return `Opened proposal #${result.number} (${result.url}).`;
          },
        }
      : {}),
  };

  const submit = (override?: string) => {
    const text = (override ?? prompt).trim();
    if (!text || running) return;
    const provider = conversation?.provider ?? (conversation ? "anthropic" : currentProvider());
    if (!providerCredentials(provider).apiKey) {
      useAgent.setState({
        error: `Add your ${provider === "openai" ? "OpenAI" : "Anthropic"} API key in Settings to use the agent.`,
      });
      return;
    }
    if (override === undefined) setPrompt("");
    const context = contextPath ? `(The user has ${contextPath} open.)` : "";
    void send(text, context, workspace, props.readOnly);
  };

  // Page actions and suggestions send their prompt here, in a new conversation.
  const handled = useRef(0);
  useEffect(() => {
    if (!request || request.id === handled.current) return;
    handled.current = request.id;
    if (running) return;
    newConversation();
    // After the new conversation is selected, so the prompt does not join the old one.
    queueMicrotask(() => submit(request.prompt));
  }, [request]);

  const suggestions = [
    ...(source?.recentCommits ? ["Summarise what changed this week"] : []),
    ...(activePath && !activePath.startsWith(":") ? ["Summarise this page", "Suggest improvements to this page"] : []),
    "What is in this workspace?",
  ];

  return (
    <aside className="flex min-w-0 flex-1 flex-col border-l border-border bg-background" aria-label="Side panel">
      <ColumnHeader className="gap-0.5 border-b-0 px-2">
        <div className="flex min-w-0 flex-1 items-center gap-0.5" role="tablist" aria-label="Side panel">
          {PANEL_TABS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={tab === option.id}
              className={cn(
                "flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[13.5px] transition-colors",
                tab === option.id ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
              onClick={() => chooseTab(option.id)}
            >
              {option.label}
              {option.id === "comments" && commentCount > 0 ? (
                <span className="text-xs font-semibold text-primary">{commentCount}</span>
              ) : null}
            </button>
          ))}
        </div>
        {tab === "agent" ? (
          <>
            <Button size="icon" variant="muted" aria-label="Conversations" title="Conversations" onClick={conversationsMenu.open}>
              <MessagesSquareIcon />
            </Button>
            {conversationsMenu.render(
              [
                { label: "New conversation", icon: <PlusIcon />, run: newConversation },
                ...(conversations.length > 0 ? [null] : []),
                ...conversations.slice(0, 12).map((candidate) => ({
                  label: candidate.title,
                  checked: candidate.id === activeId,
                  run: () => select(candidate.id),
                })),
                ...(conversation
                  ? [null, { label: "Delete this conversation", icon: <Trash2Icon />, danger: true, run: () => useAgent.getState().remove(conversation.id) }]
                  : []),
              ],
              280,
            )}
            <Button size="icon" variant="muted" aria-label="New conversation" title="New conversation" onClick={newConversation}>
              <PlusIcon />
            </Button>
          </>
        ) : null}
        <Button size="icon" variant="muted" aria-label="Hide panel" title="Hide panel" onClick={props.onClose}>
          <PanelRightCloseIcon />
        </Button>
      </ColumnHeader>
      {tab === "info" ? <InfoTab onOpenSettings={props.onOpenSettings} /> : null}
      {tab === "comments" ? <CommentsTab /> : null}
      {tab === "history" ? <HistoryTab /> : null}
      {tab === "agent" ? (
        <>
      <div ref={scrollRef} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        {conversation === null ? (
          <div className="m-auto flex max-w-72 flex-col items-center gap-2 text-center">
            <p className="text-2xl font-medium tracking-tight">What should we work on?</p>
            <p className="text-[13px] text-muted-foreground">
              {props.readOnly
                ? "Ask questions about these documents. The agent can read every file here."
                : "The agent can read every file here. Its edits are suggestions you accept or reject; nothing is published until you say so."}
            </p>
            <div className="mt-3 flex flex-col gap-1.5 self-stretch">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className="cursor-pointer rounded-xl border border-border bg-card px-3 py-2 text-left text-[13px] shadow-xs/5 transition-colors hover:bg-accent"
                  onClick={() => submit(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          conversation.items.map((item, index) => (
            <Message key={index} item={item} pending={running && index === conversation.items.length - 1} />
          ))
        )}
        {confirmation ? (
          <div className="rounded-xl border border-primary/30 bg-card p-3 shadow-sm" role="alertdialog" aria-label="Open a proposal?">
            <p className="flex items-center gap-1.5 text-[13px] font-medium [&_svg]:size-4 [&_svg]:text-primary">
              <GitPullRequestIcon />
              Open a proposal?
            </p>
            <p className="mt-2 text-[13px] font-medium">{confirmation.title}</p>
            {confirmation.description ? <p className="mt-1 text-xs whitespace-pre-wrap text-muted-foreground">{confirmation.description}</p> : null}
            <p className="mt-2 text-xs text-muted-foreground">
              {confirmation.files.length} file{confirmation.files.length === 1 ? "" : "s"}: {confirmation.files.join(", ")}
            </p>
            <div className="mt-3 flex justify-end gap-2">
              <Button size="sm" variant="muted" onClick={() => useAgent.getState().resolveConfirmation(false)}>
                Not now
              </Button>
              <Button size="sm" variant="primary" onClick={() => useAgent.getState().resolveConfirmation(true)}>
                Open proposal
              </Button>
            </div>
          </div>
        ) : null}
        {error ? (
          <div className="rounded-lg border border-removed/30 bg-removed-bg px-3 py-2 text-xs text-removed">
            {error}{" "}
            {error.includes("Settings") ? (
              <button type="button" className="cursor-pointer underline" onClick={props.onOpenSettings}>
                Open settings
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      <form
        className="m-3 mt-1 rounded-2xl border border-border bg-card shadow-sm shadow-black/5 transition-shadow focus-within:border-ring/40 focus-within:ring-2 focus-within:ring-ring/12"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {contextPath ? (
          <div className="flex px-3 pt-3">
            <span className="flex max-w-full items-center gap-1.5 rounded-md border border-border bg-muted py-0.5 pr-1 pl-1.5 text-xs font-medium">
              <FileKindIcon path={contextPath} className="size-3.5" />
              <span className="truncate">{isListedInDocuments(contextPath) ? displayName(contextPath) : nameOf(contextPath)}</span>
              <button
                type="button"
                aria-label="Don't include this document"
                title="Don't include this document"
                className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-3"
                onClick={() => setContextDismissed(contextPath)}
              >
                <XIcon />
              </button>
            </span>
          </div>
        ) : null}
        <textarea
          ref={inputRef}
          className={cn(
            "block max-h-48 min-h-14 w-full resize-none bg-transparent px-4 text-sm outline-none placeholder:text-muted-foreground",
            contextPath ? "pt-2" : "pt-3.5",
          )}
          placeholder="Ask anything about this workspace…"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              submit();
            }
          }}
          aria-label="Message the agent"
        />
        <div className="flex items-center gap-1 px-2.5 pb-2.5">
          <button
            type="button"
            className="flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            onClick={modelMenu.open}
            aria-label={`Model: ${modelLabel}`}
          >
            {modelLabel}
            <ChevronDownIcon className="size-3" />
          </button>
          {modelMenu.render(
            [
              ...CLAUDE_MODELS.map((option) => ({
                label: option.label,
                hint: option.hint,
                checked: labelProvider === "anthropic" && providerCredentials("anthropic").model === option.id,
                run: () => chooseModel("anthropic", option.id),
              })),
              null,
              providerCredentials("openai").apiKey
                ? {
                    label: `OpenAI · ${providerCredentials("openai").model}`,
                    hint: "Model set in Settings",
                    checked: labelProvider === "openai",
                    run: () => chooseModel("openai", null),
                  }
                : { label: "Use OpenAI (add a key in Settings)", run: props.onOpenSettings },
              { label: "Settings…", icon: <SettingsIcon />, run: props.onOpenSettings },
            ],
            270,
          )}
          <span className="flex-1" />
          {running ? (
            <Button size="icon" variant="outline" className="rounded-full" aria-label="Stop" onClick={stop}>
              <SquareIcon />
            </Button>
          ) : (
            <Button type="submit" size="icon" variant="primary" className="size-8 rounded-full" aria-label="Send" disabled={!prompt.trim()}>
              <ArrowUpIcon />
            </Button>
          )}
        </div>
      </form>
        </>
      ) : null}
    </aside>
  );
}
