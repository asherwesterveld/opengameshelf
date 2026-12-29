const files = [/*ASSETS*/];
const database = /*DB*/null;
const shellCache = 'ogs-v3-__BUILD__';
const packCache = database && `ogs-db-${database.id}`;
const indexPath = '/db/index.json';
const isShard = path => /^\/db\/.+\.bin$/.test(path);
const shards = files.filter(isShard);
const paths = new Set(files);

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(shellCache);
  await cache.addAll(files.filter(path => !isShard(path)).map(path => new Request(path, { cache: 'reload' })));
})()));

self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) {
    if (name === shellCache || name === packCache) continue;
    if (name.startsWith('ogs-v2-') && database) {
      try {
        await migrateLegacyPack(name);
      } catch (error) {
        // Storage limits must not prevent the lightweight shell from activating.
        console.warn('Could not migrate Car Jam offline puzzles', error);
        continue;
      }
    }
    if (/^ogs-(?:v[123]-|db-)/.test(name)) await caches.delete(name);
  }
  await self.clients.claim();
})()));

async function isVerified(response, expectedDigest) {
  if (response?.status !== 200 || response.headers.has('Content-Range')) return false;
  const bytes = await response.clone().arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return hex === expectedDigest;
}

async function migrateLegacyPack(name) {
  const oldCache = await caches.open(name);
  const current = await caches.open(packCache);
  for (const path of shards) {
    if (await current.match(path)) continue;
    const response = await oldCache.match(path);
    if (await isVerified(response, database.shards[path])) {
      await current.put(path, response);
      // Release old copies as we go rather than holding two full packs at once.
      await oldCache.delete(path);
    }
  }
}

async function packStatus() {
  const index = await caches.match(indexPath, { cacheName: shellCache });
  // Entries in this content-versioned cache are only written after verification.
  const hits = await Promise.all(shards.map(path => caches.match(path, { cacheName: packCache })));
  const completed = hits.filter(response => response?.status === 200 && !response.headers.has('Content-Range')).length;
  return {
    type: 'status',
    completed,
    total: shards.length,
    bytes: database.bytes,
    ready: completed === shards.length && await isVerified(index, database.index),
  };
}

let download;
const downloadPorts = new Set();
async function downloadPack() {
  const shell = await caches.open(shellCache);
  if (!(await isVerified(await shell.match(indexPath), database.index))) {
    const index = await fetch(indexPath, { cache: 'reload' });
    if (!(await isVerified(index, database.index))) throw new Error('Invalid puzzle index');
    await shell.put(indexPath, index);
  }
  const cache = await caches.open(packCache);
  let completed = 0;
  for (const path of shards) {
    const hit = await cache.match(path);
    if (hit?.status !== 200 || hit.headers.has('Content-Range')) {
      const response = await fetch(path, { cache: 'reload' });
      if (!(await isVerified(response, database.shards[path]))) throw new Error(`Invalid puzzle shard: ${path}`);
      await cache.put(path, response);
    }
    completed++;
    for (const port of downloadPorts) port.postMessage({ type: 'progress', completed, total: shards.length });
  }
  const status = await packStatus();
  if (!status.ready) throw new Error('Puzzle files could not be saved');
  return status;
}

self.addEventListener('message', event => {
  const port = event.ports[0];
  if (!database || !port || !['carjam-pack-status', 'carjam-pack-download'].includes(event.data?.type)) return;
  if (event.data.type === 'carjam-pack-download') {
    downloadPorts.add(port);
    download ??= downloadPack().finally(() => { download = undefined; });
  }
  const task = event.data.type === 'carjam-pack-status' ? packStatus() : download;
  event.waitUntil(task.then(
    status => port.postMessage(status),
    () => port.postMessage({ type: 'error' }),
  ).finally(() => {
    downloadPorts.delete(port);
    port.close();
  }));
});

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || req.method !== 'GET') return;
  const routes=/*ROUTES*/{};
  const path = routes[url.pathname.replace(/\/(index\.html)?$/,'')] || (url.pathname === '/' ? '/index.html' : url.pathname);
  if (!paths.has(path)) return;
  event.respondWith(serve(path, req));
});

async function serve(path, req) {
  const binary = isShard(path);
  const hit = await caches.match(path, { cacheName: binary ? packCache : shellCache });
  if (!hit) return fetch(req);
  // Car Jam requests contiguous records by byte offset. Cache only whole files.
  const range = req.headers.get('range');
  if (!range || !binary) return hit;
  const parts = /^bytes=(\d+)-(\d*)$/.exec(range);
  if (!parts) return hit;
  const data = await hit.arrayBuffer();
  const total = data.byteLength;
  const first = Number(parts[1]);
  const last = parts[2] ? Math.min(total - 1, Number(parts[2])) : total - 1;
  if (first > last) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } });
  return new Response(data.slice(first, last + 1), {
    status: 206,
    headers: {
      'Content-Range': `bytes ${first}-${last}/${total}`,
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(last - first + 1),
    },
  });
}
