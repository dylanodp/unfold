export interface DiffLine {
  readonly kind: "same" | "added" | "removed";
  readonly text: string;
}

/** A line diff (longest common subsequence); fine for documents up to a few thousand lines. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before.split("\n");
  const b = after.split("\n");
  const rows = a.length + 1;
  const cols = b.length + 1;
  const table = new Uint32Array(rows * cols);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i * cols + j] =
        a[i] === b[j]
          ? table[(i + 1) * cols + j + 1]! + 1
          : Math.max(table[(i + 1) * cols + j]!, table[i * cols + j + 1]!);
    }
  }
  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      lines.push({ kind: "same", text: a[i]! });
      i++;
      j++;
    } else if (table[(i + 1) * cols + j]! >= table[i * cols + j + 1]!) {
      lines.push({ kind: "removed", text: a[i++]! });
    } else {
      lines.push({ kind: "added", text: b[j++]! });
    }
  }
  while (i < a.length) lines.push({ kind: "removed", text: a[i++]! });
  while (j < b.length) lines.push({ kind: "added", text: b[j++]! });
  return lines;
}

export interface PatchLine {
  readonly kind: "hunk" | "same" | "added" | "removed";
  readonly text: string;
  /** Line numbers in the old and new file (GitHub's LEFT and RIGHT sides). */
  readonly oldLine?: number;
  readonly newLine?: number;
}

/** Reads unified diff hunks (GitHub's `patch`) into numbered lines. */
export function parsePatch(patch: string): PatchLine[] {
  const lines: PatchLine[] = [];
  let oldLine = 0;
  let newLine = 0;
  for (const raw of patch.split("\n")) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(raw);
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      lines.push({ kind: "hunk", text: hunk[3]?.trim() ?? "" });
    } else if (raw.startsWith("+")) lines.push({ kind: "added", text: raw.slice(1), newLine: newLine++ });
    else if (raw.startsWith("-")) lines.push({ kind: "removed", text: raw.slice(1), oldLine: oldLine++ });
    else if (raw.startsWith("\\")) continue;
    else if (lines.length > 0) lines.push({ kind: "same", text: raw.slice(1), oldLine: oldLine++, newLine: newLine++ });
  }
  return lines;
}

/** Unified diff hunks between two texts, with `context` unchanged lines around each change. */
export function unifiedPatch(before: string, after: string, context = 3): string {
  const lines = diffLines(before, after);
  const numbered: { line: DiffLine; oldLine: number; newLine: number }[] = [];
  let oldLine = 1;
  let newLine = 1;
  for (const line of lines) {
    numbered.push({ line, oldLine, newLine });
    if (line.kind !== "added") oldLine++;
    if (line.kind !== "removed") newLine++;
  }
  const changed = numbered.map((entry, index) => (entry.line.kind === "same" ? -1 : index)).filter((index) => index >= 0);
  if (changed.length === 0) return "";
  const hunks: [number, number][] = [];
  for (const index of changed) {
    const start = Math.max(0, index - context);
    const end = Math.min(numbered.length - 1, index + context);
    const last = hunks.at(-1);
    if (last && start <= last[1] + 1) last[1] = Math.max(last[1], end);
    else hunks.push([start, end]);
  }
  return hunks
    .map(([start, end]) => {
      const slice = numbered.slice(start, end + 1);
      const oldCount = slice.filter((entry) => entry.line.kind !== "added").length;
      const newCount = slice.filter((entry) => entry.line.kind !== "removed").length;
      const header = `@@ -${slice[0]!.oldLine},${oldCount} +${slice[0]!.newLine},${newCount} @@`;
      const body = slice.map(({ line }) => `${line.kind === "added" ? "+" : line.kind === "removed" ? "-" : " "}${line.text}`);
      return [header, ...body].join("\n");
    })
    .join("\n");
}

export interface WordSegment {
  readonly text: string;
  readonly changed: boolean;
}

/** Words that differ between an old and a new line, so a reworded sentence shows what changed. */
export function wordDiff(before: string, after: string): { before: WordSegment[]; after: WordSegment[] } {
  const a = before.split(/(\s+)/);
  const b = after.split(/(\s+)/);
  const lines = diffLines(a.join("\n"), b.join("\n"));
  const left: WordSegment[] = [];
  const right: WordSegment[] = [];
  for (const line of lines) {
    if (line.kind !== "added") left.push({ text: line.text, changed: line.kind === "removed" });
    if (line.kind !== "removed") right.push({ text: line.text, changed: line.kind === "added" });
  }
  return { before: left, after: right };
}
