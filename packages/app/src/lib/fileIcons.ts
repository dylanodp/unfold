import { extensionOf, fileKindOf, nameOf } from "./paths";

/**
 * File-type logos for the Files tab, from Material Icon Theme (MIT,
 * https://github.com/material-extensions/vscode-material-icon-theme). Only the icons named in
 * the glob below are bundled, each as its own small SVG file. The path is relative to this file
 * (up to the repository root's node_modules) so that every app's build finds the same icons.
 */
const ICON_URLS = import.meta.glob<string>(
  "../../../../node_modules/material-icon-theme/icons/{file,folder,folder-open,assembly,astro,audio,authors,babel,bun,c,certificate,changelog,claude,clojure,cmake,conduct,console,contributing,cpp,csharp,css,dart,database,deno,diff,docker,document,editorconfig,ejs,elixir,erlang,eslint,favicon,font,fsharp,git,github-actions-workflow,go,go-mod,gemfile,gradle,graphql,handlebars,haskell,html,http,image,java,javascript,jest,jinja,json,julia,jupyter,key,kotlin,lerna,less,license,lock,log,lua,makefile,markdown,mermaid,nix,nodejs,npm,nx,objective-c,ocaml,pdf,perl,php,php-cs-fixer,phpunit,pnpm,postcss,powerpoint,powershell,prettier,prisma,proto,pug,python,r,react,react_ts,readme,robots,rollup,ruby,rust,sass,scala,settings,solidity,stylelint,svelte,svg,svgo,swift,table,tailwindcss,terraform,tex,todo,toml,tsconfig,tune,turborepo,twig,typescript,typescript-def,vercel,video,vite,vitest,vue,webpack,word,wrangler,xml,yaml,yarn,zig,zip}.svg",
  { eager: true, query: "?url", import: "default" },
);

const urlOf = (icon: string) => ICON_URLS[`../../../../node_modules/material-icon-theme/icons/${icon}.svg`];

/** Exact file names (lower case) that have their own icon, ahead of the extension. */
const BY_NAME: Record<string, string> = {
  "package.json": "nodejs",
  "package-lock.json": "nodejs",
  ".nvmrc": "nodejs",
  ".npmrc": "npm",
  "yarn.lock": "yarn",
  ".yarnrc": "yarn",
  ".yarnrc.yml": "yarn",
  "pnpm-lock.yaml": "pnpm",
  "pnpm-workspace.yaml": "pnpm",
  "bun.lockb": "bun",
  "bun.lock": "bun",
  "bunfig.toml": "bun",
  "deno.json": "deno",
  "deno.jsonc": "deno",
  "composer.json": "php",
  "composer.lock": "php",
  "phpunit.xml": "phpunit",
  "phpunit.xml.dist": "phpunit",
  ".php-cs-fixer.php": "php-cs-fixer",
  ".php-cs-fixer.dist.php": "php-cs-fixer",
  "artisan": "php",
  "dockerfile": "docker",
  "docker-compose.yml": "docker",
  "docker-compose.yaml": "docker",
  "compose.yml": "docker",
  "compose.yaml": "docker",
  ".dockerignore": "docker",
  ".gitignore": "git",
  ".gitattributes": "git",
  ".gitmodules": "git",
  ".gitkeep": "git",
  "tsconfig.json": "tsconfig",
  "jsconfig.json": "tsconfig",
  ".editorconfig": "editorconfig",
  ".prettierrc": "prettier",
  ".prettierignore": "prettier",
  ".eslintrc": "eslint",
  ".eslintignore": "eslint",
  ".stylelintrc": "stylelint",
  ".babelrc": "babel",
  "makefile": "makefile",
  "cmakelists.txt": "cmake",
  "cargo.toml": "rust",
  "cargo.lock": "rust",
  "go.mod": "go-mod",
  "go.sum": "go-mod",
  "gemfile": "gemfile",
  "gemfile.lock": "gemfile",
  "rakefile": "ruby",
  "build.gradle": "gradle",
  "settings.gradle": "gradle",
  "wrangler.toml": "wrangler",
  "wrangler.json": "wrangler",
  "wrangler.jsonc": "wrangler",
  "vercel.json": "vercel",
  "turbo.json": "turborepo",
  "nx.json": "nx",
  "lerna.json": "lerna",
  "robots.txt": "robots",
  "favicon.ico": "favicon",
  "claude.md": "claude",
  "authors": "authors",
  "authors.md": "authors",
  "todo": "todo",
  "todo.md": "todo",
};

/** Files named like these, whatever comes after (README.md, LICENSE.txt, vite.config.ts). */
const BY_PREFIX: ReadonlyArray<readonly [RegExp, string]> = [
  [/^readme(\.|$)/, "readme"],
  [/^(changelog|changes|history)(\.|$)/, "changelog"],
  [/^(license|licence|copying)(\.|$)/, "license"],
  [/^contributing(\.|$)/, "contributing"],
  [/^code[_-]of[_-]conduct(\.|$)/, "conduct"],
  [/^\.env(\.|$)/, "tune"],
  [/^tsconfig\..*\.json$/, "tsconfig"],
  [/^vite\.config\./, "vite"],
  [/^vitest\.(config|workspace)\./, "vitest"],
  [/^tailwind\.config\./, "tailwindcss"],
  [/^postcss\.config\./, "postcss"],
  [/^(eslint\.config\.|\.eslintrc\.)/, "eslint"],
  [/^(prettier\.config\.|\.prettierrc\.)/, "prettier"],
  [/^(stylelint\.config\.|\.stylelintrc\.)/, "stylelint"],
  [/^(babel\.config\.|\.babelrc\.)/, "babel"],
  [/^webpack\.config\./, "webpack"],
  [/^rollup\.config\./, "rollup"],
  [/^jest\.config\./, "jest"],
  [/^svgo\.config\./, "svgo"],
  [/^astro\.config\./, "astro"],
  [/^dockerfile\./, "docker"],
];

const BY_EXTENSION: Record<string, string> = {
  js: "javascript", mjs: "javascript", cjs: "javascript",
  ts: "typescript", mts: "typescript", cts: "typescript",
  jsx: "react", tsx: "react_ts",
  php: "php", phtml: "php",
  py: "python", pyi: "python", ipynb: "jupyter",
  rb: "ruby", erb: "ruby",
  go: "go", rs: "rust", java: "java", kt: "kotlin", kts: "kotlin", swift: "swift",
  c: "c", h: "c", cpp: "cpp", cc: "cpp", cxx: "cpp", hpp: "cpp", hh: "cpp", cs: "csharp",
  m: "objective-c", mm: "objective-c",
  dart: "dart", lua: "lua", ex: "elixir", exs: "elixir", erl: "erlang", hs: "haskell",
  scala: "scala", r: "r", pl: "perl", pm: "perl", jl: "julia", clj: "clojure", cljs: "clojure",
  ml: "ocaml", fs: "fsharp", fsx: "fsharp", zig: "zig", sol: "solidity", asm: "assembly", s: "assembly",
  nix: "nix", tf: "terraform", tfvars: "terraform", proto: "proto",
  html: "html", htm: "html", vue: "vue", svelte: "svelte", astro: "astro",
  twig: "twig", ejs: "ejs", pug: "pug", jinja: "jinja", j2: "jinja", hbs: "handlebars", handlebars: "handlebars",
  css: "css", scss: "sass", sass: "sass", less: "less",
  json: "json", jsonc: "json", json5: "json", yaml: "yaml", yml: "yaml", toml: "toml", xml: "xml", plist: "xml",
  ini: "settings", cfg: "settings", conf: "settings", properties: "settings",
  graphql: "graphql", gql: "graphql", prisma: "prisma", sql: "database", sqlite: "database", db: "database",
  sh: "console", bash: "console", zsh: "console", fish: "console", bat: "console", cmd: "console",
  ps1: "powershell", psm1: "powershell",
  md: "markdown", markdown: "markdown", mdx: "markdown", txt: "document", rtf: "document", tex: "tex",
  mmd: "mermaid", mermaid: "mermaid", http: "http", rest: "http",
  pdf: "pdf", doc: "word", docx: "word", odt: "word",
  csv: "table", tsv: "table", xls: "table", xlsx: "table", ods: "table",
  ppt: "powerpoint", pptx: "powerpoint", odp: "powerpoint",
  svg: "svg",
  zip: "zip", tar: "zip", gz: "zip", tgz: "zip", bz2: "zip", xz: "zip", "7z": "zip", rar: "zip",
  woff: "font", woff2: "font", ttf: "font", otf: "font", eot: "font",
  pem: "certificate", crt: "certificate", cer: "certificate", key: "key", pub: "key",
  lock: "lock", log: "log", diff: "diff", patch: "diff",
};

/** The logo URL for a file in the Files tab. Falls back to a type icon, then a plain file. */
export function fileLogoUrl(path: string): string {
  const name = nameOf(path).toLowerCase();
  const icon =
    (path.startsWith(".github/workflows/") && /\.ya?ml$/.test(name) ? "github-actions-workflow" : undefined) ??
    BY_NAME[name] ??
    (name.endsWith(".d.ts") ? "typescript-def" : undefined) ??
    (name.endsWith(".blade.php") ? "php" : undefined) ??
    BY_PREFIX.find(([pattern]) => pattern.test(name))?.[1] ??
    BY_EXTENSION[extensionOf(name)] ??
    { image: "image", video: "video", audio: "audio" }[fileKindOf(path) as string];
  return (icon && urlOf(icon)) || urlOf("file")!;
}

export const folderLogoUrl = (open: boolean) => urlOf(open ? "folder-open" : "folder")!;

/** Unfold's own icons for the Documents tab, each drawn for the light and the dark theme. */
const DOCUMENT_ICON_URLS = import.meta.glob<string>("../assets/document-icons/{light,dark}/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
});

export type DocumentIconName = DocumentCategory | "folder" | "folder-open";

export const documentIconUrls = (name: DocumentIconName) => ({
  light: DOCUMENT_ICON_URLS[`../assets/document-icons/light/${name}.svg`]!,
  dark: DOCUMENT_ICON_URLS[`../assets/document-icons/dark/${name}.svg`]!,
});

/** The broad groups the Documents tab shows one icon for. */
export type DocumentCategory = "document" | "pdf" | "image" | "spreadsheet" | "media" | "code" | "other";

export function documentCategoryOf(path: string): DocumentCategory {
  const kind = fileKindOf(path);
  if (kind === "markdown" || kind === "word") return "document";
  if (kind === "pdf") return "pdf";
  if (kind === "image") return "image";
  if (kind === "csv" || kind === "excel") return "spreadsheet";
  if (kind === "video" || kind === "audio") return "media";
  if (kind === "html" || kind === "text") return extensionOf(path) === "txt" ? "document" : "code";
  return "other";
}
