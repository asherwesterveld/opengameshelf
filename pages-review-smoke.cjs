const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

(async () => {
  const { createServer } = await import('vite');
  const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'silent' });
  await server.listen();
  const base = server.resolvedUrls.local[0];
  const browser = await chromium.launch({ executablePath: '/run/current-system/sw/bin/chromium' });
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    for (const fragment of ['unknown', 'daily-2099-01-01', 'daily-2024-02-31']) {
      await page.goto(base + '#' + fragment);
      await page.click('#solo');
      assert.equal(page.url(), base + 'green-light/', fragment);
      await page.goBack();
      assert.equal(page.url(), base + '#' + fragment, 'back to shelf: ' + fragment);
      await page.waitForSelector('#solo');
      await page.goForward();
      assert.equal(page.url(), base + 'green-light/', 'forward to game: ' + fragment);
    }
    await page.goto(base + '#solo2');
    await page.waitForSelector('#grid');
    assert.equal(page.url(), base + 'green-light/#solo2');
    await page.goto(base + '#trail-10');
    await page.waitForSelector('#grid');
    assert.equal(page.url(), base + 'mine-trail/#trail-10');
    await page.goto(base + '#daily-2024-01-01');
    await page.waitForSelector('.play');
    assert.match(page.url(), /\/#daily-2024-01-01$/);
    console.log('Shelf fragment history passed');
    for (const path of ['carjam', 'carjam/', 'carjam/index.html']) {
      const response = await fetch(base + path + '?mode=print&code=abc', { redirect: 'manual' });
      assert.equal(response.status, 200, path);
      assert.match(await response.text(), /src\/carjam\/main\.tsx/, path);
      await page.goto(base + path + '?mode=print');
      assert.equal(new URL(page.url()).search, '?mode=print', path);
      await page.waitForSelector('#root');
      await page.waitForFunction(() => document.title.includes('Print Studio'));
    }
    const guide = await fetch(base + 'carjam/guide.html?x=1');
    assert.equal(guide.status, 200);
    assert.match(await guide.text(), /Car Jam Guide/);
    console.log('Car Jam dev routes passed');
  } finally {
    await browser.close();
    await server.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
