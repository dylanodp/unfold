import DOMPurify from "dompurify";
import { DownloadIcon, ExpandIcon, ShrinkIcon } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";

import { extensionOf, fileKindOf, mimeTypeOf, nameOf, resolveLink } from "../../lib/paths";
import { useWorkspace } from "../../lib/store";
import { Button, cn } from "../ui";
import { ExcelView, WordView } from "./OfficeViewers";

const PdfViewer = lazy(() => import("./PdfViewer"));

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

const formatBytes = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** A URL for a binary file: the uncommitted upload if there is one, else the source's copy. */
function useFileUrl(path: string) {
  const source = useWorkspace((state) => state.source);
  const upload = useWorkspace((state) => {
    const change = state.changes[path];
    return change?.encoding === "base64" ? change.content : null;
  });
  const [state, setState] = useState<{ url: string; size: number } | { error: string } | null>(null);
  useEffect(() => {
    let created: string | null = null;
    let cancelled = false;
    setState(null);
    void (async () => {
      try {
        let url: string;
        if (upload) {
          const bytes = Uint8Array.from(atob(upload), (char) => char.charCodeAt(0));
          url = created = URL.createObjectURL(new Blob([bytes], { type: mimeTypeOf(path) }));
        } else {
          if (!source) return;
          url = created = await source.readBlobUrl(path);
        }
        const size = (await (await fetch(url)).blob()).size;
        if (!cancelled) setState({ url, size });
      } catch (error) {
        if (!cancelled) setState({ error: error instanceof Error ? error.message : "Could not load this file." });
      }
    })();
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [path, source, upload]);
  return state;
}

function InfoBar(props: { readonly children: React.ReactNode; readonly url: string; readonly name: string }) {
  return (
    <div className="flex h-9 shrink-0 items-center gap-2 border-t border-border px-4 text-xs text-muted-foreground">
      <span className="min-w-0 flex-1 truncate">{props.children}</span>
      <a
        className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 hover:bg-accent hover:text-foreground [&_svg]:size-3.5"
        href={props.url}
        download={props.name}
      >
        <DownloadIcon />
        Download
      </a>
    </div>
  );
}

function ImageViewer(props: { readonly url: string; readonly name: string; readonly size: number }) {
  const [actual, setActual] = useState(false);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-border px-4 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">{actual ? "Actual size" : "Fit to window"}</span>
        <Button size="xs" variant="muted" onClick={() => setActual(!actual)}>
          {actual ? <ShrinkIcon /> : <ExpandIcon />}
          {actual ? "Fit" : "Actual size"}
        </Button>
      </div>
      <div
        className={cn(
          "checkerboard min-h-0 flex-1 overflow-auto",
          actual ? "p-6" : "flex items-center justify-center p-6",
        )}
        data-image-viewer
      >
        <img
          src={props.url}
          alt={props.name}
          onLoad={(event) =>
            setDimensions({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })
          }
          onClick={() => setActual(!actual)}
          className={cn(
            "shadow-sm ring-1 ring-black/10",
            actual ? "max-w-none cursor-zoom-out" : "max-h-full max-w-full cursor-zoom-in object-contain",
          )}
        />
      </div>
      <InfoBar url={props.url} name={props.name}>
        {dimensions ? `${dimensions.width} × ${dimensions.height} · ` : ""}
        {extensionOf(props.name).toUpperCase()} · {formatBytes(props.size)}
      </InfoBar>
    </div>
  );
}

function MediaViewer(props: { readonly url: string; readonly name: string; readonly size: number; readonly kind: "video" | "audio" }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 items-center justify-center bg-muted p-6">
        {props.kind === "video" ? (
          <video src={props.url} controls className="max-h-full max-w-full rounded-lg shadow-sm" />
        ) : (
          <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-border bg-card p-6 shadow-xs/5">
            <p className="truncate text-sm font-medium">{props.name}</p>
            <audio src={props.url} controls className="w-full" />
          </div>
        )}
      </div>
      <InfoBar url={props.url} name={props.name}>
        {extensionOf(props.name).toUpperCase()} · {formatBytes(props.size)}
      </InfoBar>
    </div>
  );
}

/** Images, PDFs, video, audio, and a download for anything else. */
export function FilePreview(props: { readonly path: string }) {
  const file = useFileUrl(props.path);
  const kind = fileKindOf(props.path);
  const name = nameOf(props.path);
  if (!file) return <p className="p-8 text-sm text-muted-foreground">Loading…</p>;
  if ("error" in file) return <p className="p-8 text-sm text-removed">{file.error}</p>;
  if (kind === "image") return <ImageViewer url={file.url} name={name} size={file.size} />;
  if (kind === "pdf") {
    return (
      <Suspense fallback={<p className="p-8 text-sm text-muted-foreground">Opening PDF…</p>}>
        <PdfViewer url={file.url} name={name} />
      </Suspense>
    );
  }
  if (kind === "excel") return <ExcelView url={file.url} />;
  if (kind === "word") return <WordView url={file.url} />;
  if (kind === "video" || kind === "audio") return <MediaViewer url={file.url} name={name} size={file.size} kind={kind} />;
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-sm text-muted-foreground">
      <p>Unfold can't preview {extensionOf(name) ? `.${extensionOf(name)}` : "this kind of"} file yet.</p>
      <a className="text-primary underline" href={file.url} download={name}>
        Download {name} ({formatBytes(file.size)})
      </a>
    </div>
  );
}

/**
 * An HTML page from the repository, rendered in a sandboxed frame with no scripts, forms or
 * same-origin access. Relative images load from the repository.
 */
export function HtmlPreview(props: { readonly path: string; readonly text: string }) {
  const source = useWorkspace((state) => state.source);
  const [srcDoc, setSrcDoc] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    void (async () => {
      // Sanitizing keeps the page's markup and inline styles but drops scripts and handlers;
      // the sandbox would block them anyway.
      const clean = DOMPurify.sanitize(props.text, { WHOLE_DOCUMENT: true, ADD_TAGS: ["style", "link"] });
      const doc = new DOMParser().parseFromString(clean, "text/html");
      for (const image of doc.querySelectorAll("img[src]")) {
        const src = image.getAttribute("src") ?? "";
        if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(src)) continue;
        const target = resolveLink(props.path, src);
        if (!target || !source) continue;
        const direct = source.rawUrl?.(target);
        if (direct) image.setAttribute("src", direct);
        else {
          // The sandboxed frame has an opaque origin and cannot load this page's blob: URLs.
          const url = await source.readBlobUrl(target).catch(() => null);
          if (url) {
            created.push(url);
            const dataUrl = await blobToDataUrl(await (await fetch(url)).blob());
            image.setAttribute("src", dataUrl);
          }
        }
      }
      for (const link of doc.querySelectorAll("a[href]")) link.setAttribute("target", "_blank");
      if (!cancelled) setSrcDoc(`<!doctype html>${doc.documentElement.outerHTML}`);
    })();
    return () => {
      cancelled = true;
      for (const url of created) URL.revokeObjectURL(url);
    };
  }, [props.path, props.text, source]);
  if (srcDoc === null) return <p className="p-8 text-sm text-muted-foreground">Loading…</p>;
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-muted p-4" data-html-preview>
      <iframe
        title={nameOf(props.path)}
        srcDoc={srcDoc}
        // No allow-scripts, allow-same-origin or allow-forms: the page can only display.
        sandbox="allow-popups allow-popups-to-escape-sandbox"
        className="min-h-0 w-full flex-1 rounded-lg border border-border bg-white shadow-xs/5"
      />
    </div>
  );
}
