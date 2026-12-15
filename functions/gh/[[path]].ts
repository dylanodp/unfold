import { firstHeading, summarize } from "../../packages/app/src/lib/summary";

/**
 * Link previews and search indexing for public repository pages. Unfold renders pages in the
 * browser, so crawlers and chat apps would see an empty page; for them this returns a small
 * static page with the document's title, description and text. Everyone else gets the app.
 */
const CRAWLER =
  /bot|crawl|spider|slurp|facebookexternalhit|embedly|preview|slack|discord|whatsapp|telegram|linkedin|pinterest|mastodon|bluesky|skype|vkshare|outbrain|quora|redditbot/i;

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export const onRequestGet: PagesFunction = async (context) => {
  const userAgent = context.request.headers.get("user-agent") ?? "";
  if (!CRAWLER.test(userAgent)) return context.next();

  const segments = (Array.isArray(context.params.path) ? context.params.path : [context.params.path ?? ""])
    .filter(Boolean)
    .map((segment) => decodeURIComponent(segment));
  const [owner, repo, view, ref = "HEAD", ...rest] = segments;
  if (!owner || !repo) return context.next();
  const isFile = view === "blob" && rest.length > 0;
  const folder = view === "tree" ? rest.join("/") : "";
  const path = isFile ? rest.join("/") : `${folder ? `${folder}/` : ""}README.md`;
  if (!/\.(md|markdown)$/i.test(path)) return context.next();

  const raw = await fetch(
    `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(ref)}/${path.split("/").map(encodeURIComponent).join("/")}`,
    { cf: { cacheTtl: 300, cacheEverything: true } },
  );
  if (!raw.ok) return context.next();
  const markdown = (await raw.text()).slice(0, 200_000);

  const fileName = path.split("/").pop() ?? path;
  const heading = firstHeading(markdown);
  const title = `${heading ?? (isFile ? fileName : repo)} · ${owner}/${repo}`;
  const description = summarize(markdown) || `${owner}/${repo} on Unfold`;
  const url = new URL(context.request.url);
  // Text only: everything from the repository is escaped, never interpreted as HTML.
  const body = markdown
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "")
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const headingMatch = block.match(/^(#{1,6})\s+(.+)$/);
      if (headingMatch) {
        const level = Math.min(headingMatch[1]!.length, 3);
        return `<h${level}>${escapeHtml(headingMatch[2]!)}</h${level}>`;
      }
      return `<p>${escapeHtml(block.replace(/[*_`]/g, "")).replace(/\n/g, "<br>")}</p>`;
    })
    .join("\n");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${escapeHtml(url.origin + url.pathname)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Unfold">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(url.origin + url.pathname)}">
<meta property="og:image" content="https://unfoldthis.page/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="https://unfoldthis.page/og.png">
</head>
<body>
<main>
${body}
</main>
</body>
</html>`;
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" },
  });
};
