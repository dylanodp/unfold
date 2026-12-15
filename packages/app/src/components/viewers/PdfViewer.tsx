import { DownloadIcon, MinusIcon, PlusIcon, ScanIcon } from "lucide-react";
import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { useEffect, useRef, useState } from "react";

import { Button } from "../ui";

GlobalWorkerOptions.workerSrc = workerUrl;

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;

/** Renders one page when it scrolls near the viewport, at the device's pixel density. */
function Page(props: {
  readonly pdf: PDFDocumentProxy;
  readonly number: number;
  readonly width: number;
  readonly aspect: number;
  readonly onVisible: (page: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setNear(true);
        if (entry && entry.intersectionRatio > 0.5) props.onVisible(props.number);
      },
      { rootMargin: "800px 0px", threshold: [0, 0.5] },
    );
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, [props]);

  useEffect(() => {
    if (!near) return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<unknown> } | null = null;
    void props.pdf.getPage(props.number).then((page) => {
      if (cancelled || !canvasRef.current) return;
      const base = page.getViewport({ scale: 1 });
      const ratio = window.devicePixelRatio || 1;
      const viewport = page.getViewport({ scale: (props.width / base.width) * ratio });
      const canvas = canvasRef.current;
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      task = page.render({ canvas, viewport });
      task.promise.catch(() => undefined);
    });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [near, props.pdf, props.number, props.width]);

  return (
    <div
      ref={wrapperRef}
      className="relative mx-auto bg-white shadow-sm ring-1 ring-black/10"
      style={{ width: props.width, height: props.width * props.aspect }}
      data-pdf-page={props.number}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}

/** PDF.js viewer: the same rendering on phones and desktops, unlike the browsers' own viewers. */
export default function PdfViewer(props: { readonly url: string; readonly name: string }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [aspect, setAspect] = useState(1.294);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [page, setPage] = useState(1);
  const [containerWidth, setContainerWidth] = useState(800);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let task: ReturnType<typeof getDocument> | null = null;
    setPdf(null);
    setError(null);
    void (async () => {
      try {
        const data = new Uint8Array(await (await fetch(props.url)).arrayBuffer());
        task = getDocument({ data });
        const loaded = await task.promise;
        const first = await loaded.getPage(1);
        const viewport = first.getViewport({ scale: 1 });
        if (cancelled) return;
        setAspect(viewport.height / viewport.width);
        setPdf(loaded);
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "This PDF could not be opened.");
      }
    })();
    return () => {
      cancelled = true;
      void task?.destroy();
    };
  }, [props.url]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setContainerWidth(entry!.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Fit width leaves a margin; zoom scales from there.
  const fitWidth = Math.max(240, Math.min(containerWidth - 48, 1100));
  const width = Math.round(fitWidth * zoom);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-border px-4 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">
          {pdf ? `Page ${page} of ${pdf.numPages}` : error ? "" : "Opening PDF…"}
        </span>
        <Button size="icon-xs" variant="muted" aria-label="Zoom out" disabled={zoom <= MIN_ZOOM} onClick={() => setZoom((value) => Math.max(MIN_ZOOM, +(value - 0.25).toFixed(2)))}>
          <MinusIcon />
        </Button>
        <span className="w-10 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
        <Button size="icon-xs" variant="muted" aria-label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={() => setZoom((value) => Math.min(MAX_ZOOM, +(value + 0.25).toFixed(2)))}>
          <PlusIcon />
        </Button>
        <Button size="xs" variant="muted" onClick={() => setZoom(1)} title="Fit to width">
          <ScanIcon />
          Fit
        </Button>
        <a
          className="inline-flex size-6 items-center justify-center rounded-md hover:bg-accent hover:text-foreground [&_svg]:size-3.5"
          href={props.url}
          download={props.name}
          aria-label="Download"
          title="Download"
        >
          <DownloadIcon />
        </a>
      </div>
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto bg-muted px-6 py-6" data-pdf-viewer>
        {error ? (
          <p className="text-sm text-removed">{error}</p>
        ) : pdf ? (
          <div className="flex flex-col gap-4" style={{ width: Math.max(width, fitWidth), margin: "0 auto" }}>
            {Array.from({ length: pdf.numPages }, (_, index) => (
              <Page key={index} pdf={pdf} number={index + 1} width={width} aspect={aspect} onVisible={setPage} />
            ))}
          </div>
        ) : (
          <div className="mx-auto animate-pulse rounded bg-background" style={{ width: fitWidth, height: fitWidth * aspect }} />
        )}
      </div>
    </div>
  );
}
