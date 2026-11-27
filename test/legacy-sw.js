// Test fixture only: a cached v0.1.0 page and a stale storage module.
// The development server exposes this file; GitHub Pages never publishes test/.
const CACHE = 'etc-test-legacy-shell';
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const page = new Response(
        '<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>KIỂM THỬ CACHE CŨ</title></head><body><h1>KIỂM THỬ BẢN CŨ</h1></body></html>',
        { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
      );
      await cache.put(new URL('./', self.registration.scope), page.clone());
      await cache.put(new URL('./index.html', self.registration.scope), page);
      await cache.put(
        new URL('./storage.js', self.registration.scope),
        new Response("throw Error('TEST: stale database connection');", {
          headers: { 'Content-Type': 'text/javascript' },
        }),
      );
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) =>
  event.respondWith(
    caches
      .open(CACHE)
      .then(async (cache) => (await cache.match(event.request)) || fetch(event.request)),
  ),
);
