/**
 * The rich editor round-trips Markdown through TipTap's schema, which has no nodes for some
 * constructs; saving would drop them. Such documents open in the source editor instead. Front
 * matter is split off before this check and edited in the properties panel.
 */
const UNSUPPORTED_MARKDOWN: ReadonlyArray<readonly [string, RegExp]> = [
  ["reference-style links", /^\s{0,3}\[[^\]]+\]:\s*\S/m],
  ["footnotes", /\[\^[^\]]+\]/],
  ["HTML", /<\/?[a-zA-Z][\w-]*(\s[^>]*)?\/?>|<!--/],
  ["math", /\$\$[\s\S]+?\$\$/],
];

/** Null when the rich editor can edit this Markdown without losing content. */
export function richMarkdownUnsupportedReason(markdown: string): string | null {
  const withoutCode = markdown.replace(/^(```|~~~)[\s\S]*?^\1/gm, "").replace(/`[^`\n]*`/g, "");
  for (const [label, pattern] of UNSUPPORTED_MARKDOWN) {
    if (pattern.test(withoutCode)) return label;
  }
  return null;
}
