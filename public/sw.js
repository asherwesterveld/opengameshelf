const files=[/*ASSETS*/];
const cacheName='ogs-v2-__BUILD__';
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(files.map(path=>new Request(path,{cache:'reload'}))))));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith('ogs-')&&name!==cacheName)await caches.delete(name);await self.clients.claim()})()));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);if(url.origin!==self.location.origin||req.method!=='GET')return;
 const path=url.pathname==='/'?'/index.html':url.pathname;if(!files.includes(path))return;
 event.respondWith(serve(path,req));
});
async function serve(path,req){const cache=await caches.open(cacheName);const hit=await cache.match(path);if(!hit)return fetch(req);
 // Car Jam requests contiguous records by byte offset. Cache only whole files.
 const range=req.headers.get('range');if(!range||!path.endsWith('.bin'))return hit;
 const parts=/^bytes=(\d+)-(\d*)$/.exec(range);if(!parts)return hit;
 const data=await hit.arrayBuffer(),total=data.byteLength,first=Number(parts[1]),last=parts[2]?Math.min(total-1,Number(parts[2])):total-1;
 if(first>last)return new Response(null,{status:416,headers:{'Content-Range':`bytes */${total}`}});
 return new Response(data.slice(first,last+1),{status:206,headers:{'Content-Range':`bytes ${first}-${last}/${total}`,'Content-Type':'application/octet-stream','Content-Length':String(last-first+1)}})
}
