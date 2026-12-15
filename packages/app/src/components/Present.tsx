import { ChevronLeftIcon, ChevronRightIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { slidesOf } from "../lib/documents";
import { renderMarkdown } from "../lib/markdown";
import { drawMermaid } from "../lib/mermaid";
import { useWorkspace } from "../lib/store";
import { Button, Kbd } from "./ui";

/**
 * A document as full-screen slides: one per `---` section, or per heading. Arrow keys, space
 * and clicks move between them; Escape leaves.
 */
export function Present(props: { readonly path: string; readonly onClose: () => void }) {
  const readFile = useWorkspace((state) => state.readFile);
  const source = useWorkspace((state) => state.source);
  const [slides, setSlides] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const ref = useRef<HTMLElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void readFile(props.path).then((text) => setSlides(slidesOf(text)));
  }, [props.path, readFile]);

  useEffect(() => {
    // Full screen where the browser allows it; the overlay works without.
    void rootRef.current?.requestFullscreen?.().catch(() => undefined);
    const onFullscreen = () => {
      if (!document.fullscreenElement) props.onClose();
    };
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreen);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, [props]);

  const count = slides?.length ?? 0;
  const go = (step: number) => setIndex((current) => Math.max(0, Math.min(count - 1, current + step)));
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") props.onClose();
      else if (["ArrowRight", "ArrowDown", "PageDown", " "].includes(event.key)) go(1);
      else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(event.key)) go(-1);
      else if (event.key === "Home") setIndex(0);
      else if (event.key === "End") setIndex(count - 1);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const slide = slides?.[index] ?? "";
  const { html } = renderMarkdown(slide, { path: props.path, imageUrl: (path) => source?.rawUrl?.(path) ?? null });
  useEffect(() => drawMermaid(ref.current), [html]);

  return (
    <div ref={rootRef} className="fixed inset-0 z-50 flex flex-col bg-background" role="dialog" aria-label="Presentation">
      <div className="flex h-12 shrink-0 items-center gap-2 px-4 text-xs text-muted-foreground opacity-0 transition-opacity hover:opacity-100 focus-within:opacity-100">
        <span className="flex-1">
          Use <Kbd>←</Kbd> <Kbd>→</Kbd> to move, <Kbd>Esc</Kbd> to leave
        </span>
        <Button size="icon-xs" variant="ghost" aria-label="Leave presentation" onClick={props.onClose}>
          <XIcon />
        </Button>
      </div>
      <div
        className="flex min-h-0 flex-1 cursor-pointer items-center justify-center overflow-y-auto px-8 sm:px-16"
        onClick={(event) => go(event.clientX < window.innerWidth / 3 ? -1 : 1)}
      >
        {slides === null ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <article
            ref={ref}
            key={index}
            className="doc slide w-full max-w-5xl"
            // Sanitized by renderMarkdown (DOMPurify).
            dangerouslySetInnerHTML={{ __html: html }}
          />
        )}
      </div>
      <div className="flex h-12 shrink-0 items-center justify-center gap-3 text-xs text-muted-foreground tabular-nums">
        <Button size="icon-xs" variant="ghost" aria-label="Previous slide" disabled={index === 0} onClick={() => go(-1)}>
          <ChevronLeftIcon />
        </Button>
        {count ? `${index + 1} / ${count}` : ""}
        <Button size="icon-xs" variant="ghost" aria-label="Next slide" disabled={index >= count - 1} onClick={() => go(1)}>
          <ChevronRightIcon />
        </Button>
      </div>
      <div className="h-0.5 bg-primary transition-all" style={{ width: count ? `${((index + 1) / count) * 100}%` : 0 }} />
    </div>
  );
}
