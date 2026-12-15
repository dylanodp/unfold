// Unfold's service worker: the app works offline, and pages read recently stay readable.
// Only public content is cached: a request that carries a GitHub token never is.
const VERSION = "v1";
const SHELL = `unfold-shell-${VERSION}`;
const CONTENT = `unfold-content-${VERSION}`;
const CONTENT_LIMIT = 300;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(["/", "/manifest.webmanifest", "/favicon.svg"])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => !key.endsWith(VERSION)).map((key) => caches.delete(key)))),
  );
  self.clients.claim();
});

async function trim(cache) {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - CONTENT_LIMIT)).map((key) => cache.delete(key)));
}

/** Network first, the cached copy when offline. */
async function networkFirst(request, cacheName, cacheKey = request) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) {
      await cache.put(cacheKey, response.clone());
      if (cacheName === CONTENT) void trim(cache);
    }
    return response;
  } catch (error) {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith("/api/") || url.pathname === "/sw.js") return;
    // Every page is the app; deep links work offline from the cached shell.
    if (request.mode === "navigate") {
      event.respondWith(networkFirst(request, SHELL, "/"));
      return;
    }
    // Built files have content hashes in their names, so a cached copy never goes stale.
    if (url.pathname.startsWith("/assets/")) {
      event.respondWith(caches.match(request).then((cached) => cached ?? networkFirst(request, SHELL)));
      return;
    }
    event.respondWith(networkFirst(request, SHELL));
    return;
  }

  const github = url.hostname === "raw.githubusercontent.com" || url.hostname === "api.github.com";
  if (github && !request.headers.has("authorization")) event.respondWith(networkFirst(request, CONTENT));
});
