const VERSION = '0.1.1',
  CACHE = `etc-camera-shell-${VERSION}`;
const SHELL = [
  './',
  './index.html',
  ...[
    'style.css',
    'app.js',
    'domain.js',
    'storage.js',
    'camera.js',
    'watermark.js',
    'export.js',
  ].map((p) => `./${p}?v=${VERSION}`),
  './catalog.json',
  './stations.json',
  './manifest.webmanifest',
  './assets/logo.png',
  './assets/Roboto-Regular.ttf',
];
self.addEventListener('install', (event) =>
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // A refresh must retrieve the fix even when an older shell is already cached.
  // Fall back to the complete cached shell without touching IndexedDB or photo blobs.
  if (
    event.request.mode === 'navigate' &&
    (url.pathname === new URL('./', self.registration.scope).pathname ||
      url.pathname === new URL('./index.html', self.registration.scope).pathname)
  ) {
    event.respondWith(
      fetch(event.request).catch(async () => {
        const cache = await caches.open(CACHE);
        return (await cache.match('./index.html')) || Response.error();
      }),
    );
    return;
  }
  // Only the application shell is cached. Never cache photos, auth responses or runtime API data.
  const allowed = SHELL.map((p) => new URL(p, self.registration.scope).href);
  if (!allowed.includes(url.href)) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(event.request);
      return cached || fetch(event.request);
    }),
  );
});
