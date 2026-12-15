/**
 * Workspace paths are relative, `/`-separated, with no `.` or `..` segments. Anything the agent or
 * a user names goes through here before it touches a source.
 */
export function normalizePath(input: string): string | null {
  const trimmed = input.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  if (!trimmed) return null;
  const segments = trimmed.split("/");
  if (segments.some((s) => s === "" || s === "." || s === ".." || s.includes("\0"))) return null;
  if (segments[0] === ".git") return null;
  return segments.join("/");
}

export const parentOf = (path: string) => {
  const index = path.lastIndexOf("/");
  return index < 0 ? "" : path.slice(0, index);
};

export const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

export const extensionOf = (path: string) => {
  const name = nameOf(path);
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot + 1).toLowerCase();
};

const TEXT_EXTENSIONS = new Set([
  "md", "markdown", "txt", "csv", "tsv", "json", "yaml", "yml", "toml", "html", "css", "js",
  "ts", "tsx", "jsx", "py", "rb", "php", "sh", "xml", "ini", "env", "log", "",
]);
const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "ico", "svg"]);
const VIDEO_EXTENSIONS = new Set(["mp4", "webm", "mov", "m4v", "ogv"]);
const AUDIO_EXTENSIONS = new Set(["mp3", "wav", "m4a", "ogg", "oga", "flac", "aac"]);

export type FileKind =
  | "markdown"
  | "text"
  | "csv"
  | "html"
  | "image"
  | "pdf"
  | "video"
  | "audio"
  | "excel"
  | "word"
  | "other";

export function fileKindOf(path: string): FileKind {
  const ext = extensionOf(path);
  if (ext === "md" || ext === "markdown") return "markdown";
  if (ext === "pdf") return "pdf";
  if (ext === "csv" || ext === "tsv") return "csv";
  if (ext === "xlsx") return "excel";
  if (ext === "docx") return "word";
  if (ext === "html" || ext === "htm") return "html";
  if (VIDEO_EXTENSIONS.has(ext)) return "video";
  if (AUDIO_EXTENSIONS.has(ext)) return "audio";
  if (IMAGE_EXTENSIONS.has(ext)) return "image";
  if (TEXT_EXTENSIONS.has(ext)) return "text";
  return "other";
}

const MIME_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  ico: "image/x-icon",
  svg: "image/svg+xml",
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  ogv: "video/ogg",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  flac: "audio/flac",
};

/** Text the editors can open: Markdown, plain text and code, and HTML source. */
export const isTextKind = (kind: FileKind) =>
  kind === "markdown" || kind === "text" || kind === "html" || kind === "csv";

export const mimeTypeOf = (path: string) => MIME_TYPES[extensionOf(path)] ?? "application/octet-stream";

/** Resolves a link written in `fromPath` (relative or root-relative) to a workspace path. */
export function resolveLink(fromPath: string, href: string): string | null {
  const [target] = href.split(/[?#]/);
  if (!target) return null;
  const segments = target.startsWith("/") ? [] : parentOf(fromPath).split("/").filter(Boolean);
  for (const segment of target.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (segments.length === 0) return null;
      segments.pop();
    } else {
      segments.push(decodeURIComponent(segment));
    }
  }
  return segments.length > 0 ? segments.join("/") : null;
}
