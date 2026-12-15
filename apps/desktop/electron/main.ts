import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, shell, type MenuItemConstructorOptions } from "electron";
import { execFile } from "node:child_process";
import { watch, type FSWatcher } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

import { CHANNEL, type DesktopFileChange, type DesktopFileVersion, type DesktopTreeEntry } from "../shared/api";

const run = promisify(execFile);

const DEV_URL = !app.isPackaged && process.argv.includes("--dev") ? "http://localhost:5174" : null;
const RENDERER_DIR = path.join(__dirname, "../../dist-renderer");
const APP_URL = "unfold://app/";
const SKIPPED_FOLDERS = new Set([".git", "node_modules"]);

// A standard, secure scheme gives the page a real origin (storage, history API, fetch).
protocol.registerSchemesAsPrivileged([
  { scheme: "unfold", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

// ---- Folders the person has opened: the only places the window may read or write. ----

const allowedRoots = new Set<string>();
const rootsFile = () => path.join(app.getPath("userData"), "folders.json");

async function loadRoots() {
  try {
    for (const root of JSON.parse(await fs.readFile(rootsFile(), "utf8")) as string[]) allowedRoots.add(root);
  } catch {
    // First run, or an unreadable file: start with no folders.
  }
}

async function allowRoot(root: string) {
  allowedRoots.add(root);
  await fs.writeFile(rootsFile(), JSON.stringify([...allowedRoots]), "utf8");
}

function assertRoot(root: unknown): string {
  if (typeof root !== "string" || !allowedRoots.has(root)) throw new Error("This folder has not been opened in Unfold.");
  return root;
}

/** The absolute path of `relative` inside `root`; throws if it would leave the folder. */
function inside(root: string, relative: unknown): string {
  if (typeof relative !== "string") throw new Error("Invalid path.");
  const resolved = path.resolve(root, relative);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) throw new Error("That path is outside the folder.");
  return resolved;
}

// ---- Files ----

const git = async (root: string, args: string[]) =>
  (await run("git", args, { cwd: root, maxBuffer: 64 * 1024 * 1024 })).stdout;

const isRepository = (root: string) =>
  git(root, ["rev-parse", "--is-inside-work-tree"]).then(
    (out) => out.trim() === "true",
    () => false,
  );

/** Changes whenever the file does; null when it does not exist. */
async function versionOf(file: string): Promise<{ token: string; size: number } | null> {
  try {
    const stat = await fs.stat(file);
    return stat.isFile() ? { token: `${Math.round(stat.mtimeMs)}-${stat.size}`, size: stat.size } : null;
  } catch {
    return null;
  }
}

async function walk(root: string, folder = ""): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await fs.readdir(path.join(root, folder), { withFileTypes: true })) {
    if (SKIPPED_FOLDERS.has(entry.name)) continue;
    const relative = folder ? `${folder}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...(await walk(root, relative)));
    else if (entry.isFile()) files.push(relative);
  }
  return files;
}

async function listTree(root: string): Promise<DesktopTreeEntry[]> {
  // In a repository, git decides what counts (tracked and untracked files, minus ignored ones).
  const files = (await isRepository(root))
    ? (await git(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"])).split("\0").filter(Boolean)
    : await walk(root);
  const entries = new Map<string, DesktopTreeEntry>();
  await Promise.all(
    [...new Set(files)].map(async (file) => {
      const version = await versionOf(path.join(root, file));
      if (!version) return; // Deleted on disk but still in git's index.
      entries.set(file, { path: file, kind: "file", sha: version.token, size: version.size });
      const parts = file.split("/");
      for (let depth = 1; depth < parts.length; depth++) {
        const folder = parts.slice(0, depth).join("/");
        if (!entries.has(folder)) entries.set(folder, { path: folder, kind: "dir" });
      }
    }),
  );
  return [...entries.values()].sort((a, b) => a.path.localeCompare(b.path));
}

async function commit(root: string, changes: ReadonlyArray<DesktopFileChange>, message: string) {
  // Refuse to overwrite anything that changed on disk since its edit began.
  const conflicts: string[] = [];
  for (const change of changes) {
    const current = await versionOf(inside(root, change.path));
    if ((current?.token ?? undefined) !== change.baseSha) conflicts.push(change.path);
  }
  if (conflicts.length > 0) return { conflicts };

  for (const change of changes) {
    const file = inside(root, change.path);
    if (change.content === null) {
      await fs.rm(file, { force: true });
      continue;
    }
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, change.encoding === "base64" ? Buffer.from(change.content, "base64") : change.content);
  }

  if (await isRepository(root)) {
    const paths = changes.map((change) => change.path);
    await git(root, ["add", "-A", "--", ...paths]);
    // Only these files are committed; other work in the folder is left as it is.
    const staged = await git(root, ["diff", "--cached", "--name-only", "--", ...paths]);
    if (staged.trim()) await git(root, ["commit", "-m", message || "Update from Unfold", "--", ...paths]);
  }
  return { conflicts: [] };
}

async function history(root: string, file: string): Promise<DesktopFileVersion[]> {
  if (!(await isRepository(root))) return [];
  inside(root, file);
  const out = await git(root, ["log", "--follow", "-n", "100", "--format=%H%x1f%s%x1f%an%x1f%aI%x1e", "--", file]);
  return out
    .split("\x1e")
    .map((record) => record.trim())
    .filter(Boolean)
    .map((record) => {
      const [ref = "", message = "", author = "", date = ""] = record.split("\x1f");
      return { ref, message, author, date };
    });
}

// ---- Watching for edits made by other apps ----

const watchers = new Map<string, FSWatcher>();

function watchRoot(root: string, notify: () => void) {
  if (watchers.has(root)) return;
  let timer: NodeJS.Timeout | null = null;
  const watcher = watch(root, { recursive: true }, (_event, filename) => {
    const name = filename ? filename.toString() : "";
    if (name.split(/[\\/]/).some((part) => SKIPPED_FOLDERS.has(part))) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(notify, 300);
  });
  watchers.set(root, watcher);
}

// ---- Window ----

let mainWindow: BrowserWindow | null = null;

async function openFolder() {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, { properties: ["openDirectory", "createDirectory"] });
  const folder = result.canceled ? undefined : result.filePaths[0];
  if (!folder) return null;
  await allowRoot(folder);
  return folder;
}

function registerHandlers() {
  ipcMain.handle(CHANNEL.pickFolder, () => openFolder());
  ipcMain.handle(CHANNEL.listTree, (_e, root) => listTree(assertRoot(root)));
  ipcMain.handle(CHANNEL.readText, (_e, root, file) => fs.readFile(inside(assertRoot(root), file), "utf8"));
  ipcMain.handle(CHANNEL.readBytes, async (_e, root, file) => new Uint8Array(await fs.readFile(inside(assertRoot(root), file))));
  ipcMain.handle(CHANNEL.commit, (_e, root, changes, message) => commit(assertRoot(root), changes as DesktopFileChange[], String(message ?? "")));
  ipcMain.handle(CHANNEL.history, (_e, root, file) => history(assertRoot(root), String(file)));
  ipcMain.handle(CHANNEL.readTextAt, (_e, root, file, ref) => {
    const folder = assertRoot(root);
    inside(folder, file);
    if (typeof ref !== "string" || !/^[0-9a-f]{7,64}$/i.test(ref)) throw new Error("Invalid version.");
    return git(folder, ["show", `${ref}:./${String(file)}`]);
  });
  ipcMain.handle(CHANNEL.branch, async (_e, root) => {
    const folder = assertRoot(root);
    return (await isRepository(folder)) ? (await git(folder, ["rev-parse", "--abbrev-ref", "HEAD"])).trim() : "";
  });
  ipcMain.handle(CHANNEL.reveal, async (_e, root, file) => {
    const folder = assertRoot(root);
    if (file === null) await shell.openPath(folder);
    else shell.showItemInFolder(inside(folder, file));
  });
  ipcMain.handle(CHANNEL.watch, (_e, root) => {
    const folder = assertRoot(root);
    watchRoot(folder, () => mainWindow?.webContents.send(CHANNEL.changed, folder));
  });
  ipcMain.handle(CHANNEL.unwatch, (_e, root) => {
    watchers.get(String(root))?.close();
    watchers.delete(String(root));
  });
}

function buildMenu() {
  const template: MenuItemConstructorOptions[] = [
    ...(process.platform === "darwin" ? [{ role: "appMenu" } as MenuItemConstructorOptions] : []),
    {
      label: "File",
      submenu: [
        {
          label: "Open Folder…",
          accelerator: "CmdOrCtrl+O",
          click: async () => {
            const folder = await openFolder();
            if (folder) mainWindow?.webContents.send(CHANNEL.openFolder, folder);
          },
        },
        { type: "separator" },
        process.platform === "darwin" ? { role: "close" } : { role: "quit" },
      ],
    },
    { role: "editMenu" },
    { role: "viewMenu" },
    { role: "windowMenu" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 720,
    minHeight: 480,
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  mainWindow = window;
  window.on("closed", () => {
    if (mainWindow === window) mainWindow = null;
  });

  const home = DEV_URL ?? APP_URL;
  // Links to other sites open in the browser, never inside the app window.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith(home)) return;
    event.preventDefault();
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
  });
  // In development the page may not be served yet when the window opens.
  if (DEV_URL) window.webContents.on("did-fail-load", () => setTimeout(() => void window.loadURL(home), 500));
  void window.loadURL(home);
}

void app.whenReady().then(async () => {
  // The built page, with every unknown path falling back to index.html like the hosted site.
  protocol.handle("unfold", async (request) => {
    const requested = path.join(RENDERER_DIR, decodeURIComponent(new URL(request.url).pathname));
    let file = path.join(RENDERER_DIR, "index.html");
    if (requested.startsWith(RENDERER_DIR + path.sep) && (await versionOf(requested))) file = requested;
    return net.fetch(pathToFileURL(file).toString());
  });
  await loadRoots();
  registerHandlers();
  buildMenu();
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
