import { fileKindOf } from "./paths";
import { effectiveTree, useWorkspace } from "./store";

export interface SearchHit {
  readonly path: string;
  readonly line: number;
  readonly before: string;
  readonly match: string;
  readonly after: string;
}

const MAX_FILES = 400;
const MAX_HITS = 80;

/** Case-insensitive search through the workspace's text files, including uncommitted edits. */
export async function searchFiles(
  query: string,
  onProgress: (hits: SearchHit[], searched: number, total: number) => void,
  signal: AbortSignal,
): Promise<SearchHit[]> {
  const needle = query.trim().toLowerCase();
  const { tree, changes, readFile } = useWorkspace.getState();
  const files = effectiveTree(tree, changes)
    .filter((entry) => entry.kind === "file" && ["markdown", "text"].includes(fileKindOf(entry.path)))
    .filter((entry) => (entry.size ?? 0) < 512 * 1024)
    .map((entry) => entry.path)
    .sort()
    .slice(0, MAX_FILES);
  const hits: SearchHit[] = [];
  if (!needle) return hits;
  let searched = 0;
  // A few files at a time keeps the browser responsive and stays polite to GitHub.
  for (let index = 0; index < files.length && hits.length < MAX_HITS; index += 6) {
    if (signal.aborted) break;
    const batch = files.slice(index, index + 6);
    const texts = await Promise.all(batch.map((path) => readFile(path).catch(() => "")));
    batch.forEach((path, offset) => {
      const lines = texts[offset]!.split("\n");
      const name = path.toLowerCase();
      if (name.includes(needle) && hits.length < MAX_HITS) {
        hits.push({ path, line: 0, before: "", match: "", after: "" });
      }
      lines.forEach((text, lineIndex) => {
        if (hits.length >= MAX_HITS) return;
        const at = text.toLowerCase().indexOf(needle);
        if (at < 0) return;
        hits.push({
          path,
          line: lineIndex + 1,
          before: text.slice(Math.max(0, at - 40), at),
          match: text.slice(at, at + needle.length),
          after: text.slice(at + needle.length, at + needle.length + 80),
        });
      });
    });
    searched += batch.length;
    onProgress([...hits], searched, files.length);
  }
  return hits;
}
