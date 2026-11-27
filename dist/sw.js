const CACHE='etc-camera-shell-v2';
const SHELL=['./','./index.html','./style.css','./app.js','./domain.js','./storage.js','./camera.js','./watermark.js','./export.js','./catalog.json','./stations.json','./manifest.webmanifest','./assets/logo.png','./assets/Roboto-Regular.ttf'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL))));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET' || url.origin!==self.location.origin)return;
  // Only the application shell is cached. Never cache photos, auth responses or runtime API data.
  const allowed=SHELL.map(p=>new URL(p,self.registration.scope).href);
  if(!allowed.includes(url.href))return;
  event.respondWith(caches.open(CACHE).then(async cache=>{
    const cached=await cache.match(event.request);
    return cached || fetch(event.request);
  }));
});
