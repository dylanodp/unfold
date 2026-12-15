import { describe, expect, it } from "vitest";

import { parsePatch, unifiedPatch, wordDiff } from "./diff";

describe("patches", () => {
  const before = ["# Title", "one", "two", "three", "four", "five", "six", "seven", "eight"].join("\n");
  const after = ["# Title", "one", "TWO", "three", "four", "five", "six", "seven", "eight", "nine"].join("\n");
  it("writes hunks GitHub-style and reads them back with line numbers", () => {
    const patch = unifiedPatch(before, after, 1);
    expect(patch).toBe("@@ -2,3 +2,3 @@\n one\n-two\n+TWO\n three\n@@ -9,1 +9,2 @@\n eight\n+nine");
    const lines = parsePatch(patch);
    expect(lines.filter((line) => line.kind === "added").map((line) => line.newLine)).toEqual([3, 10]);
    expect(lines.find((line) => line.kind === "removed")?.oldLine).toBe(3);
  });
  it("marks changed words", () => {
    const { before: left, after: right } = wordDiff("Ship the beta in May", "Ship the public beta in June");
    expect(left.filter((s) => s.changed).map((s) => s.text)).toEqual(["May"]);
    expect(right.filter((s) => s.changed).map((s) => s.text.trim()).filter(Boolean)).toEqual(["public", "June"]);
  });
});
