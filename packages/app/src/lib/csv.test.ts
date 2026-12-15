import { describe, expect, it } from "vitest";

import { parseDelimited, serializeDelimited } from "./csv";

describe("CSV", () => {
  it("parses quotes, doubled quotes and newlines inside fields", () => {
    expect(parseDelimited('a,b\n"x, y","he said ""hi"""\n"multi\nline",2\n')).toEqual([
      ["a", "b"],
      ["x, y", 'he said "hi"'],
      ["multi\nline", "2"],
    ]);
  });
  it("round-trips", () => {
    const rows = [["Name", "Note"], ["A", "has, comma"], ["B", 'quote "q"']];
    expect(parseDelimited(serializeDelimited(rows))).toEqual(rows);
    expect(parseDelimited("a\tb\n1\t2\n", "\t")).toEqual([["a", "b"], ["1", "2"]]);
  });
});
