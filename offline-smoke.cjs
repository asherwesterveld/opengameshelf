const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
let upgrade = false;
const server = require("node:http").createServer(async (req, res) => {
  try {
    if (req.url === "/old") {
      res.setHeader("Content-Type", "text/html");
      return res.end("<!doctype html><title>Previous release</title>");
    }
    if (req.url === "/sw.js" && !upgrade) {
      res.setHeader("Content-Type", "application/javascript");
      return res.end(
        `self.addEventListener('install',e=>e.waitUntil(caches.open('ogs-v1-old')));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))`,
      );
    }
    const src = await fetch(
      (process.env.BASE || "http://127.0.0.1:4173/") + req.url.slice(1),
    );
    res.statusCode = src.status;
    res.setHeader(
      "Content-Type",
      src.headers.get("content-type") || "application/octet-stream",
    );
    res.end(Buffer.from(await src.arrayBuffer()));
  } catch {
    res.writeHead(502).end();
  }
});
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME || "/run/current-system/sw/bin/chromium",
  });
  try {
    const p = await b.newPage({ viewport: { width: 360, height: 800 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(5500);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${server.address().port}/`; // Install a prior version at the same test origin before taking the new shell offline.
    await p.goto(base + "old");
    await p.evaluate(async () => {
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      await caches.open("other-app");
    });
    await p.waitForFunction(() => navigator.serviceWorker.controller !== null);
    assert(await p.evaluate(() => caches.has("ogs-v1-old")));
    upgrade = true;
    await p.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      await reg.update();
    });
    await p.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      const worker = reg.installing || reg.waiting;
      if (!worker) throw Error("No new worker");
      await new Promise((resolve, reject) => {
        const check = () => {
          if (worker.state === "installed") resolve();
          if (worker.state === "redundant") reject(Error("Install failed"));
        };
        worker.addEventListener("statechange", check);
        check();
      });
    });
    await p.goto("about:blank");
    await p.goto(base);
    await p.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      const next = reg.waiting || reg.active;
      await new Promise((resolve) => {
        const check = () => {
          if (next.state === "activated") resolve();
        };
        next.addEventListener("statechange", check);
        check();
      });
    });
    assert.equal(await p.evaluate(() => caches.has("ogs-v1-old")), false);
    assert(await p.evaluate(() => caches.has("other-app")));
    await p.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await p.waitForFunction(() => navigator.serviceWorker.controller !== null);
    assert(await p.evaluate(async () => !!(await caches.match("/index.html"))));
    await p.context().setOffline(true);
    await p.reload();
    await p.waitForSelector("#race");
    assert.equal(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    assert.equal(
      await p.locator('a[href="/carjam.html"]').count(),
      1,
      "Car Jam must be local",
    );
    await p.click('a[href="/carjam.html"]');
    await p.waitForSelector("#root > *");
    assert.deepEqual(
      await p.evaluate(async () => {
        const r = await fetch("/db/m10.bin", {
          headers: { Range: "bytes=0-15" },
        });
        return [r.status, (await r.arrayBuffer()).byteLength];
      }),
      [206, 16],
    );
    await p.goto(base + "?offline=1");
    await p.click("#race");
    await p.click("#roll");
    assert.deepEqual(errors, []);
    console.log(
      "offline shelf, Car Jam shell, database ranges and game action verified",
    );
  } finally {
    server.close();
    await b.close();
  }
})();
