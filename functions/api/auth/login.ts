import type { Env } from "../../env";

/** Starts GitHub's OAuth flow. `state` comes from the app, which checks it on return. */
export const onRequestGet: PagesFunction<Env> = ({ request, env }) => {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") ?? "";
  if (!env.GITHUB_CLIENT_ID || !/^[A-Za-z0-9_-]{16,128}$/.test(state)) {
    return new Response("Sign in is not available.", { status: 400 });
  }
  const authorize = new URL("https://github.com/login/oauth/authorize");
  authorize.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  authorize.searchParams.set("redirect_uri", `${url.origin}/api/auth/callback`);
  authorize.searchParams.set("scope", env.GITHUB_SCOPE ?? "repo");
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("allow_signup", "true");
  return Response.redirect(authorize.toString(), 302);
};
