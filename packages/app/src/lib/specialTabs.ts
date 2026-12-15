/** Tabs that are views, not files. Their paths start with ":" which no file path can. */
/**
 * The workspace's Home page, built by Unfold (not a file). It is the docked first tab and is
 * showing whenever no other tab is: in the store that is `activePath === null`, so it is never
 * saved in the tab list.
 */
export const HOME_TAB = ":home";
export const CHANGES_TAB = ":changes";
export const PROPOSALS_TAB = ":proposals";
export const proposalTab = (number: number) => `:proposal/${number}`;
/** Tells views showing proposal counts that one was opened, merged or closed here. */
export const PROPOSALS_CHANGED = "unfold:proposals-changed";
export const noteProposalsChanged = () => window.dispatchEvent(new Event(PROPOSALS_CHANGED));
export const isSpecialTab = (path: string | null | undefined) => path?.startsWith(":") === true;
export const proposalNumberOf = (path: string | null | undefined) => {
  const match = /^:proposal\/(\d+)$/.exec(path ?? "");
  return match ? Number(match[1]) : null;
};
