/* global version, files */
// Let existing tabs finish with their own chunks before switching builds.
self.addEventListener("install", event => event.waitUntil((async () => {
  const cache = await caches.open(version);
  const requests = Object.entries(files).map(([url, integrity]) =>
    new Request(url, { integrity, cache: "reload", credentials: "omit" }));
  try {
    for (let i = 0; i < requests.length; i += 6) {
      await cache.addAll(requests.slice(i, i + 6));
    }
  } catch (error) {
    await caches.delete(version);
    throw error;
  }
})()));

self.addEventListener("activate", event => event.waitUntil((async () => {
  for (const name of await caches.keys()) {
    if (name.startsWith("levelia-shell-") && name !== version) await caches.delete(name);
  }
})()));

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin ||
      !Object.hasOwn(files, url.pathname) ||
      (url.pathname === "/" && request.mode !== "navigate")) return;
  event.respondWith((async () => {
    const cache = await caches.open(version);
    const hit = await cache.match(url.pathname);
    if (!hit) return fetch(request);
    // Preserve the requesting URL fragment used by Turbopack workers.
    return request.destination === "worker" ? new Response(hit.body, { headers: hit.headers }) : hit;
  })());
});
