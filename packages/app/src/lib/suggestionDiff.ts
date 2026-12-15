import { diffLines } from "./diff";

/**
 * The agent's suggestions for one Markdown document, as blocks (paragraphs, lists, headings,
 * code blocks) that are the same on both sides or that changed. Each changed run of blocks is
 * one suggestion, which can be accepted or rejected on its own. Blocks keep the blank lines
 * after them, so putting a document back together changes nothing outside a suggestion.
 */
export type SuggestionPart =
  | { readonly kind: "same"; readonly text: string }
  | { readonly kind: "change"; readonly index: number; readonly before: string; readonly after: string };

/** Splits Markdown into blocks at blank lines, keeping fenced code blocks whole. */
export function splitBlocks(text: string): string[] {
  const blocks: string[] = [];
  let current = "";
  let fence: string | null = null;
  let afterBlank = false;
  for (const line of text.split(/(?<=\n)/)) {
    const bare = line.replace(/\r?\n$/, "");
    const blank = fence === null && bare.trim() === "";
    // The first content line after blank lines starts a new block.
    if (!blank && afterBlank) {
      blocks.push(current);
      current = "";
      afterBlank = false;
    }
    const fenceMatch = bare.match(/^\s*(```+|~~~+)/);
    if (fenceMatch) {
      if (fence === null) fence = fenceMatch[1]!.slice(0, 3);
      else if (bare.trim().startsWith(fence)) fence = null;
    }
    current += line;
    if (blank && current.trim()) afterBlank = true;
  }
  if (current) blocks.push(current);
  return blocks.flatMap(splitListItems);
}

const TOP_LEVEL_ITEM = /^(?:[-*+]|\d+[.)])\s/;

/** A list becomes one block per top-level item, so each item's change is its own suggestion. */
function splitListItems(block: string): string[] {
  if (!TOP_LEVEL_ITEM.test(block)) return [block];
  const items: string[] = [];
  for (const line of block.split(/(?<=\n)/)) {
    if (TOP_LEVEL_ITEM.test(line) || items.length === 0) items.push(line);
    else items[items.length - 1] += line;
  }
  return items;
}

/** Whether a block is one item of a list (shown without the gap between separate lists). */
export const isListItem = (block: string) => TOP_LEVEL_ITEM.test(block);

const key = (block: string) => block.trim();

/** Same and changed parts, in document order. */
export function suggestionParts(before: string, after: string): SuggestionPart[] {
  const a = splitBlocks(before);
  const b = splitBlocks(after);
  // diffLines compares lines; give it one "line" per block (newlines swapped for a placeholder).
  const encode = (blocks: string[]) => blocks.map((block) => key(block).replace(/\n/g, "\u0000")).join("\n");
  const rows = diffLines(encode(a), encode(b));
  const parts: SuggestionPart[] = [];
  let ia = 0;
  let ib = 0;
  let pending: { before: string; after: string } | null = null;
  let index = 0;
  const flush = () => {
    if (!pending) return;
    parts.push({ kind: "change", index: index++, ...pending });
    pending = null;
  };
  for (const row of rows) {
    if (row.kind === "same") {
      flush();
      // Unchanged text is taken from the new side, which is what the document holds now.
      parts.push({ kind: "same", text: b[ib]! });
      ia++;
      ib++;
    } else if (row.kind === "removed") {
      pending ??= { before: "", after: "" };
      pending.before += a[ia++]!;
    } else {
      pending ??= { before: "", after: "" };
      pending.after += b[ib++]!;
    }
  }
  flush();
  return parts;
}

/** The number of separate suggestions between two versions. */
export const suggestionCount = (before: string, after: string) =>
  suggestionParts(before, after).filter((part) => part.kind === "change").length;

/** The document with each suggestion taken from `before` or `after` as `choose` says. */
export function assemble(parts: ReadonlyArray<SuggestionPart>, choose: (index: number) => "before" | "after"): string {
  return parts.map((part) => (part.kind === "same" ? part.text : choose(part.index) === "before" ? part.before : part.after)).join("");
}

// ---- Showing a suggestion: one Markdown text with <del> and <ins> around what changed.

/** List markers, checkboxes, heading hashes and quote marks stay outside the marks. */
const LINE_PREFIX = /^(\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?|\s*#{1,6}\s+|\s*>\s?|\s*)/;

const splitPrefix = (line: string) => {
  const prefix = line.match(LINE_PREFIX)?.[0] ?? "";
  return { prefix, rest: line.slice(prefix.length) };
};

const wrap = (tag: "ins" | "del", text: string) => (text.trim() ? `<${tag}>${text}</${tag}>` : tag === "ins" ? text : "");

/** One line from an old and a new line: unchanged words plain, removed in <del>, added in <ins>. */
function mergeLine(before: string, after: string): string {
  const left = splitPrefix(before);
  const right = splitPrefix(after);
  const a = left.rest.split(/(\s+)/).filter(Boolean);
  const b = right.rest.split(/(\s+)/).filter(Boolean);
  let out = right.prefix;
  let removed = "";
  let added = "";
  const flush = () => {
    out += wrap("del", removed) + wrap("ins", added);
    removed = "";
    added = "";
  };
  for (const row of diffLines(a.join("\n"), b.join("\n"))) {
    if (row.kind === "same") {
      flush();
      out += row.text;
    } else if (row.kind === "removed") removed += row.text;
    else added += row.text;
  }
  flush();
  return out;
}

const markLine = (tag: "ins" | "del", line: string) => {
  if (!line.trim()) return line;
  const { prefix, rest } = splitPrefix(line);
  return `${prefix}<${tag}>${rest}</${tag}>`;
};

/** Blocks shown whole (old in red, new in green), since marks inside them would be shown literally. */
export const isWholeBlock = (text: string) => /^\s*(```|~~~|<[a-z!]|\|)/i.test(text) || /^---\r?\n/.test(text);

/** The Markdown to show for a changed run of blocks, with <del>/<ins> marks. */
export function markedSuggestion(before: string, after: string): string {
  const a = before.trim().split("\n");
  const b = after.trim().split("\n");
  const lines: string[] = [];
  let removed: string[] = [];
  let added: string[] = [];
  const flush = () => {
    const paired = Math.min(removed.length, added.length);
    for (let i = 0; i < paired; i++) lines.push(mergeLine(removed[i]!, added[i]!));
    for (const line of removed.slice(paired)) lines.push(markLine("del", line));
    for (const line of added.slice(paired)) lines.push(markLine("ins", line));
    removed = [];
    added = [];
  };
  for (const row of diffLines(a.join("\n"), b.join("\n"))) {
    if (row.kind === "same") {
      flush();
      lines.push(row.text);
    } else if (row.kind === "removed") removed.push(row.text);
    else added.push(row.text);
  }
  flush();
  return `${lines.join("\n")}\n`;
}
