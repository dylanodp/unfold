import { displayName } from "./documents";
import { extensionOf, nameOf, parentOf, resolveLink } from "./paths";

/** A link from the document at `from` to `to`, relative, each segment URL-encoded. */
export function relativeHref(from: string, to: string): string {
  const fromParts = parentOf(from).split("/").filter(Boolean);
  const toParts = to.split("/");
  let shared = 0;
  while (shared < fromParts.length && shared < toParts.length - 1 && fromParts[shared] === toParts[shared]) shared++;
  const up = fromParts.slice(shared).map(() => "..");
  return [...up, ...toParts.slice(shared)].map((segment) => (segment === ".." ? segment : encodeURIComponent(segment))).join("/");
}

const withoutExtension = (path: string) => {
  const name = nameOf(path);
  const extension = extensionOf(name);
  return extension ? name.slice(0, -(extension.length + 1)) : name;
};

/**
 * Finds the document a wiki link (`[[Name]]`, `[[folder/Name]]`) points at: an exact path, then a
 * file name, then a reader-friendly name, ignoring case. Null when nothing matches.
 */
export function resolveWikiLink(name: string, documents: ReadonlyArray<string>): string | null {
  const wanted = name.trim().toLowerCase();
  if (!wanted) return null;
  return (
    documents.find((path) => path.toLowerCase() === wanted || path.toLowerCase().replace(/\.(md|markdown)$/, "") === wanted) ??
    documents.find((path) => withoutExtension(path).toLowerCase() === wanted) ??
    documents.find((path) => displayName(path).toLowerCase() === wanted) ??
    null
  );
}

const WIKI_LINK = /\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g;

/** Rewrites `[[wiki links]]` outside code into Markdown links, so any Markdown renderer shows them. */
export function expandWikiLinks(markdown: string, from: string, documents: ReadonlyArray<string>): string {
  if (!markdown.includes("[[")) return markdown;
  const parts = markdown.split(/(^(?:```|~~~)[\s\S]*?^(?:```|~~~)|`[^`\n]*`)/m);
  return parts
    .map((part, index) =>
      index % 2 === 1
        ? part
        : part.replace(WIKI_LINK, (whole, target: string, label?: string) => {
            const path = resolveWikiLink(target, documents);
            return path ? `[${(label ?? target).trim()}](${relativeHref(from, path)})` : whole;
          }),
    )
    .join("");
}

/** Workspace paths that `markdown` (the document at `from`) links to, by Markdown or wiki link. */
export function linksIn(markdown: string, from: string, documents: ReadonlyArray<string>): Set<string> {
  const found = new Set<string>();
  for (const match of markdown.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
    const href = match[1]!;
    if (/^[a-z][a-z0-9+.-]*:|^\/\/|^#/i.test(href)) continue;
    const target = resolveLink(from, href);
    if (target) found.add(target);
  }
  for (const match of markdown.matchAll(WIKI_LINK)) {
    const target = resolveWikiLink(match[1]!, documents);
    if (target) found.add(target);
  }
  return found;
}
