const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

const base = process.env.BASE || 'http://127.0.0.1:4173/';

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
  const browser = await chromium.launch(launchOpts());
  try {
    const a = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const b = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    for (const p of [a, b]) {
      p.setDefaultTimeout(6000);
      p.on('pageerror', (e) => errors.push(e.message));
      await p.goto(base);
    }

    // Native WebView must not offer By message on Tide Vault
    const native = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await native.addInitScript(() => {
      window.Capacitor = { isNativePlatform: () => true };
    });
    await native.goto(base);
    await native.click('#bottomNav [data-tab="shelf"]');
    await native.click('#shelfCards .ogs-card[data-game="duel"]');
    assert.equal(
      await native.locator('#launchSheet [data-launch-mode="mail"]').count(),
      0,
      'Do not strand private bids in a native WebView',
    );
    await native.close();

    const bids = [
      [2, 2],
      [4, 0],
      [0, 1],
    ];
    const win = (p) =>
      p
        .locator('#duelResult')
        .filter({ hasText: /Player 1 wins|You win/ })
        .waitFor();

    // Pass & Play with PrivacyVeil + resume
    await a.click('#bottomNav [data-tab="shelf"]');
    await a.click('#shelfCards .ogs-card[data-game="duel"]');
    await a.click('#launchSheet [data-launch-mode="local"]');
    for (const [roundIdx, pair] of bids.entries()) {
      for (const n of pair) {
        await a.click('#ready');
        await a.click('#bid' + n);
        await a.waitForSelector('#ready, #both');
        assert.equal(await a.locator('[id^=bid]').count(), 0);
      }
      if (roundIdx === 0) {
        await a.goto(base);
        await a.locator('.save-row .save-resume').first().click();
      }
      await a.click('#both');
    }
    await win(a);
    await a.click('#again');
    await a.waitForSelector('#ready');
    await a.click('#home');

    // Solo AI mode
    await a.click('#bottomNav [data-tab="shelf"]');
    await a.click('#shelfCards .ogs-card[data-game="duel"]');
    await a.click('#launchSheet [data-launch-mode="solo"]');
    for (let t = 0; t < 3; t++) {
      await a.locator('#bid0').waitFor();
      await a.click('#bid1');
      await a.locator('#both').waitFor();
      await a.click('#both');
    }
    await a.locator('#duelResult').waitFor();
    await a.click('#home');

    // Encrypted e3_ By message across two isolated browser pages
    await a.click('#bottomNav [data-tab="shelf"]');
    await a.click('#shelfCards .ogs-card[data-game="duel"]');
    await a.click('#launchSheet [data-launch-mode="mail"]');
    for (const pair of bids) {
      for (const i of [0, 1, 2, 3]) {
        const [p, q] = i % 2 ? [b, a] : [a, b];
        await p.click(i < 2 ? '#bid' + pair[i] : '#reveal');
        const link = await p.inputValue('#out');
        assert.ok(link.includes('#e3_'), `Expected e3_ link, got ${link}`);
        assert.equal(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
          true,
        );
        await q.goto(link);
      }
    }
    await Promise.all([win(a), win(b)]);
    assert.deepEqual(errors, []);
    console.log('Duel smoke passed: Pass & play + PrivacyVeil, Solo AI, and e3_ mail.');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
