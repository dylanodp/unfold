import { describe, expect, it } from "vitest";

import { resolveLink } from "./paths";
import { parseRoute, repoUrl, routeTab } from "./router";
import { HOME_TAB } from "./specialTabs";
import { firstHeading, summarize } from "./summary";

describe("routes", () => {
  it("reads GitHub-shaped paths", () => {
    expect(parseRoute("/")).toEqual({ kind: "home" });
    expect(parseRoute("/gh/acme/docs")).toEqual({ kind: "repo", owner: "acme", repo: "docs", ref: null, path: null, view: null });
    expect(parseRoute("/gh/acme/docs/blob/main/Strategy/Plan%20A.md")).toEqual({
      kind: "repo",
      owner: "acme",
      repo: "docs",
      ref: "main",
      path: "Strategy/Plan A.md",
      view: "blob",
    });
    expect(parseRoute("/gh/acme/docs/tree/dev/notes")).toMatchObject({ ref: "dev", path: "notes", view: "tree" });
  });

  it("opens Home at a workspace's root URL, and the file otherwise", () => {
    expect(routeTab(parseRoute("/gh/acme/docs"))).toBe(HOME_TAB);
    expect(routeTab(parseRoute("/gh/acme/docs/tree/main"))).toBe(HOME_TAB);
    expect(routeTab(parseRoute("/gh/acme/docs/blob/main/README.md"))).toBe("README.md");
    expect(routeTab(parseRoute("/"))).toBe(HOME_TAB);
  });

  it("builds the same paths back", () => {
    expect(repoUrl({ owner: "acme", repo: "docs" })).toBe("/gh/acme/docs");
    expect(repoUrl({ owner: "acme", repo: "docs", ref: "main", path: "Strategy/Plan A.md" })).toBe(
      "/gh/acme/docs/blob/main/Strategy/Plan%20A.md",
    );
    expect(repoUrl({ owner: "acme", repo: "docs", ref: "main", path: "notes", view: "tree" })).toBe("/gh/acme/docs/tree/main/notes");
  });
});

describe("resolveLink", () => {
  it("resolves relative and root-relative links inside the repository", () => {
    expect(resolveLink("a/b/doc.md", "../c/other.md")).toBe("a/c/other.md");
    expect(resolveLink("a/b/doc.md", "./img/x.png")).toBe("a/b/img/x.png");
    expect(resolveLink("a/b/doc.md", "/top.md#intro")).toBe("top.md");
    expect(resolveLink("a/doc.md", "../../escape.md")).toBeNull();
    expect(resolveLink("doc.md", "My%20File.md")).toBe("My File.md");
  });
});

describe("previews", () => {
  it("takes the title and first paragraph", () => {
    const markdown = "---\ntitle: x\n---\n# Charter\n\n![logo](l.png)\n\nThe **foundation** supports [writers](a.md).\n\n## More";
    expect(firstHeading(markdown)).toBe("Charter");
    expect(summarize(markdown)).toBe("The foundation supports writers.");
  });
});

describe("summarize", () => {
  it("skips badge rows", () => {
    const markdown = "# Core\n\n[![CI](https://x/badge.svg)](https://x/ci) [![Nightly](https://x/n.svg)](https://x/n)\n\nShared libraries for the foundation.\n";
    expect(summarize(markdown)).toBe("Shared libraries for the foundation.");
  });
});
