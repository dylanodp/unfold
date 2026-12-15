import { create } from "zustand";

import { readStorage, writeStorage } from "./store";

/** The side panel's tabs, in the order they are shown. */
export type PanelTab = "agent" | "info" | "comments" | "history";

const PANEL_TAB_KEY = "unfold:panel-tab:v1";

function savedTab(): PanelTab | null {
  const saved = readStorage<string | null>(PANEL_TAB_KEY, null);
  // "outline" was the Info tab's earlier name.
  if (saved === "outline") return "info";
  return saved === "agent" || saved === "info" || saved === "comments" || saved === "history" ? saved : null;
}

/**
 * Which side-panel tab is showing (null until the person picks one; the panel then defaults to
 * Agent, or Info for read-only visitors), and requests from elsewhere to show the panel.
 * `openRequests` goes up on each request; the app opens the panel when it changes.
 */
export const usePanel = create<{ readonly tab: PanelTab | null; readonly openRequests: number }>()(() => ({
  tab: savedTab(),
  openRequests: 0,
}));

export function setPanelTab(tab: PanelTab) {
  writeStorage(PANEL_TAB_KEY, tab);
  usePanel.setState({ tab });
}

/** Shows the side panel on a tab, opening the panel if it is closed. */
export function showPanelTab(tab: PanelTab) {
  setPanelTab(tab);
  usePanel.setState((state) => ({ openRequests: state.openRequests + 1 }));
}

/**
 * "Ask agent" from anywhere (the editor toolbar, a menu): opens the panel on its Agent tab and
 * puts the cursor in the message box. `count` goes up on each request, so the panel can tell a
 * new request from one it already handled, even if it mounts afterwards.
 */
export const useAskAgent = create<{ readonly count: number }>()(() => ({ count: 0 }));

export function askAgent() {
  showPanelTab("agent");
  useAskAgent.setState((state) => ({ count: state.count + 1 }));
}
