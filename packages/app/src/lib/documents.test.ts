import { describe, expect, it } from "vitest";

import { displayName, documentEntries, neighbours, readingOrder, slidesOf } from "./documents";
import type { TreeEntry } from "./types";

const file = (path: string): TreeEntry => ({ path, kind: "file" });
const dir = (path: string): TreeEntry => ({ path, kind: "dir" });

describe("displayName", () => {
  it("cleans file names", () => {
    expect(displayName("docs/02-getting_started.md")).toBe("Getting started");
    expect(displayName("docs/API Reference.md")).toBe("API Reference");
    expect(displayName("guides/README.md")).toBe("Guides");
    expect(displayName("README.md")).toBe("Read me");
    expect(displayName("2024.md")).toBe("2024");
  });
});

describe("reading order", () => {
  const tree = [dir("b"), dir("assets"), file("assets/logo.png"), file("b/10-last.md"), file("b/2-second.md"), file("b/README.md"), file("a.md"), file("README.md")];
  it("keeps documents and the folders that hold them", () => {
    expect(documentEntries(tree).map((entry) => entry.path)).toEqual(["b", "b/10-last.md", "b/2-second.md", "b/README.md", "a.md", "README.md"]);
  });
  it("orders READMEs first and numbers naturally", () => {
    expect(readingOrder(tree)).toEqual(["README.md", "a.md", "b/README.md", "b/2-second.md", "b/10-last.md"]);
    expect(neighbours(tree, "b/README.md")).toEqual({ previous: "a.md", next: "b/2-second.md" });
    expect(neighbours(tree, "README.md").previous).toBeNull();
  });
});

describe("slidesOf", () => {
  it("splits on rules outside code and front matter", () => {
    expect(slidesOf("---\ntitle: x\n---\n# One\n\n---\n\n# Two\n```\n---\n```")).toEqual(["# One", "# Two\n```\n---\n```"]);
  });
  it("falls back to headings", () => {
    expect(slidesOf("# Title\nintro\n## A\ntext\n## B")).toEqual(["# Title\nintro", "## A\ntext", "## B"]);
  });
});
