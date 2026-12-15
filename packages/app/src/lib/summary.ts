// Pure helpers shared by the app and the link-preview function (no DOM).

/** Plain text for previews: the first paragraph, without Markdown syntax. */
export function summarize(markdown: string, max = 200): string {
  const body = markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
  for (const block of body.split(/\n\s*\n/)) {
    const trimmed = block.trim();
    if (!trimmed || /^(#|\||```|~~~|>|-|\*|\d+\.|<)/.test(trimmed)) continue;
    const text = trimmed
      .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[*_`~]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    // Badge rows and image-only paragraphs leave nothing worth showing.
    if (text.length < 3) continue;
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
  }
  return "";
}

export function firstHeading(markdown: string): string | null {
  return markdown.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? null;
}
