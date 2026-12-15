import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";

import type { CHANNEL as SharedChannel, DesktopApi } from "../shared/api";

// A sandboxed preload script cannot load other files, so the channel names are repeated here.
// The type makes the compiler reject any name that differs from shared/api.ts.
const CHANNEL: typeof SharedChannel = {
  pickFolder: "unfold:pick-folder",
  listTree: "unfold:list-tree",
  readText: "unfold:read-text",
  readBytes: "unfold:read-bytes",
  commit: "unfold:commit",
  history: "unfold:history",
  readTextAt: "unfold:read-text-at",
  branch: "unfold:branch",
  reveal: "unfold:reveal",
  watch: "unfold:watch",
  unwatch: "unfold:unwatch",
  changed: "unfold:changed",
  openFolder: "unfold:open-folder",
};

const listen = <T>(channel: string, listener: (value: T) => void) => {
  const handler = (_event: IpcRendererEvent, value: T) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.off(channel, handler);
  };
};

const api: DesktopApi = {
  pickFolder: () => ipcRenderer.invoke(CHANNEL.pickFolder),
  listTree: (root) => ipcRenderer.invoke(CHANNEL.listTree, root),
  readText: (root, path) => ipcRenderer.invoke(CHANNEL.readText, root, path),
  readBytes: (root, path) => ipcRenderer.invoke(CHANNEL.readBytes, root, path),
  commit: (root, changes, message) => ipcRenderer.invoke(CHANNEL.commit, root, changes, message),
  history: (root, path) => ipcRenderer.invoke(CHANNEL.history, root, path),
  readTextAt: (root, path, ref) => ipcRenderer.invoke(CHANNEL.readTextAt, root, path, ref),
  branch: (root) => ipcRenderer.invoke(CHANNEL.branch, root),
  reveal: (root, path) => ipcRenderer.invoke(CHANNEL.reveal, root, path),
  watch: (root) => ipcRenderer.invoke(CHANNEL.watch, root),
  unwatch: (root) => ipcRenderer.invoke(CHANNEL.unwatch, root),
  onChanged: (listener) => listen<string>(CHANNEL.changed, listener),
  onOpenFolder: (listener) => listen<string>(CHANNEL.openFolder, listener),
};

contextBridge.exposeInMainWorld("unfoldDesktop", api);
