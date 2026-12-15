// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { renderMarkdown } from "./markdown";

describe("renderMarkdown", () => {
  it("sanitizes HTML and rewrites workspace links and images", () => {
    const { html, headings } = renderMarkdown(
      "# Title\n\n## Part one\n\n[next](../b/next.md) [site](https://example.com)\n\n![x](img.png)\n\n<script>alert(1)</script><img src=x onerror=alert(1)>",
      {
        path: "docs/a/page.md",
        linkHref: (path) => `/gh/o/r/blob/main/${path}`,
        imageUrl: (path) => `https://raw.example/${path}`,
      },
    );
    expect(html).not.toContain("<script");
    expect(html).not.toContain("onerror");
    expect(html).toContain('href="/gh/o/r/blob/main/docs/b/next.md"');
    expect(html).toContain('data-workspace-path="docs/b/next.md"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('src="https://raw.example/docs/a/img.png"');
    expect(headings.map((heading) => heading.id)).toEqual(["title", "part-one"]);
  });
});
