// Network-first so new releases show up right away; the cache is only the offline fallback.
// The cache name comes from src/version.js (bump BUILD there on every release, not here).
importScripts('src/version.js');
const CACHE = 'backroom-' + self.BUILD;
const FILES = ['./', 'index.html', 'src/style.css', 'src/version.js', 'src/theme.js', 'src/game.js', 'src/wheel.js', 'src/ui.js', 'manifest.webmanifest', 'icon.svg', 'logo.svg', 'icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    try {
      // no-store skips the phone's HTTP cache (GitHub Pages lets it keep files for 10 minutes).
      const r = await Promise.race([fetch(req, { cache: 'no-store' }), new Promise((_, no) => setTimeout(no, 5000))]);
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req.url.split('?')[0], copy)); } // one entry per file
      return r;
    } catch (err) {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') return caches.match('index.html');
      throw err;
    }
  })());
});
