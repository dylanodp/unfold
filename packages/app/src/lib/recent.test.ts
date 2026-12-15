import { describe, expect, it } from "vitest";

import { addRecent, pruneRecent, RECENT_LIMIT } from "./recent";

describe("recent files", () => {
  it("puts the file just opened first, without duplicates", () => {
    let list = addRecent([], "a.md", 1);
    list = addRecent(list, "b.md", 2);
    list = addRecent(list, "a.md", 3);
    expect(list).toEqual([
      { path: "a.md", openedAt: 3 },
      { path: "b.md", openedAt: 2 },
    ]);
  });

  it(`keeps at most ${RECENT_LIMIT} files, dropping the oldest`, () => {
    let list = addRecent([], "file-0.md", 0);
    for (let i = 1; i < 20; i++) list = addRecent(list, `file-${i}.md`, i);
    expect(list).toHaveLength(RECENT_LIMIT);
    expect(list[0]!.path).toBe("file-19.md");
    expect(list.at(-1)!.path).toBe(`file-${20 - RECENT_LIMIT}.md`);
  });

  it("drops files that are no longer in the workspace", () => {
    const list = [
      { path: "kept.md", openedAt: 3 },
      { path: "deleted.md", openedAt: 2 },
      { path: "also-kept.pdf", openedAt: 1 },
    ];
    const tree = new Set(["kept.md", "also-kept.pdf"]);
    expect(pruneRecent(list, (path) => tree.has(path)).map((entry) => entry.path)).toEqual(["kept.md", "also-kept.pdf"]);
  });
});
