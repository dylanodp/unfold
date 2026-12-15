/** Files changed underneath an edit, so committing would overwrite someone else's work. */
export class CommitConflictError extends Error {
  constructor(
    readonly paths: ReadonlyArray<string>,
    where = "on GitHub",
  ) {
    super(`These files changed ${where} since you opened them: ${paths.join(", ")}.`);
  }
}
