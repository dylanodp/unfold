<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/unfold-lockup-on-dark.svg">
    <img src="docs/assets/unfold-lockup.svg" alt="Unfold" height="56">
  </picture>
</h1>

Unfold lets you read, edit and discuss the documents in a GitHub repository, in the browser,
without learning git. A repository is the workspace, documents are Markdown, and an AI agent works
on the same files. Everything stays in standard files with git history; Unfold stores nothing on a
server.

Try it at [unfoldthis.page](https://unfoldthis.page).

- **Read anything public:** `https://unfoldthis.page/gh/<owner>/<repo>` opens any public
  repository as a readable site, with no sign-in: rendered documents and images, working links
  between documents, a table of contents, folder pages and per-file history. Swap `github.com` for
  `unfoldthis.page/gh` in any GitHub link and it works: for example
  `https://github.com/<owner>/<repo>/blob/main/README.md` becomes
  `https://unfoldthis.page/gh/<owner>/<repo>/blob/main/README.md`.
- **Suggest changes:** visitors can click *Suggest an edit* (GitHub's own editor, which opens a
  pull request for them), or sign in with GitHub, edit in Unfold and click *Propose changes*:
  Unfold forks the repository if needed, commits to a new branch and opens the pull request.
- **Work in your own repositories:** rich Markdown editing with a source toggle, uploads of images
  and PDFs, rename/move/delete, uncommitted changes with diffs, commit (with a check for edits
  someone else pushed meanwhile), history and restore.
- **Agent:** Claude (or OpenAI) with your own API key reads and edits the workspace; its edits
  are uncommitted changes you review. Optional web search with Claude.
- **Everywhere:** ⌘K to go to a file or run a command, ⌘⇧F to search text in every file,
  ⌘B / ⌘J to hide the sidebar or agent, resizable columns, light and dark themes.

## How it works

Unfold is a static site plus three tiny Cloudflare Pages Functions. Everything else runs in the
visitor's browser:

- **Files and history** come from GitHub's API. Anonymous visitors read public repositories through
  `raw.githubusercontent.com`, so they do not use up GitHub's 60-requests-an-hour anonymous limit.
- **Sign in with GitHub** uses an OAuth app. The function at `/api/auth/callback` swaps GitHub's
  code for a token (the step that needs the client secret) and hands it to the browser in the URL
  fragment; nothing is stored on the server.
- **Link previews**: the function at `/gh/*` serves chat apps and search engines a small page with
  the document's title, description and text, since they do not run JavaScript.
- **Keys and drafts** (GitHub token, AI keys, uncommitted edits, conversations) stay in the
  visitor's `localStorage` and are sent only to GitHub, Anthropic or OpenAI. A strict
  Content-Security-Policy (`public/_headers`) blocks any other destination.

## Deploy to Cloudflare Pages

The hosted copy runs as the Cloudflare Pages project `unfold` (see `wrangler.toml`) at
`https://unfoldthis.page`. To run your own, use your own project name and domain in the steps below.

1. In the Cloudflare dashboard: **Workers & Pages → Create → Pages → Connect to Git**, pick this
   repository, name the project `unfold`, and set **Build command** `npm run build`, **Build output
   directory** `dist`. (Or from a terminal: `npx wrangler pages deploy dist --project-name unfold`
   after `npm run build`.)
2. Under **Custom domains**, add `unfoldthis.page` (or your own domain).
3. Create a GitHub OAuth app: **GitHub → Settings → Developer settings → OAuth Apps → New**
   - Application name: `Unfold`
   - Homepage URL: `https://unfoldthis.page`
   - Authorization callback URL: `https://unfoldthis.page/api/auth/callback`
4. In the Pages project: **Settings → Variables and Secrets**, add
   - `GITHUB_CLIENT_ID` (text): the OAuth app's client ID
   - `GITHUB_CLIENT_SECRET` (secret): a client secret generated in the OAuth app
   - optional `GITHUB_SCOPE`: `repo` (default; private repositories too) or `public_repo`
5. Redeploy. *Sign in with GitHub* appears once both variables are set; until then visitors can
   still read public repositories and paste a token in Settings.

## Develop

```sh
npm install
npm run dev            # the web app at http://localhost:5173 (no functions)
npm run build && npx wrangler pages dev dist   # app + functions at http://localhost:8788
npm test
```

For sign-in locally, create a second OAuth app with callback
`http://localhost:8788/api/auth/callback` and put its values in `.dev.vars`:

```
GITHUB_CLIENT_ID=...
GITHUB_CLIENT_SECRET=...
```

## Repository layout

One UI, two apps:

- `packages/app` is the app itself: every component, the stores and the tests. It reaches the
  outside world through two seams: `WorkspaceSource` (where files live) and `Platform` (what the
  place it runs in can do), both in `packages/app/src/lib`.
- `apps/web` is the web entry point: `index.html`, `public/` and the Vite config. It builds to
  `dist/` at the root, which is what Cloudflare Pages deploys together with `functions/`.
- `apps/desktop` is the desktop app (Electron): a main process that reads folders on this computer
  and runs git, and a window that shows the same UI. It is new and has not been run yet; see
  [The desktop app](#the-desktop-app).
- `functions/` and `wrangler.toml` stay at the root because the Pages project builds from there.

## The desktop app

```sh
npm install                 # at the root; the desktop app uses these packages too
cd apps/desktop
npm install                 # Electron
npm run dev                 # window with live reload
npm run build && npm start  # the built app, served from unfold://app/
```

The window opens on the demo workspace. **File > Open Folder** adds a folder as a workspace.

Not ready for daily use: a commit stays on this computer and is not pushed, API keys sit in the
window's storage, the page has no Content-Security-Policy yet, and Windows and Linux are untested.

Good to know when you change it:

- `apps/desktop` is deliberately not an npm workspace, so the web deploy never downloads Electron.
  It finds `packages/app` through aliases in `vite.config.mts` and `tsconfig.json`.
- `apps/desktop/src/setup.ts` must stay the first import in `main.tsx`: the stores read storage as
  they load, so the platform has to be set before they are imported.
- Files under `packages/app` that load assets by pattern (`import.meta.glob`) must use paths
  relative to the file. A path starting with `/` points at whichever app is building and finds
  nothing, silently. Tailwind likewise needs the `@source "."` line in `index.css`.

## Contributing

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
