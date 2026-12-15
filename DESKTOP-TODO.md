# Desktop app: what is left

Written 4 December 2026, when the repo was split into `packages/app`, `apps/web` and
`apps/desktop`. Delete items as they are done, and delete this file when it is empty.

## Where things stand

- The web app is unchanged for visitors. Its build was compared with the build before the split:
  same files, same icons, same CSS apart from one unused class, and it loads in a browser.
- The desktop app typechecks and both halves build. Its file and git code was run against a
  throwaway repository with Electron faked. **The app itself has never been opened.**
- Cloudflare Pages needs no setting changed: it still runs `npm run build` at the root and
  deploys `dist/` and `functions/`.

## First run

```sh
npm install                 # at the root; the desktop app uses these packages too
cd apps/desktop
npm install                 # Electron
npm run dev                 # window with live reload
npm run build && npm start  # the built app, served from unfold://app/
```

The window should open on the demo workspace. **File > Open Folder** adds a folder as a workspace.

Check on that first run, in both modes:

- [ ] The window loads (in `dev` it retries until the page server is up).
- [ ] Settings and open tabs survive a restart.
- [ ] Open Folder shows the tree; documents, images and PDFs open.
- [ ] Edit a document, commit from the Changes view: the file is written and git has a commit.
- [ ] History and "compare with an earlier version" work.
- [ ] Change a file in another app: the tree refreshes.
- [ ] A link to another site opens in the browser, not in the window.
- [ ] On a Mac the window buttons overlap the sidebar's top row. It needs left padding there and
      a draggable area (`-webkit-app-region: drag`) along the top.

## To build next, in order

1. **Use the platform in the UI.** `platform().capabilities` exists but no component reads it yet.
   - Hide *Sign in with GitHub* and the token field where `githubSignIn` is false.
   - Add *Open folder* to the add-workspace dialog where `localFolders` is true
     (`platform().pickFolder()` then `addLocalWorkspace()`), so the File menu is not the only way.
   - Add *Show in Finder* (`platform().revealInFileManager()`).
2. **Save edits to disk as they are made.** Today an edit waits in the window's storage until it is
   committed, exactly as on the web. On desktop it should be written to the file at once, and
   "changes" should come from `git status`. This is the one real refactor: the draft handling in
   `packages/app/src/lib/store.ts` has to become something the source provides. The docked
   "changes not published" card in the mockups depends on it.
3. **Publishing.** A commit stays on this computer; nothing is pushed. Decide whether Commit also
   pushes or Publish is its own button, then add `git push` in `apps/desktop/electron/main.ts`.
4. **Reload an open document when its file changes.** The watcher only refreshes the tree; an open
   editor keeps showing the old text. Add the "changed by another app" notice from the mockups.
5. **Proposals through `gh`.** The local source has no `proposals`, so the Proposals view is empty.
   Implement `ProposalsApi` with `gh pr list / view / diff / comment / review / merge`.
6. **Recent activity for folders.** Add `recentCommits` to the local source (`git log`).
7. **The agent on the installed harness**, then the agent map. The bring-your-own-key agent should
   already work in the window; check it.

## Before anyone else uses it

- [ ] **No Content-Security-Policy on the desktop page.** The web app gets one from
      `apps/web/public/_headers`; the desktop window has none yet.
- [ ] **API keys sit in the window's storage.** Move them to the system keychain (Electron's
      `safeStorage`) behind `Platform.storage`.
- [ ] **Symlinks.** The main process keeps paths inside the opened folder but does not resolve
      symlinks, so a link inside the folder can point outside it.
- [ ] **Packaging.** `npm run package` uses a bare `electron-builder` config: no icon, signing,
      notarisation or updates.
- [ ] **Windows and Linux** are untested, including the recursive file watcher.
- [ ] **Tests** for `apps/desktop/src/localSource.ts` and the main process handlers.

## Things to know

- `apps/desktop` is deliberately not an npm workspace, so the web deploy never downloads Electron.
  It finds `packages/app` through aliases in `vite.config.mts` and `tsconfig.json`.
- `apps/desktop/src/setup.ts` must stay the first import in `main.tsx`: the stores read storage as
  they load, so the platform has to be set before they are imported.
- Files under `packages/app` that load assets by pattern (`import.meta.glob`) must use paths
  relative to the file. A path starting with `/` points at whichever app is building and finds
  nothing, silently. Tailwind likewise needs the `@source "."` line in `index.css`.
- Optional tidy-up: move `functions/` and `wrangler.toml` into `apps/web`. That needs the Pages
  project's root directory changed to `apps/web` in the Cloudflare dashboard at the same moment.
