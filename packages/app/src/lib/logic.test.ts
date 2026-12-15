import { describe, expect, it } from "vitest";

import { parseRepo } from "../components/Dialogs";
import { diffLines } from "./diff";
import { fileKindOf, normalizePath } from "./paths";
import { effectiveTree } from "./store";

describe("normalizePath", () => {
  it("accepts relative paths", () => {
    expect(normalizePath(" /Notes/Plan.md ")).toBe("Notes/Plan.md");
    expect(normalizePath("a\\b.md")).toBe("a/b.md");
  });
  it("rejects paths that escape the workspace or touch .git", () => {
    for (const path of ["", "..", "../x", "a/../b", "a//b", ".git/config", "./a"]) {
      expect(normalizePath(path)).toBeNull();
    }
  });
});

describe("fileKindOf", () => {
  it("routes files to the right viewer", () => {
    expect(fileKindOf("a/B.MD")).toBe("markdown");
    expect(fileKindOf("x.pdf")).toBe("pdf");
    expect(fileKindOf("x.png")).toBe("image");
    expect(fileKindOf("notes.txt")).toBe("text");
    expect(fileKindOf("x.zip")).toBe("other");
  });
});

describe("parseRepo", () => {
  it("reads short names and GitHub URLs", () => {
    expect(parseRepo("owner/repo")).toEqual({ owner: "owner", repo: "repo" });
    expect(parseRepo("owner/repo@dev")).toEqual({ owner: "owner", repo: "repo", branch: "dev" });
    expect(parseRepo("https://github.com/owner/repo.git")).toEqual({ owner: "owner", repo: "repo" });
    expect(parseRepo("https://github.com/owner/repo/tree/main")).toEqual({ owner: "owner", repo: "repo", branch: "main" });
    expect(parseRepo("not a repo")).toBeNull();
  });
});

describe("diffLines", () => {
  it("marks added and removed lines", () => {
    expect(diffLines("a\nb\nc", "a\nB\nc")).toEqual([
      { kind: "same", text: "a" },
      { kind: "removed", text: "b" },
      { kind: "added", text: "B" },
      { kind: "same", text: "c" },
    ]);
  });
});

describe("effectiveTree", () => {
  it("adds new files with their folders and hides deleted ones", () => {
    const tree = effectiveTree(
      [
        { path: "a.md", kind: "file", sha: "1" },
        { path: "b.md", kind: "file", sha: "2" },
      ],
      {
        "b.md": { path: "b.md", content: null, baseSha: "2" },
        "Plans/c.md": { path: "Plans/c.md", content: "# C\n" },
      },
    );
    expect(tree.map((entry) => entry.path).sort()).toEqual(["Plans", "Plans/c.md", "a.md"]);
  });
});
