import DOMPurify from "dompurify";
import { Marked } from "marked";

import { highlight } from "./highlight";
import { resolveLink } from "./paths";

export interface Heading {
  readonly id: string;
  readonly text: string;
  readonly depth: number;
}

export const slugify = (text: string) =>
  text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-");

const marked = new Marked({ gfm: true });

/**
 * Renders untrusted Markdown to sanitized HTML. Relative links become workspace links (the
 * caller decides their href and click handling) and relative images load through `imageUrl`.
 */
export function renderMarkdown(
  markdown: string,
  options: {
    /** The document's own path, for resolving relative links; null for chat messages. */
    readonly path: string | null;
    readonly linkHref?: (path: string, hash: string) => string;
    readonly imageUrl?: (path: string) => string | null;
  },
): { html: string; headings: Heading[] } {
  // Front matter is metadata, not content.
  const body = markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
  const raw = marked.parse(body, { async: false });
  // Without a working sanitizer, show the text rather than risk unsanitized HTML.
  if (!DOMPurify.isSupported) {
    const escaped = body.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
    return { html: `<pre>${escaped}</pre>`, headings: [] };
  }
  const clean = DOMPurify.sanitize(raw, { ADD_ATTR: ["target"] });
  const doc = new DOMParser().parseFromString(`<div>${clean}</div>`, "text/html");
  const root = doc.body.firstElementChild!;

  const headings: Heading[] = [];
  const used = new Map<string, number>();
  for (const heading of root.querySelectorAll("h1, h2, h3, h4")) {
    const text = heading.textContent ?? "";
    const base = slugify(text) || "section";
    const count = used.get(base) ?? 0;
    used.set(base, count + 1);
    const id = count === 0 ? base : `${base}-${count}`;
    heading.id = id;
    headings.push({ id, text, depth: Number(heading.tagName[1]) });
  }

  for (const link of root.querySelectorAll("a[href]")) {
    const href = link.getAttribute("href") ?? "";
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//")) {
      link.setAttribute("target", "_blank");
      link.setAttribute("rel", "noopener noreferrer");
      continue;
    }
    if (href.startsWith("#")) continue;
    if (!options.path || !options.linkHref) continue;
    const target = resolveLink(options.path, href);
    if (!target) continue;
    const hash = href.includes("#") ? href.slice(href.indexOf("#")) : "";
    link.setAttribute("href", options.linkHref(target, hash));
    link.setAttribute("data-workspace-path", target);
  }

  for (const image of root.querySelectorAll("img[src]")) {
    const src = image.getAttribute("src") ?? "";
    image.setAttribute("loading", "lazy");
    if (/^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith("//") || !options.path) continue;
    const target = resolveLink(options.path, src);
    const url = target && options.imageUrl ? options.imageUrl(target) : null;
    if (url) {
      image.setAttribute("src", url);
    } else {
      // Loaded by the caller (private repositories need an authenticated fetch).
      image.removeAttribute("src");
      if (target) image.setAttribute("data-workspace-path", target);
    }
  }

  for (const code of root.querySelectorAll("pre > code")) {
    const language = [...code.classList].find((name) => name.startsWith("language-"))?.slice(9) ?? "";
    // Mermaid blocks are drawn by the reader; the rest are highlighted here.
    if (language === "mermaid") {
      code.parentElement?.setAttribute("data-mermaid", "");
      continue;
    }
    const highlighted = language ? highlight(code.textContent ?? "", language) : null;
    if (highlighted !== null) {
      code.innerHTML = highlighted;
      code.classList.add("hljs");
    }
  }

  return { html: root.innerHTML, headings };
}
