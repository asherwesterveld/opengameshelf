const files=["/assets/AboutModal-E8EqToPg.js","/assets/GeneratorControls-eeqKJljF.js","/assets/ProgressModal-Cn_nD22G.js","/assets/QrScannerModal-CxooOcF0.js","/assets/ShareCardModal-Qrnlntxv.js","/assets/SolutionModal-CQJVO_jp.js","/assets/browser-DlLC0fFp.js","/assets/carjam-DpaQ7ELl.css","/assets/carjam-jolaJJDg.js","/assets/generator.worker-CcJ3Z_BK.js","/assets/index-BcDuyIKA.js","/assets/index-KkMZ5icz.css","/assets/platform-CagOcXYD.js","/carjam.html","/carjam/guide.html","/carjam/logo.svg","/db/index.json","/db/m01.bin","/db/m02.bin","/db/m03.bin","/db/m04.bin","/db/m05.bin","/db/m06.bin","/db/m07.bin","/db/m08.bin","/db/m09.bin","/db/m10.bin","/db/m11.bin","/db/m12.bin","/db/m13.bin","/db/m14.bin","/db/m15.bin","/db/m16.bin","/db/m17.bin","/db/m18.bin","/db/m19.bin","/db/m20.bin","/db/m21.bin","/db/m22.bin","/db/m23.bin","/db/m24.bin","/db/m25.bin","/db/m26.bin","/db/m27.bin","/db/m28.bin","/db/m29.bin","/db/m30.bin","/db/m31.bin","/db/m32.bin","/db/m33.bin","/db/m34.bin","/db/m35.bin","/db/m36.bin","/db/m37.bin","/db/m38.bin","/db/m39.bin","/db/m40.bin","/db/m41.bin","/db/m42.bin","/db/m43.bin","/db/m44.bin","/db/m45.bin","/db/m46.bin","/db/m47.bin","/db/m48.bin","/db/m49.bin","/db/m50.bin","/db/m51.bin","/icon192.png","/icon512.png","/index.html","/manifest.webmanifest"];
const cacheName='ogs-v2-11a55882313d1a19b9edbf11';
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
