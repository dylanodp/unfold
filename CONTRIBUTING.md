# Contributing to Unfold

Thanks for your interest. Issues and pull requests are welcome.

## Before you start

- For anything larger than a small fix, open an issue first so we can agree on the approach.
- Keep pull requests small and focused on one change.

## Setup

```sh
npm install
npm run dev     # the web app at http://localhost:5173
```

See [README.md](README.md) for running the Cloudflare Pages functions locally and for the
repository layout.

## Checks

Run these before opening a pull request; CI runs the same:

```sh
npm run typecheck
npx tsc -p functions/tsconfig.json
npm test
npm run build
```

If you change the desktop app, also run `npm ci --prefix apps/desktop` and
`npm run typecheck --prefix apps/desktop`.

## Guidelines

- Unfold stores nothing on a server. Keys, tokens and drafts stay in the visitor's browser; keep
  it that way.
- Never commit secrets. Local credentials go in `.dev.vars`, which is ignored.
- Write commit messages in the imperative ("Add X", "Fix Y").

By contributing you agree that your contributions are licensed under the [MIT License](LICENSE).
