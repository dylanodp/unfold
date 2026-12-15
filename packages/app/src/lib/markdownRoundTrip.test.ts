// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { describe, expect, it } from "vitest";

import { DOCUMENT_EXTENSIONS } from "./markdownExtensions";
import { TEMPLATES } from "./templates";

const roundTrip = (markdown: string) => {
  const editor = new Editor({ extensions: DOCUMENT_EXTENSIONS, content: markdown, contentType: "markdown" });
  // Throws if the parsed document breaks the schema (the editor would fail on the first edit).
  editor.state.doc.check();
  const out = `${editor.getMarkdown().trim()}\n`;
  editor.destroy();
  return out;
};

const DOCS: Record<string, string> = {
  headings: "# Title\n\nIntro paragraph.\n\n## Section\n\nText.\n",
  lists: "- one\n- two\n\n1. first\n2. second\n",
  tasks: "- [x] done\n- [ ] todo\n",
  table: "| Quarter | Focus |\n| --- | --- |\n| Q1 | Discovery |\n",
  inline: "Some **bold**, *italic*, ~~struck~~ and `code` with a [link](https://example.com).\n",
  quote: "> A quote\n",
  code: "```js\nconst a = 1;\n```\n",
  image: "Before.\n\n![Cover art](../Assets/cover.svg)\n\nInline ![icon](icon.png \"Icon\") in text.\n",
  wikiLinks: "See [[Roadmap]] and [[Business/Overview|the overview]], not `[[code]]`.\n",
  softWrap: "A paragraph that is wrapped\nacross two lines in the source.\n",
};

describe("rich editor Markdown round trip", () => {
  it("aligns table columns, which is the only rewrite of a simple table", () => {
    expect(roundTrip(DOCS.table!)).toBe(
      "| Quarter | Focus     |\n| ------- | --------- |\n| Q1      | Discovery |\n",
    );
  });

  for (const [name, markdown] of Object.entries(DOCS).filter(([name]) => name !== "table")) {
    it(`keeps ${name}`, () => {
      expect(roundTrip(markdown)).toBe(markdown);
    });
  }
});

describe("templates", () => {
  for (const template of TEMPLATES) {
    it(`inserts ${template.id} into a document`, () => {
      const editor = new Editor({ extensions: DOCUMENT_EXTENSIONS, content: "# Notes\n\n", contentType: "markdown" });
      expect(editor.commands.insertContent(template.markdown(), { contentType: "markdown" })).toBe(true);
      expect(editor.getMarkdown()).toContain("###");
      editor.destroy();
    });
  }
});
