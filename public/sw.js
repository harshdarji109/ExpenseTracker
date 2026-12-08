const version = "et-public-v1";
const files = ["/offline.html", "/ledger-192.png", "/ledger-512.png", "/manifest.webmanifest"];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(version).then(cache => cache.addAll(files)));
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("et-public-") && key !== version) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/__/")) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => (await caches.open(version)).match("/offline.html")));
  } else if (files.includes(url.pathname) && !url.search) {
    event.respondWith(caches.open(version).then(async cache => (await cache.match(request)) || fetch(request)));
  }
});
