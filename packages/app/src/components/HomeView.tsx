import { ArrowRightIcon, PencilLineIcon, PlusIcon, UploadIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { useAgent } from "../lib/agentStore";
import { useAuth } from "../lib/auth";
import { displayName, documentEntries, isListedInDocuments } from "../lib/documents";
import { relativeTime } from "../lib/documentInfo";
import { showPanelTab } from "../lib/events";
import { useOpenProposals, useRecentCommits } from "../lib/homeData";
import { nameOf, parentOf } from "../lib/paths";
import { useRecent } from "../lib/recent";
import { CHANGES_TAB, PROPOSALS_TAB, proposalTab } from "../lib/specialTabs";
import { useWorkspace } from "../lib/store";
import { summarize } from "../lib/summary";
import { FileKindIcon } from "./FileIcon";
import { AccessPill } from "./InfoTab";
import { Reader, readmeIn } from "./Reader";
import { Button, cn } from "./ui";

/**
 * The workspace's Home: what needs you, what you were working on and what changed. Unfold puts it
 * together in the browser from what it already has; it is not a file and writes nothing.
 */

const labelOf = (path: string) => (isListedInDocuments(path) ? displayName(path) : nameOf(path));

const initialsOf = (name: string) => {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words.length > 1 ? (words.at(-1)?.[0] ?? "") : (words[0]?.[1] ?? ""))).toUpperCase() || "?";
};

function greeting(now = new Date()) {
  const hour = now.getHours();
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

/** "Overview and Budget", "Overview, Budget and 3 more". */
function listNames(names: ReadonlyArray<string>, max = 2) {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length <= max) return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `${names.slice(0, max).join(", ")} and ${names.length - max} more`;
}

function Section(props: { readonly title: string; readonly children: ReactNode; readonly className?: string; readonly action?: ReactNode }) {
  return (
    <section className={cn("flex min-w-0 flex-col", props.className)}>
      <div className="mb-3 flex items-center justify-between gap-4">
        <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{props.title}</h2>
        {props.action}
      </div>
      {props.children}
    </section>
  );
}

const CARD = "rounded-xl border border-border bg-card shadow-xs/5";

function TextLink(props: { readonly children: ReactNode; readonly onClick: () => void }) {
  return (
    <button
      type="button"
      className="inline-flex w-fit cursor-pointer items-center gap-1 text-[13.5px] font-semibold text-primary hover:underline [&_svg]:size-3.5"
      onClick={props.onClick}
    >
      {props.children}
      <ArrowRightIcon />
    </button>
  );
}

const Skeleton = (props: { readonly className?: string }) => <div className={cn("animate-pulse rounded-md bg-accent", props.className)} />;

/** The person's avatar image when there is one (and it loads), otherwise their initials. */
function Avatar(props: { readonly name: string; readonly url?: string; readonly size?: "sm" | "md" }) {
  const [failed, setFailed] = useState<string | null>(null);
  const size = props.size === "sm" ? "size-6 text-[10px]" : "size-10 text-xs";
  const image = props.url && failed !== props.url ? props.url : null;
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold",
        props.size === "sm" ? "bg-accent text-foreground/80" : "bg-primary/10 text-primary",
        size,
      )}
    >
      {image ? <img src={image} alt="" className="size-full object-cover" onError={() => setFailed(image)} /> : initialsOf(props.name)}
    </span>
  );
}

function Header(props: { readonly readOnly: boolean; readonly onUpload: () => void; readonly onNewDocument: () => void }) {
  const user = useAuth((state) => state.user);
  const active = useWorkspace((state) => state.active);
  const tree = useWorkspace((state) => state.tree);
  const commits = useRecentCommits(!props.readOnly);
  const documents = documentEntries(tree).filter((entry) => entry.kind === "file").length;
  const last = commits?.status === "ready" ? commits.value.last : null;
  const firstName = user ? (user.name || user.login).trim().split(/\s+/)[0] : null;
  // When the heading is already the workspace's name, the line under it does not repeat it.
  const heading = firstName ? `${greeting()}, ${firstName}` : active.label;
  return (
    <header className="flex flex-wrap items-end gap-x-6 gap-y-4">
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[28px] leading-tight font-bold tracking-tight">
          {heading}
        </h1>
        <p className="mt-1.5 flex min-w-0 items-center gap-2.5 text-[14.5px] text-muted-foreground">
          <span className="truncate">
            {[
              ...(firstName ? [active.label] : active.github ? [`${active.github.owner}/${active.github.repo}`] : []),
              `${documents.toLocaleString()} ${documents === 1 ? "document" : "documents"}`,
              ...(last ? [`last published ${relativeTime(last.date)} by ${last.author}`] : []),
            ].join(" · ")}
          </span>
          {props.readOnly ? <AccessPill /> : null}
        </p>
      </div>
      {props.readOnly ? null : (
        <div className="flex shrink-0 items-center gap-2.5">
          <Button size="md" variant="outline" className="h-10 px-4" onClick={props.onUpload}>
            <UploadIcon />
            Upload
          </Button>
          <Button size="md" variant="solid" className="h-10 px-4" onClick={props.onNewDocument}>
            <PlusIcon />
            New document
          </Button>
        </div>
      )}
    </header>
  );
}

function WaitingForYou() {
  const changes = useWorkspace((state) => state.changes);
  const openTab = useWorkspace((state) => state.openTab);
  const setView = useWorkspace((state) => state.setView);
  const proposals = useOpenProposals(true);
  const changed = Object.keys(changes);
  const open = proposals?.status === "ready" ? proposals.value : [];
  const newest = open[0];
  if (changed.length === 0 && !newest && proposals?.status !== "loading") return null;
  return (
    <Section title="Waiting for you">
      <div className="grid gap-4 md:grid-cols-2">
        {changed.length > 0 ? (
          <div className={cn(CARD, "flex gap-4 p-5")}>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-warning/15 text-warning [&_svg]:size-5">
              <PencilLineIcon />
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-[15px] font-semibold">
                {changed.length} {changed.length === 1 ? "change" : "changes"} you haven't published
              </p>
              <p className="text-[13.5px] leading-snug text-muted-foreground">
                {listNames([...new Set(changed.map(labelOf))], 3)}. Only you can see {changed.length === 1 ? "it" : "them"} until you publish.
              </p>
              <span className="mt-1.5">
                <TextLink
                  onClick={() => {
                    setView("edit");
                    openTab(CHANGES_TAB);
                  }}
                >
                  Review & publish
                </TextLink>
              </span>
            </div>
          </div>
        ) : null}
        {newest ? (
          <div className={cn(CARD, "flex gap-4 p-5")}>
            <Avatar name={newest.author} url={newest.avatarUrl} />
            <div className="flex min-w-0 flex-col gap-1">
              <p className="truncate text-[15px] font-semibold" title={newest.title}>
                {newest.title}
              </p>
              <p className="truncate text-[13.5px] text-muted-foreground">
                Proposed by {newest.author} · {newest.comments} {newest.comments === 1 ? "comment" : "comments"} · {relativeTime(newest.updatedAt)}
              </p>
              <span className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
                <TextLink onClick={() => openTab(proposalTab(newest.number))}>Open proposal</TextLink>
                {open.length > 1 ? (
                  <button type="button" className="cursor-pointer text-[13.5px] text-muted-foreground hover:text-foreground hover:underline" onClick={() => openTab(PROPOSALS_TAB)}>
                    +{open.length - 1} more
                  </button>
                ) : null}
              </span>
            </div>
          </div>
        ) : proposals?.status === "loading" ? (
          <div className={cn(CARD, "flex gap-4 p-5")}>
            <Skeleton className="size-10 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3.5 w-1/2" />
            </div>
          </div>
        ) : null}
      </div>
    </Section>
  );
}

function PickUp() {
  const recent = useRecent((state) => state.files);
  const changes = useWorkspace((state) => state.changes);
  const active = useWorkspace((state) => state.active);
  const openTab = useWorkspace((state) => state.openTab);
  const files = recent.slice(0, 4);
  if (files.length === 0) return null;
  return (
    <Section title="Pick up where you left off">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {files.map((file) => {
          const change = changes[file.path];
          const folder = parentOf(file.path);
          const when = change?.editedAt ? `edited ${relativeTime(new Date(change.editedAt).toISOString())}` : `opened ${relativeTime(new Date(file.openedAt).toISOString())}`;
          return (
            <button
              key={file.path}
              type="button"
              title={file.path}
              className={cn(CARD, "group flex cursor-pointer flex-col overflow-hidden text-left transition-colors hover:border-ring/40")}
              onClick={() => openTab(file.path)}
            >
              <span className="flex h-28 flex-col gap-2.5 border-b border-border bg-muted px-5 pt-4" aria-hidden>
                <span className="truncate text-xs font-semibold text-foreground/80">{labelOf(file.path)}</span>
                <span className="h-1.5 w-11/12 rounded-full bg-border" />
                <span className="h-1.5 w-3/4 rounded-full bg-border" />
                <span className="h-1.5 w-10/12 rounded-full bg-border" />
              </span>
              <span className="flex flex-col gap-0.5 px-5 py-3.5">
                <span className="flex min-w-0 items-center gap-2 text-[15px] font-semibold">
                  <FileKindIcon path={file.path} />
                  <span className="truncate">{labelOf(file.path)}</span>
                </span>
                <span className="truncate text-[13px] text-muted-foreground">
                  {folder ? displayName(folder) : active.label} · {when}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </Section>
  );
}

function askAgentFromHome(text: string) {
  showPanelTab("agent");
  useAgent.getState().ask(text);
}

function AskTheAgent() {
  const canListCommits = useWorkspace((state) => Boolean(state.source?.recentCommits));
  const [text, setText] = useState("");
  const chips = [...(canListCommits ? ["Summarise what changed this week"] : []), "What is in this workspace?"];
  return (
    <Section title="Ask the agent">
      <form
        className={cn(CARD, "flex h-full flex-col gap-4 p-5")}
        onSubmit={(event) => {
          event.preventDefault();
          if (!text.trim()) return;
          askAgentFromHome(text.trim());
          setText("");
        }}
      >
        <input
          className="w-full bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
          placeholder="What changed this week?"
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-label="Ask the agent"
        />
        <div className="flex flex-wrap gap-2">
          {chips.map((chip) => (
            <button
              key={chip}
              type="button"
              className="cursor-pointer rounded-full border border-border bg-background px-3.5 py-1.5 text-[13.5px] transition-colors hover:bg-accent"
              onClick={() => askAgentFromHome(chip)}
            >
              {chip}
            </button>
          ))}
        </div>
      </form>
    </Section>
  );
}

function AboutWorkspace(props: { readonly canEdit: boolean }) {
  const tree = useWorkspace((state) => state.tree);
  const readFile = useWorkspace((state) => state.readFile);
  const openTab = useWorkspace((state) => state.openTab);
  const writeFile = useWorkspace((state) => state.writeFile);
  const label = useWorkspace((state) => state.active.label);
  const readme = readmeIn(tree, "");
  const [summary, setSummary] = useState<{ path: string; text: string } | null>(null);
  useEffect(() => {
    if (!readme) return;
    let cancelled = false;
    readFile(readme)
      .then((text) => !cancelled && setSummary({ path: readme, text: summarize(text, 200) }))
      .catch(() => !cancelled && setSummary({ path: readme, text: "" }));
    return () => {
      cancelled = true;
    };
  }, [readme, readFile]);
  return (
    <Section title="About this workspace">
      <div className={cn(CARD, "flex h-full flex-col gap-3 p-5")}>
        {readme ? (
          <>
            {summary?.path === readme ? (
              <p className="text-[14.5px] leading-relaxed">{summary.text || `${label} has a Read me with no opening paragraph yet.`}</p>
            ) : (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            )}
            <div className="mt-auto flex items-center gap-2 text-[13px] text-muted-foreground">
              <FileKindIcon path={readme} className="size-3.5" />
              <span className="flex-1 truncate">From the workspace's Read me</span>
              <TextLink onClick={() => openTab(readme)}>Open</TextLink>
            </div>
          </>
        ) : (
          <>
            <p className="text-[14.5px] text-muted-foreground">This workspace has no Read me yet.</p>
            {props.canEdit ? (
              <span className="mt-auto">
                <TextLink
                  onClick={() =>
                    void writeFile("README.md", `# ${label}\n\nWhat this workspace is for, and where to start.\n`).then(() => openTab("README.md"))
                  }
                >
                  Create one
                </TextLink>
              </span>
            ) : null}
          </>
        )}
      </div>
    </Section>
  );
}

type Activity =
  | { readonly kind: "commit"; readonly key: string; readonly date: string; readonly author: string; readonly text: string; readonly title: string }
  | { readonly kind: "proposal"; readonly key: string; readonly date: string; readonly author: string; readonly avatarUrl?: string; readonly text: string; readonly number: number };

const ACTIVITY_DAYS = 14;

function RecentActivity() {
  const commits = useRecentCommits(true);
  const proposals = useOpenProposals(true);
  const openTab = useWorkspace((state) => state.openTab);
  const commitsReady = commits?.status === "ready";
  const proposalsReady = proposals?.status === "ready";
  if (!commitsReady && !proposalsReady && (commits?.status === "loading" || proposals?.status === "loading")) {
    return (
      <Section title="Recent activity">
        <ul className={cn(CARD, "divide-y divide-border overflow-hidden")}>
          {[0, 1, 2].map((row) => (
            <li key={row} className="flex items-center gap-3 px-5 py-4">
              <Skeleton className="size-6 rounded-full" />
              <Skeleton className="h-4 flex-1" />
            </li>
          ))}
        </ul>
      </Section>
    );
  }
  const since = Date.now() - ACTIVITY_DAYS * 86_400_000;
  const items: Activity[] = [
    ...(commitsReady
      ? commits.value.recent.map((commit): Activity => {
          const names = [...new Set(commit.files.map(labelOf))];
          return {
            kind: "commit",
            key: `c:${commit.ref}`,
            date: commit.date,
            author: commit.author,
            title: commit.message,
            text: names.length > 0 ? `${commit.author} published ${listNames(names)}` : `${commit.author}: ${commit.message}`,
          };
        })
      : []),
    ...(proposalsReady
      ? proposals.value
          .filter((proposal) => new Date(proposal.createdAt).getTime() >= since)
          .map(
            (proposal): Activity => ({
              kind: "proposal",
              key: `p:${proposal.number}`,
              date: proposal.createdAt,
              author: proposal.author,
              avatarUrl: proposal.avatarUrl,
              number: proposal.number,
              text: `${proposal.author} proposed \u201c${proposal.title}\u201d`,
            }),
          )
      : []),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  if (items.length === 0) return null;
  return (
    <Section title="Recent activity">
      <ul className={cn(CARD, "divide-y divide-border overflow-hidden")}>
        {items.map((item) => {
          const row = (
            <>
              <Avatar name={item.author} url={item.kind === "proposal" ? item.avatarUrl : undefined} size="sm" />
              <span className="min-w-0 flex-1 truncate">{item.text}</span>
              <span className="shrink-0 text-[13px] text-muted-foreground">{relativeTime(item.date)}</span>
            </>
          );
          return item.kind === "proposal" ? (
            <li key={item.key}>
              <button
                type="button"
                className="flex w-full cursor-pointer items-center gap-3 px-5 py-3.5 text-left text-[14px] transition-colors hover:bg-accent/60"
                onClick={() => openTab(proposalTab(item.number))}
              >
                {row}
              </button>
            </li>
          ) : (
            <li key={item.key} className="flex items-center gap-3 px-5 py-3.5 text-[14px]" title={item.title}>
              {row}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/** The workspace's Read me, in Home's own column, for visitors who are only reading. */
function ReadMe(props: { readonly onOpen: (path: string) => void }) {
  const tree = useWorkspace((state) => state.tree);
  const openTab = useWorkspace((state) => state.openTab);
  const readme = readmeIn(tree, "");
  return (
    <Section title="Read me" action={readme ? <TextLink onClick={() => openTab(readme)}>Open as a tab</TextLink> : null}>
      <div className="border-t border-border">
        <Reader path={null} onOpen={props.onOpen} embedded />
      </div>
    </Section>
  );
}

export function HomeView(props: { readonly onUpload: () => void; readonly onNewDocument: () => void }) {
  const access = useWorkspace((state) => state.access);
  const replaceTab = useWorkspace((state) => state.replaceTab);
  const readOnly = access === "read";
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-8 px-10 pt-10 pb-16 @max-2xl:px-4">
        <Header readOnly={readOnly} onUpload={props.onUpload} onNewDocument={props.onNewDocument} />
        {readOnly ? null : <WaitingForYou />}
        <PickUp />
        {readOnly ? (
          // Visitors who are only reading get the Read me itself: Home stays a readable front page.
          <ReadMe onOpen={replaceTab} />
        ) : (
          <>
            <div className="grid gap-x-4 gap-y-8 md:grid-cols-2">
              <AskTheAgent />
              <AboutWorkspace canEdit={!readOnly} />
            </div>
            <RecentActivity />
          </>
        )}
      </div>
    </div>
  );
}
