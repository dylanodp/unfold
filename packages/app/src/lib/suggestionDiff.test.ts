import { describe, expect, it } from "vitest";

import { assemble, markedSuggestion, splitBlocks, suggestionCount, suggestionParts } from "./suggestionDiff";

const before = `# Title

Intro paragraph.

1. Finalise the roadmap
2. Document procedures
3. Interview customers

\`\`\`js
const a = 1;

const b = 2;
\`\`\`

Closing line.
`;

const after = `# Title

Intro paragraph.

1. Finalise the roadmap by 31 January
2. Document procedures
3. Interview ten customers before the planning day

\`\`\`js
const a = 1;

const b = 2;
\`\`\`

A new closing line.
`;

describe("agent suggestions", () => {
  it("splits at blank lines but keeps fenced code whole", () => {
    const blocks = splitBlocks(before);
    // Title, intro, three list items, code, closing line.
    expect(blocks).toHaveLength(7);
    expect(blocks.join("")).toBe(before);
    expect(blocks[5]).toContain("const b = 2;");
  });

  it("finds each changed run of blocks as one suggestion", () => {
    // Two list items and the closing line.
    expect(suggestionCount(before, after)).toBe(3);
    expect(suggestionCount(after, after)).toBe(0);
  });

  it("puts the document back together exactly, whichever side each suggestion takes", () => {
    const parts = suggestionParts(before, after);
    expect(assemble(parts, () => "after")).toBe(after);
    expect(assemble(parts, () => "before")).toBe(before);
    const mixed = assemble(parts, (index) => (index === 0 ? "after" : "before"));
    expect(mixed).toContain("by 31 January");
    expect(mixed).toContain("3. Interview customers");
    expect(mixed).toContain("Closing line.");
    expect(mixed).not.toContain("A new closing line.");
  });

  it("marks changed words and keeps list markers outside the marks", () => {
    const shown = markedSuggestion("1. Finalise the roadmap\n2. Document procedures\n", "1. Finalise the roadmap by 31 January\n2. Document procedures\n");
    expect(shown).toBe("1. Finalise the roadmap<ins> by 31 January</ins>\n2. Document procedures\n");
    expect(markedSuggestion("Old line.\n", "")).toBe("<del>Old line.</del>\n");
    expect(markedSuggestion("- one\n", "- one\n- two\n")).toBe("- one\n- <ins>two</ins>\n");
  });
});
