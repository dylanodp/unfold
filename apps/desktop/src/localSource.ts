import { CommitConflictError } from "@unfold/app/errors";
import { mimeTypeOf } from "@unfold/app/paths";
import type { WorkspaceSource } from "@unfold/app/types";

import type { DesktopApi } from "../shared/api";

/** A folder on this computer as a workspace: files from disk, history and commits from git. */
export function createLocalSource(api: DesktopApi, root: string): WorkspaceSource {
  let branch = "";
  return {
    kind: "local",
    async access() {
      return "write";
    },
    async listTree() {
      branch = await api.branch(root);
      return api.listTree(root);
    },
    readText: (path) => api.readText(root, path),
    async readBlobUrl(path) {
      const bytes = await api.readBytes(root, path);
      return URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeTypeOf(path) }));
    },
    async commit(changes, message) {
      const { conflicts } = await api.commit(root, changes, message);
      if (conflicts.length > 0) throw new CommitConflictError(conflicts, "on this computer");
    },
    history: (path) => api.history(root, path),
    readTextAt: (path, ref) => api.readTextAt(root, path, ref),
    ref: () => branch,
    watch(onChange) {
      void api.watch(root);
      const stop = api.onChanged((changedRoot) => {
        if (changedRoot === root) onChange();
      });
      return () => {
        stop();
        void api.unwatch(root);
      };
    },
  };
}
