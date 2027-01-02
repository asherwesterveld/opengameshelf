const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

function launchOpts() {
  const exe =
    process.env.CHROME ||
    process.env.CHROMIUM ||
    process.env.CHROME_PATH ||
    (fs.existsSync('/run/current-system/sw/bin/chromium')
      ? '/run/current-system/sw/bin/chromium'
      : undefined);
  return { ...(exe ? { executablePath: exe } : {}), args: ['--no-sandbox'] };
}

(async () => {
  const b = await chromium.launch(launchOpts());
  try {
    const a = await b.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const z = await b.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    const base = process.env.BASE || 'http://127.0.0.1:4173/';
    for (const p of [a, z]) {
      p.setDefaultTimeout(5000);
      p.on('pageerror', (e) => errors.push(e.message));
      await p.goto(base);
    }

    const move = async (p, id, i) => {
      await p.locator('#roll').click();
      if (id === 'dice') await p.locator('#score' + Math.floor(i / 4)).click();
    };

    for (const id of ['dice', 'race']) {
      // 4P Pass & play
      await a.click('#bottomNav [data-tab="shelf"]');
      await a.click(`#shelfCards .ogs-card[data-game="${id}"]`);
      await a.selectOption('#launchSeats', '4');
      await a.click('#launchSheet [data-launch-mode="local"]');
      for (let i = 0; i < (id === 'dice' ? 52 : 4); i++) {
        await move(a, id, i);
      }
      if (id === 'dice') await a.waitForSelector('#winner');
      await a.click('#home');

      // 3P g1. encrypted mail
      await a.click('#bottomNav [data-tab="shelf"]');
      await a.click(`#shelfCards .ogs-card[data-game="${id}"]`);
      await a.selectOption('#launchSeats', '3');
      await a.click('#launchSheet [data-launch-mode="mail"]');
      const key = await a.locator('#key').inputValue();
      const y = await b.newPage({ viewport: { width: 1280, height: 800 } });
      y.setDefaultTimeout(5000);
      const peers = [a, z, y];
      for (let i = 0; i < 3; i++) {
        const p = peers[i];
        const q = peers[(i + 1) % 3];
        await p.locator('#roll').click();
        if (id === 'dice') await p.locator('#score0').click();
        const url = await p.locator('#out').inputValue();
        await q.goto(url);
        await q.fill('#key', key);
        await q.click('#unlock');
      }
      await a.locator('#roll').waitFor();
      await y.close();
      await a.click('#home');
      await z.goto(base);

      // 2P e3_ encrypted mail
      await a.click('#bottomNav [data-tab="shelf"]');
      await a.click(`#shelfCards .ogs-card[data-game="${id}"]`);
      await a.selectOption('#launchSeats', '2');
      await a.click('#launchSheet [data-launch-mode="mail"]');
      await a.locator('#roll').click();
      if (id === 'dice') await a.locator('#score0').click();
      const e3Url = await a.locator('#out').inputValue();
      assert(e3Url.includes('#e3_'), `Expected e3_ link for 2P ${id}`);
      await z.goto(e3Url);
      await z.locator('#roll').waitFor();
      await a.click('#home');

      // Solo AI mode
      await a.click('#bottomNav [data-tab="shelf"]');
      await a.click(`#shelfCards .ogs-card[data-game="${id}"]`);
      await a.click('#launchSheet [data-launch-mode="solo"]');
      await a.locator('#roll').click();
      if (id === 'dice') await a.locator('#score0').click();
      await a.locator('.game-status-mode').getByText('Solo · vs Bot').waitFor();
      await a.click('#home');

      console.log(id, '4P local, 3P g1., 2P e3_, and Solo AI passed');
    }

    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
