import { extensionOf, fileKindOf, nameOf, parentOf } from "./paths";
import type { TreeEntry } from "./types";

const README = /^(readme|index)\.(md|markdown|mdx)$/i;

/** Files a reader thinks of as documents, as opposed to assets, data and code. */
export const isDocument = (path: string) => ["markdown", "pdf", "word"].includes(fileKindOf(path));

/**
 * A reader-friendly name: no extension, no ordering prefix ("01-"), spaces for dashes and
 * underscores. A README takes its folder's name ("Read me" at the root).
 */
export function displayName(path: string): string {
  const name = nameOf(path);
  if (README.test(name)) return parentOf(path) ? displayName(parentOf(path)) : "Read me";
  const extension = extensionOf(name);
  const base = extension ? name.slice(0, -(extension.length + 1)) : name;
  const cleaned = base.replace(/^\d+[-_. ]+(?=\S)/, "").replace(/[-_]+/g, " ").trim() || base;
  return cleaned === cleaned.toLowerCase() ? cleaned[0]!.toUpperCase() + cleaned.slice(1) : cleaned;
}

/**
 * What the sidebar's Documents tab lists: documents plus the images, spreadsheets, video and audio
 * that go with them. Code and configuration stay in the Files tab. Reading order still covers
 * documents only.
 */
export const isListedInDocuments = (path: string) =>
  isDocument(path) || ["image", "csv", "excel", "video", "audio"].includes(fileKindOf(path));

/** Only files that pass `include` (documents by default), and the folders that hold them. */
export function documentEntries(entries: ReadonlyArray<TreeEntry>, include: (path: string) => boolean = isDocument): TreeEntry[] {
  const files = entries.filter((entry) => entry.kind === "file" && include(entry.path));
  const folders = new Set<string>();
  for (const file of files) {
    for (let parent = parentOf(file.path); parent; parent = parentOf(parent)) folders.add(parent);
  }
  return [...entries.filter((entry) => entry.kind === "dir" && folders.has(entry.path)), ...files];
}

/**
 * Documents in reading order: each folder's README first, then its files, then its subfolders,
 * names compared the way people number things ("2" before "10").
 */
export function readingOrder(entries: ReadonlyArray<TreeEntry>): string[] {
  const docs = documentEntries(entries);
  const compare = (a: string, b: string) => nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true });
  const walk = (folder: string): string[] => {
    const files = docs
      .filter((entry) => entry.kind === "file" && parentOf(entry.path) === folder)
      .map((entry) => entry.path)
      .sort((a, b) => (README.test(nameOf(a)) ? -1 : README.test(nameOf(b)) ? 1 : compare(a, b)));
    const folders = docs
      .filter((entry) => entry.kind === "dir" && parentOf(entry.path) === folder)
      .map((entry) => entry.path)
      .sort(compare);
    return [...files, ...folders.flatMap(walk)];
  };
  return walk("");
}

/** The documents before and after `path` in reading order. */
export function neighbours(entries: ReadonlyArray<TreeEntry>, path: string) {
  const order = readingOrder(entries);
  const index = order.indexOf(path);
  if (index < 0) return { previous: null, next: null };
  return { previous: order[index - 1] ?? null, next: order[index + 1] ?? null };
}

/**
 * Slides from a Markdown document: split on `---` lines (outside code), or before each
 * top-level heading when there are none.
 */
export function slidesOf(markdown: string): string[] {
  const body = markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
  const lines = body.split(/\r?\n/);
  const byRule: string[][] = [[]];
  const byHeading: string[][] = [[]];
  let fence: string | null = null;
  for (const line of lines) {
    const marker = /^\s*(```+|~~~+)/.exec(line)?.[1];
    if (marker && (fence === null || marker.startsWith(fence))) fence = fence === null ? marker : null;
    if (fence === null && !marker && /^\s*---+\s*$/.test(line)) byRule.push([]);
    else byRule.at(-1)!.push(line);
    if (fence === null && /^#{1,2}\s/.test(line) && byHeading.at(-1)!.some((text) => text.trim())) byHeading.push([]);
    byHeading.at(-1)!.push(line);
  }
  const chosen = byRule.length > 1 ? byRule : byHeading;
  return chosen.map((slide) => slide.join("\n").trim()).filter(Boolean);
}
