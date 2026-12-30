// Offline support: network first so updates arrive at once, cached copy when offline.
const CACHE = "strain-v18";
const FILES = ["./", "index.html", "style.css", "app.js", "ui.js", "today.js", "log.js", "workouts.js", "trends.js", "food.js", "food-copy.js", "settings.js", "engine.js", "messages.js", "health.js", "foods.json", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "sample-today.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request.url, { cache: "no-cache" }).then(r => {   // revalidate, so an update is never hidden by the HTTP cache
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match("./"))));
});
