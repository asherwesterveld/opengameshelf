const shell=['/','/manifest.webmanifest','/icon192.png','/icon512.png',/*ASSETS*/];
const cacheName='ogs-v1-'+shell.slice(4).join('-');
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(shell))));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('ogs-')&&k!==cacheName)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(u.origin!==self.location.origin||e.request.method!=='GET'||!shell.includes(u.pathname))return;e.respondWith(caches.open(cacheName).then(async c=>await c.match(u.pathname)||fetch(e.request)))})