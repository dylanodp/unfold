import { useEffect, useState } from "react";

import { readingOrder } from "./documents";
import { linksIn } from "./links";
import { slugify } from "./markdown";
import { fileKindOf } from "./paths";
import { PROPOSALS_CHANGED } from "./specialTabs";
import { useWorkspace } from "./store";
import type { FileVersion } from "./types";

/**
 * What the app knows about a document beyond its text: when it last changed and by whom, its
 * headings, the pages that link to it, the workspace's open proposals, and the prompts the
 * "Ask the agent" actions send.
 */

const lastChangeCache = new Map<string, FileVersion | null>();

export const LANGUAGE_CODES: Record<string, string> = {
  English: "en",
  Spanish: "es",
  French: "fr",
  German: "de",
  Portuguese: "pt",
  Italian: "it",
  Dutch: "nl",
  Japanese: "ja",
  Korean: "ko",
  Chinese: "zh",
  Arabic: "ar",
  Hindi: "hi",
};

/** How many proposals are open, fetched once per workspace (anonymous API calls are scarce). */
const proposalCounts = new Map<string, number>();
export function useOpenProposalCount() {
  const source = useWorkspace((state) => state.source);
  const id = useWorkspace((state) => state.active.id);
  const [count, setCount] = useState(() => proposalCounts.get(id) ?? 0);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const changed = () => {
      proposalCounts.delete(id);
      setVersion((value) => value + 1);
    };
    window.addEventListener(PROPOSALS_CHANGED, changed);
    return () => window.removeEventListener(PROPOSALS_CHANGED, changed);
  }, [id]);
  useEffect(() => {
    if (!source?.proposals) return;
    const cached = proposalCounts.get(id);
    if (cached !== undefined) return setCount(cached);
    let cancelled = false;
    source.proposals
      .list("open")
      .then((list) => {
        proposalCounts.set(id, list.length);
        if (!cancelled) setCount(list.length);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [id, source, version]);
  return count;
}

/** Workspaces with more Markdown files than this search for backlinks only when asked. */
const AUTO_BACKLINK_LIMIT = 80;

/** The documents that link to `path`, found by reading every Markdown file (cached by the store). */
export function useBacklinks(path: string | null) {
  const tree = useWorkspace((state) => state.tree);
  const readFile = useWorkspace((state) => state.readFile);
  const changes = useWorkspace((state) => state.changes);
  const markdown = tree.filter((entry) => entry.kind === "file" && fileKindOf(entry.path) === "markdown").map((entry) => entry.path);
  const [requested, setRequested] = useState(false);
  const [found, setFound] = useState<{ path: string; links: string[] } | null>(null);
  const enabled = path !== null && fileKindOf(path) === "markdown" && (requested || markdown.length <= AUTO_BACKLINK_LIMIT);
  const key = markdown.join("\n");
  useEffect(() => {
    if (!enabled || !path) return;
    let cancelled = false;
    const documents = readingOrder(tree);
    void (async () => {
      const links: string[] = [];
      for (const other of markdown) {
        if (other === path) continue;
        const text: string = await readFile(other).catch(() => "");
        if (linksIn(text, other, documents).has(path)) links.push(other);
      }
      if (!cancelled) setFound({ path, links });
    })();
    return () => {
      cancelled = true;
    };
    // The file list and edits decide the result; tree identity changes too often.
  }, [enabled, path, key, changes, readFile]);
  return {
    links: found && found.path === path ? found.links : null,
    manual: path !== null && !enabled && fileKindOf(path) === "markdown",
    search: () => setRequested(true),
  };
}

/** The last published change to a file (undefined while loading, null if there is none). */
export function useLastChange(path: string | null) {
  const activeId = useWorkspace((state) => state.active.id);
  const source = useWorkspace((state) => state.source);
  const cacheKey = `${activeId}:${path}`;
  const [lastChange, setLastChange] = useState<FileVersion | null | undefined>(() => lastChangeCache.get(cacheKey));
  useEffect(() => {
    if (!source || !path) {
      setLastChange(undefined);
      return;
    }
    const cached = lastChangeCache.get(cacheKey);
    setLastChange(cached);
    if (cached !== undefined) return;
    let cancelled = false;
    source
      .history(path)
      .then((versions) => {
        lastChangeCache.set(cacheKey, versions[0] ?? null);
        if (!cancelled) setLastChange(versions[0] ?? null);
      })
      .catch(() => !cancelled && setLastChange(null));
    return () => {
      cancelled = true;
    };
  }, [cacheKey, path, source]);
  return lastChange;
}

export function relativeTime(iso: string): string {
  const seconds = (Date.now() - new Date(iso).getTime()) / 1000;
  if (seconds >= 0 && seconds < 45) return "just now";
  const units: [number, Intl.RelativeTimeFormatUnit][] = [
    [60, "second"],
    [60, "minute"],
    [24, "hour"],
    [30, "day"],
    [12, "month"],
    [Infinity, "year"],
  ];
  let value = seconds;
  for (const [size, unit] of units) {
    if (Math.abs(value) < size) return new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }).format(-Math.round(value), unit);
    value /= size;
  }
  return new Date(iso).toLocaleDateString();
}

/** Headings in the same order and with the same ids the reader gives them. */
export function outlineOf(markdown: string) {
  const used = new Map<string, number>();
  const headings: { id: string; text: string; depth: number }[] = [];
  let inFence = false;
  for (const line of markdown.split("\n")) {
    if (/^(```|~~~)/.test(line)) inFence = !inFence;
    const match = !inFence && line.match(/^(#{1,4})\s+(.+?)\s*#*\s*$/);
    if (!match) continue;
    const text = match[2]!.replace(/[*_`]/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
    const base = slugify(text) || "section";
    const count = used.get(base) ?? 0;
    used.set(base, count + 1);
    headings.push({ id: count === 0 ? base : `${base}-${count}`, text, depth: match[1]!.length });
  }
  return headings;
}

/** The prompts behind the header menu's agent actions (unchanged from the old details card). */
export const agentPrompts = {
  summarise: (path: string) => `Summarise ${path} in a few short bullet points.`,
  improve: (path: string) =>
    `Improve the writing in ${path}: clearer sentences, better flow, fixed grammar and spelling. Keep the meaning, structure, headings, links and tone. Edit the file, then list the main changes.`,
  translate: (path: string, language: string, canEdit: boolean) => {
    const target = path.replace(/(\.[^./]+)$/, `.${LANGUAGE_CODES[language] ?? language.toLowerCase()}$1`);
    return canEdit
      ? `Translate ${path} into ${language}. Save it as ${target}, keeping the Markdown structure, links and images as they are.`
      : `Translate ${path} into ${language}, keeping the Markdown structure.`;
  },
};

/** Words and reading time of Markdown or plain text. */
export function wordCount(text: string) {
  const words = text.replace(/[#*_>`|-]/g, " ").match(/\S+/g)?.length ?? 0;
  return { words, minutes: Math.max(1, Math.round(words / 230)) };
}

/** Re-renders every minute, so relative times ("2 minutes ago") stay true and agree with each other. */
export function useMinuteTick() {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => tick((n) => n + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);
}
