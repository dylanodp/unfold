import { useWorkspace } from "@unfold/app/store";
import type { WorkspaceSource } from "@unfold/app/types";

/** Connects the desktop shell to the app's store: the File menu and edits made by other apps. */
export function connectDesktop() {
  window.unfoldDesktop.onOpenFolder((path) => {
    const id = useWorkspace.getState().addLocalWorkspace(path);
    void useWorkspace.getState().activate(id);
  });

  // Reload the file list whenever another app changes the open folder.
  let watched: WorkspaceSource | null = null;
  let stop: (() => void) | null = null;
  useWorkspace.subscribe((state) => {
    if (state.source === watched) return;
    stop?.();
    watched = state.source;
    stop = state.source?.watch?.(() => void useWorkspace.getState().refreshTree()) ?? null;
  });
}
