// Network-first so new releases show up right away; the cache is the fallback when offline or the
// connection is too slow (1.2 s), so a bad signal never holds the game up for long.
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
let badUntil = 0; // after the network stalls once, don't wait on it again for a bit
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cached = () => caches.match(req, { ignoreSearch: true }).then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : undefined));
    // no-store skips the phone's HTTP cache (GitHub Pages lets it keep files for 10 minutes).
    // Whenever the network answers, even late, the fresh copy goes into the cache for next time.
    const net = fetch(req, { cache: 'no-store' }).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req.url.split('?')[0], copy)); } return r; });
    // Phone says it's offline: straight to the saved copy.
    if ((self.navigator && self.navigator.onLine === false) || Date.now() < badUntil) { const hit = await cached(); if (hit) return hit; }
    // A bad connection (no signal, Wi-Fi without internet) can hang instead of failing: give the
    // network a moment, then use the saved copy rather than keep you waiting.
    const slow = new Promise((ok) => setTimeout(ok, 1200, 'slow'));
    try {
      const r = await Promise.race([net, slow]);
      if (r !== 'slow') return r;
      badUntil = Date.now() + 30000;
      const hit = await cached();
      return hit || await net;
    } catch (err) {
      const hit = await cached();
      if (hit) return hit;
      throw err;
    }
  })());
});
