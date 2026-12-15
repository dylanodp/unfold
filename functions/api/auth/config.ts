import type { Env } from "../../env";

/** Tells the app whether "Sign in with GitHub" is set up on this deployment. */
export const onRequestGet: PagesFunction<Env> = ({ env }) =>
  Response.json(
    { enabled: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) },
    { headers: { "Cache-Control": "no-store" } },
  );
