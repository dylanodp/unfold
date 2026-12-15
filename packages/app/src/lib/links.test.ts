import { describe, expect, it } from "vitest";

import { expandWikiLinks, linksIn, relativeHref, resolveWikiLink } from "./links";

const DOCS = ["README.md", "Business/Overview.md", "Business/02-road_map.md", "Research/Customer interviews.md"];

describe("links", () => {
  it("makes relative links", () => {
    expect(relativeHref("Business/Overview.md", "Business/02-road_map.md")).toBe("02-road_map.md");
    expect(relativeHref("Business/Overview.md", "Research/Customer interviews.md")).toBe("../Research/Customer%20interviews.md");
    expect(relativeHref("README.md", "Business/Overview.md")).toBe("Business/Overview.md");
  });
  it("resolves wiki links by path, file name or display name", () => {
    expect(resolveWikiLink("Business/Overview", DOCS)).toBe("Business/Overview.md");
    expect(resolveWikiLink("02-road_map", DOCS)).toBe("Business/02-road_map.md");
    expect(resolveWikiLink("road map", DOCS)).toBe("Business/02-road_map.md");
    expect(resolveWikiLink("missing", DOCS)).toBeNull();
  });
  it("expands wiki links outside code", () => {
    expect(expandWikiLinks("See [[Road map|the plan]] and `[[Overview]]`.", "README.md", DOCS)).toBe(
      "See [the plan](Business/02-road_map.md) and `[[Overview]]`.",
    );
  });
  it("finds the documents a page links to", () => {
    const text = "[a](../Research/Customer%20interviews.md) [b](https://x.y) [[Overview]] [c](#top)";
    expect([...linksIn(text, "Business/Overview.md", DOCS)]).toEqual(["Research/Customer interviews.md", "Business/Overview.md"]);
  });
});
