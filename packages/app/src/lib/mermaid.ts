let loader: Promise<typeof import("mermaid").default> | null = null;
const load = () =>
  (loader ??= import("mermaid").then(({ default: mermaid }) => {
    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    // Strict: no click handlers or HTML labels from the document.
    mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: dark ? "dark" : "neutral", fontFamily: "inherit" });
    return mermaid;
  }));
let count = 0;

/** Draws the Mermaid blocks renderMarkdown marked inside `root`. Returns a cancel function. */
export function drawMermaid(root: HTMLElement | null): () => void {
  const blocks = [...(root?.querySelectorAll<HTMLElement>("pre[data-mermaid]:not([data-mermaid=drawn])") ?? [])];
  if (blocks.length === 0) return () => undefined;
  let cancelled = false;
  void load().then(async (mermaid) => {
    for (const block of blocks) {
      try {
        const { svg } = await mermaid.render(`mermaid-${++count}`, block.textContent ?? "");
        if (cancelled) return;
        block.innerHTML = svg;
        block.setAttribute("data-mermaid", "drawn");
      } catch {
        block.setAttribute("title", "This diagram has a syntax error, so it shows as text.");
      }
    }
  });
  return () => {
    cancelled = true;
  };
}
