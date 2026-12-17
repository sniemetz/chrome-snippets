// Shell cache. scripts/build-pwa.js replaces the two marked lines with a content-hash cache name and the file list.
// A new version installs and waits; the page shows "Update available" and sends SKIP_WAITING.
const CACHE = "snippets-dev"; // build-pwa.js replaces this line
const PRECACHE = []; // build-pwa.js replaces this line

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)));
});

// Only our own caches ("snippets-*"): Cache Storage is shared by every site on this origin.
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("snippets-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (e) => {
  if (e.data === "SKIP_WAITING") self.skipWaiting();
});

// Same-origin GETs: cache first. ignoreSearch so the sign-in return (?code=...&state=...) still gets the cached shell.
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});
