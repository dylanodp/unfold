import { mergeAttributes, Node } from "@tiptap/core";
import { Image } from "@tiptap/extension-image";
import { Paragraph } from "@tiptap/extension-paragraph";
import { TableKit } from "@tiptap/extension-table";
import { TaskItem } from "@tiptap/extension-task-item";
import { TaskList } from "@tiptap/extension-task-list";
import { Markdown } from "@tiptap/markdown";
import { StarterKit } from "@tiptap/starter-kit";

/**
 * Images keep the path written in the Markdown (usually relative to the document) as their
 * `src`; the editor shows them through `resolve`, which turns that path into a loadable URL.
 */
const DocumentImage = (resolve?: (src: string) => Promise<string | null>) =>
  Image.extend({
    addNodeView() {
      return ({ node }) => {
        const dom = document.createElement("img");
        const show = (src: string, alt: string, title: string | null) => {
          dom.alt = alt;
          if (title) dom.title = title;
          if (!resolve || /^[a-z][a-z0-9+.-]*:|^\/\//i.test(src)) dom.src = src;
          else void resolve(src).then((url) => url && (dom.src = url));
        };
        show(String(node.attrs.src ?? ""), String(node.attrs.alt ?? ""), node.attrs.title as string | null);
        return {
          dom,
          update: (updated) => {
            if (updated.type !== node.type) return false;
            if (updated.attrs.src !== node.attrs.src) show(String(updated.attrs.src ?? ""), String(updated.attrs.alt ?? ""), updated.attrs.title as string | null);
            return true;
          },
        };
      };
    },
  }).configure({ inline: true, allowBase64: false });

/**
 * `[[Target]]` and `[[Target|label]]` (Obsidian-style links), kept exactly as written. The editor
 * shows the label as a link; the Markdown keeps the wiki syntax.
 */
const WikiLink = Node.create({
  name: "wikiLink",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return { target: { default: "" }, label: { default: null } };
  },
  parseHTML() {
    return [{ tag: "span[data-wiki-link]", getAttrs: (element) => ({ target: element.getAttribute("data-wiki-link"), label: element.getAttribute("data-label") }) }];
  },
  renderHTML({ node, HTMLAttributes }) {
    const label = (node.attrs.label as string | null) ?? (node.attrs.target as string);
    return ["span", mergeAttributes(HTMLAttributes, { "data-wiki-link": node.attrs.target, "data-label": node.attrs.label, class: "wiki-link", title: node.attrs.target }), label];
  },
  renderText({ node }) {
    return (node.attrs.label as string | null) ?? (node.attrs.target as string);
  },
  markdownTokenizer: {
    name: "wikiLink",
    level: "inline",
    start: (src: string) => src.indexOf("[["),
    tokenize: (src: string) => {
      const match = /^\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/.exec(src);
      if (!match) return undefined;
      return { type: "wikiLink", raw: match[0], target: match[1]!.trim(), label: match[2]?.trim() ?? null };
    },
  },
  parseMarkdown: (token) => ({ type: "wikiLink", attrs: { target: token.target as string, label: (token.label as string | null) ?? null } }),
  renderMarkdown: (node) => {
    const attrs = node.attrs ?? {};
    return attrs.label ? `[[${attrs.target}|${attrs.label}]]` : `[[${attrs.target}]]`;
  },
});

/**
 * TipTap's paragraph lifts a paragraph holding only an image out to a block image; images here
 * are inline, so that paragraph stays a paragraph.
 */
const DocumentParagraph = Paragraph.extend({
  parseMarkdown: (token, helpers) => {
    const tokens = token.tokens ?? [];
    if (tokens.length === 1 && tokens[0]!.type === "image") return helpers.createNode("paragraph", undefined, helpers.parseInline(tokens));
    return Paragraph.config.parseMarkdown!.call(undefined as never, token, helpers);
  },
});

/** The document schema: what the rich editor can represent and write back as Markdown. */
export const documentExtensions = (options: { resolveImage?: (src: string) => Promise<string | null> } = {}) => [
  StarterKit.configure({
    heading: { levels: [1, 2, 3, 4, 5, 6] },
    paragraph: false,
    link: { openOnClick: false, autolink: true },
  }),
  DocumentParagraph,
  TaskList,
  TaskItem.configure({ nested: true }),
  TableKit.configure({ table: { resizable: false } }),
  DocumentImage(options.resolveImage),
  WikiLink,
  Markdown,
];

export const DOCUMENT_EXTENSIONS = documentExtensions();
