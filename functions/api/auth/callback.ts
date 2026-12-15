import type { Env } from "../../env";

/**
 * Exchanges GitHub's code for a token (the one step that needs the client secret) and hands the
 * token to the app in the URL fragment, which browsers never send to a server. Nothing is stored.
 */
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const back = (fragment: Record<string, string>) =>
    new Response(null, {
      status: 302,
      headers: {
        Location: `/auth/callback#${new URLSearchParams(fragment).toString()}`,
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code");
  if (url.searchParams.get("error")) return back({ error: url.searchParams.get("error") ?? "denied", state });
  if (!code || !env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) return back({ error: "unavailable", state });

  const response = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "Unfold" },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: `${url.origin}/api/auth/callback`,
    }),
  });
  const result = (await response.json().catch(() => ({}))) as { access_token?: string; error?: string };
  if (!result.access_token) return back({ error: result.error ?? "exchange_failed", state });
  return back({ token: result.access_token, state });
};
