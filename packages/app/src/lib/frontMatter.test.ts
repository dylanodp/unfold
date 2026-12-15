import { describe, expect, it } from "vitest";

import { joinFrontMatter, readProperties, renameProperty, splitFrontMatter, writeProperty } from "./frontMatter";

const DOC = "---\ntitle: Launch plan # working title\ntags: [launch, q3]\ndraft: true\nauthor:\n  name: Sam\n---\n\n# Launch\n";

describe("front matter", () => {
  it("splits and joins without changing the document", () => {
    const { frontMatter, body } = splitFrontMatter(DOC);
    expect(body).toBe("# Launch\n");
    expect(joinFrontMatter(frontMatter, body)).toBe(DOC);
    expect(splitFrontMatter("# No front matter\n")).toEqual({ frontMatter: null, body: "# No front matter\n" });
  });
  it("reads properties", () => {
    const { properties } = readProperties(splitFrontMatter(DOC).frontMatter!);
    expect(properties.map((p) => [p.key, p.value, p.editable])).toEqual([
      ["title", "Launch plan", true],
      ["tags", ["launch", "q3"], true],
      ["draft", "true", true],
      ["author", '{"name":"Sam"}', false],
    ]);
  });
  it("writes one property and keeps comments", () => {
    const fm = splitFrontMatter(DOC).frontMatter!;
    const next = writeProperty(fm, "title", "Launch");
    expect(next).toContain("title: Launch # working title");
    expect(writeProperty(fm, "order", "2")).toContain("order: 2");
    expect(writeProperty(fm, "draft", null)).not.toContain("draft");
    expect(renameProperty(fm, "title", "name")).toContain("name: Launch plan");
  });
  it("reports broken YAML", () => {
    expect(readProperties("title: [unclosed\n").error).toBeTruthy();
  });
});
