export interface Env {
  /** OAuth app client ID (a plain environment variable). */
  readonly GITHUB_CLIENT_ID?: string;
  /** OAuth app client secret (an encrypted secret). */
  readonly GITHUB_CLIENT_SECRET?: string;
  /** Scopes to request; "repo" (default) covers private repositories, "public_repo" only public ones. */
  readonly GITHUB_SCOPE?: string;
}
