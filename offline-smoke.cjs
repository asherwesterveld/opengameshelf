const fs = require('node:fs');
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');

const isShard = path => /^\/db\/.+\.bin$/.test(path);
const binaryRequests = [];
let revision = 0;
let corruptShard = false;
let holdShard;
let legacy = false;
let offline = false;

async function asset(path) {
  if (!process.env.BASE) return readFile(join(__dirname, 'dist', path));
  const response = await fetch(new URL(path, process.env.BASE));
  if (!response.ok) throw Error(`Missing asset ${path}`);
  return Buffer.from(await response.arrayBuffer());
}

function manifest(worker) {
  return JSON.parse(worker.toString().match(/^const files\s*=\s*(\[[^\n]+\]);/m)[1]);
}

const server = require('node:http').createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const path = pathname === '/' ? '/index.html' : pathname;
  // Workers can still reach the loopback fixture while the page emulates offline.
  if (offline) return res.destroy();
  try {
    if (path === '/old') {
      res.setHeader('Content-Type', 'text/html');
      return res.end('<!doctype html><title>Previous release</title>');
    }
    let body = await asset(path);
    const media = { html: 'text/html', js: 'application/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml' };
    res.setHeader('Content-Type', media[path.split('.').pop()] || 'application/octet-stream');
    if (path === '/sw.js') {
      res.setHeader('Cache-Control', 'no-store');
      if (legacy) {
        return res.end(`const files=${JSON.stringify(manifest(body))};self.addEventListener('install',e=>e.waitUntil(caches.open('ogs-v2-old').then(c=>c.addAll(files))));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));`);
      }
      body = Buffer.from(body.toString().replace(/ogs-v3-[a-f0-9]+/, `ogs-v3-smoke-${revision}`) + `\n// Smoke revision ${revision}`);
    }
    if (isShard(path)) {
      binaryRequests.push({ path, range: req.headers.range });
      if (path === '/db/m02.bin' && !req.headers.range) {
        await holdShard;
        if (corruptShard) body[0] ^= 255;
      }
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
      if (range) {
        const start = Number(range[1]);
        const end = range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
        res.statusCode = 206;
        res.setHeader('Content-Range', `bytes ${start}-${end}/${body.length}`);
        body = body.subarray(start, end + 1);
      }
    }
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});

async function controlled(page) {
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

async function setOffline(page, value) {
  offline = value;
  await page.context().setOffline(value);
}

async function update(page, base) {
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    await registration.update();
    if (registration.waiting) return;
    const worker = registration.installing;
    if (!worker) throw Error('No replacement worker');
    await new Promise((resolve, reject) => {
      const check = () => {
        if (worker.state === 'installed') resolve();
        if (worker.state === 'redundant') reject(Error('Install failed'));
      };
      worker.addEventListener('statechange', check);
      check();
    });
  });
  await page.goto('about:blank');
  await page.goto(`${base}old`);
  await controlled(page);
}

async function range(page, range = 'bytes=0-15') {
  return page.evaluate(async range => {
    const response = await fetch('/db/m10.bin', { headers: { Range: range } });
    return [response.status, response.headers.get('Content-Range'), (await response.arrayBuffer()).byteLength];
  }, range);
}

async function main() {
  const exe =
    process.env.CHROME ||
    process.env.CHROMIUM ||
    process.env.CHROME_PATH ||
    (fs.existsSync('/run/current-system/sw/bin/chromium')
      ? '/run/current-system/sw/bin/chromium'
      : undefined);
  const b = await chromium.launch({
    ...(exe ? { executablePath: exe } : {}),
    args: ['--no-sandbox'],
  });
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}/`;
    const p = await b.newPage({ viewport: { width: 360, height: 800 } });
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.goto(base);
    await controlled(p);
    assert.deepEqual(binaryRequests, [], 'First shell install must not request any DB binaries');
    await p.evaluate(() => caches.open('other-app').then(() => {}));
    await setOffline(p, true);
    await p.reload();
    await p.click('#bottomNav [data-tab="shelf"]');
    await p.click('#shelfCards .ogs-card[data-game="race"]');
    await p.click('#launchSheet [data-launch-mode="local"]');
    await p.click('#roll');
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.goto(`${base}carjam.html`);
    await p.getByRole('button', { name: 'New Game', exact: true }).waitFor();
    await assert.rejects(range(p), /Failed to fetch/);
    await setOffline(p, false);

    const download = p.getByRole('button', { name: 'Download offline puzzles' });
    const ready = p.getByText('Offline puzzles ready', { exact: true });
    corruptShard = true;
    let releaseShard;
    holdShard = new Promise(resolve => { releaseShard = resolve; });
    await download.click();
    try {
      await p.getByRole('progressbar', { name: 'Offline puzzle download progress' }).waitFor();
      await p.getByText(/^1 of \d+ files saved$/).waitFor();
    } finally {
      releaseShard();
    }
    await p.getByRole('alert').filter({ hasText: 'Could not download offline puzzles' }).waitFor();
    assert.equal(await ready.count(), 0);
    assert.equal(binaryRequests.at(-1).range, undefined, 'Pack must request a full shard');
    corruptShard = false;
    binaryRequests.length = 0;
    await download.click();
    await ready.waitFor();
    const downloaded = binaryRequests.filter(r => !r.range).map(r => r.path).sort();
    const shards = manifest(await asset('/sw.js')).filter(isShard).sort();
    assert.deepEqual(downloaded, shards.slice(1), 'Retry must reuse the first verified shard');

    assert(await p.evaluate(async () => {
      for (const name of await caches.keys()) {
        if (await (await caches.open(name)).delete('/db/m10.bin')) return true;
      }
      return false;
    }));
    await p.reload();
    await download.waitFor();
    assert.equal(await ready.count(), 0, 'Missing cache data must invalidate readiness after reload');
    binaryRequests.length = 0;
    await download.click();
    await ready.waitFor();
    assert.deepEqual(binaryRequests, [{ path: '/db/m10.bin', range: undefined }]);

    revision++;
    binaryRequests.length = 0;
    await update(p, base);
    assert.deepEqual(binaryRequests, [], 'A shell-only upgrade must not refetch the DB');
    assert(await p.evaluate(() => caches.has('other-app')));
    await setOffline(p, true);
    await p.goto(`${base}carjam.html`);
    await ready.waitFor();
    const size = (await asset('/db/m10.bin')).length;
    assert.deepEqual(await range(p), [206, `bytes 0-15/${size}`, 16]);
    assert.deepEqual(await range(p, `bytes=${size}-`), [416, `bytes */${size}`, 0]);
    const code = p.locator('.single-card-meta code');
    await code.waitFor();
    const previousCode = await code.textContent();
    await p.getByRole('button', { name: 'New Game', exact: true }).click();
    await p.waitForFunction(previous => {
      const next = document.querySelector('.single-card-meta code')?.textContent;
      return Boolean(next && next !== previous);
    }, previousCode);
    await p.getByRole('button', { name: 'Hint' }).click();
    await p.getByText(/^1 \/ \d+ MOVES$/).waitFor();
    assert.deepEqual(errors, []);

    await setOffline(p, false);
    const previous = await b.newPage();
    legacy = true;
    await previous.goto(`${base}old`);
    await previous.evaluate(() => navigator.serviceWorker.register('/sw.js').then(() => {}));
    await controlled(previous);
    assert(await previous.evaluate(() => caches.has('ogs-v2-old')));
    legacy = false;
    binaryRequests.length = 0;
    await update(previous, base);
    assert.equal(await previous.evaluate(() => caches.has('ogs-v2-old')), false);
    assert.deepEqual(binaryRequests, [], 'Legacy migration must not refetch unchanged shards');
    await setOffline(previous, true);
    await previous.goto(`${base}carjam.html`);
    await previous.getByText('Offline puzzles ready', { exact: true }).waitFor();
    assert.deepEqual(await range(previous), [206, `bytes 0-15/${size}`, 16]);
    console.log('Lightweight shell, opt-in download and retry, offline range and play, and both upgrades passed');
  } finally {
    server.close();
    await b.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
