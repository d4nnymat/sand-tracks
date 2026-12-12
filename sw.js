// Offline support: app shell + Leaflet stale-while-revalidate, map tiles cache-first.
// Overpass results are cached by the page itself (Cache API key "last-overpass").
const SHELL = 'shell-v1', TILES = 'tiles-v1', MAX_TILES = 2000;
const LEAFLET = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/';

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(['./', LEAFLET + 'leaflet.js', LEAFLET + 'leaflet.css'])));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

let puts = 0;
async function trimTiles(cache) {
  if (++puts % 50) return;
  const keys = await cache.keys(); // insertion order, so oldest first
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_TILES)).map(k => cache.delete(k)));
}

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.hostname.includes('overpass')) return;

  if (url.origin === location.origin || req.url.startsWith(LEAFLET)) {
    // stale-while-revalidate: instant offline load, updates show on next open
    const fresh = fetch(req).then(r => {
      if (r.ok) { const c = r.clone(); caches.open(SHELL).then(x => x.put(req, c)); }
      return r;
    });
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fresh));
    e.waitUntil(fresh.catch(() => {}));
    return;
  }

  // tiles: cache-first, cache on view only (no prefetching, per OSM tile policy)
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
    if (r.ok) {
      const c = r.clone();
      e.waitUntil(caches.open(TILES).then(x => x.put(req, c).then(() => trimTiles(x))));
    }
    return r;
  })));
});
