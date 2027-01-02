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
  const browser = await chromium.launch(launchOpts());
  try {
    const base = process.env.BASE || 'http://127.0.0.1:4173/';
    const errors = [];
    const a = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const b = await browser.newPage({
      viewport: { width: 1280, height: 800 },
    });
    for (const p of [a, b]) {
      p.setDefaultTimeout(6000);
      p.on('pageerror', (e) => errors.push(e.message));
      await p.goto(base);
    }

    await a.click('#bottomNav [data-tab="shelf"]');
    const count = () => a.locator('#shelfCards .ogs-card:visible').count();
    for (const [mode, n] of Object.entries({
      solo: 24,
      local: 11,
      mail: 10,
      live: 10,
      all: 24,
    })) {
      await a.tap(`.mode-pill[data-mode="${mode}"]`);
      assert.equal(await count(), n, `Mode ${mode} expected ${n} games`);
      assert.equal(
        await a.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        true,
        `Overflow on mode ${mode}`,
      );
    }
    await a.tap('.mode-pill[data-mode="all"]');

    // Pebbles & Edges: Pass & play, resume, Solo AI, and e3_ By message
    for (const [id, seq] of [
      ['pebbles', '025'],
      ['edges', '00000000'],
    ]) {
      await a.click('#bottomNav [data-tab="shelf"]');
      await a.click(`#shelfCards .ogs-card[data-game="${id}"]`);
      await a.click('#launchSheet [data-launch-mode="local"]');
      await a.click('#move0');
      await a.goto(base);
      const title = id === 'pebbles' ? 'Pebble Banks' : 'Edge Market';
      await a.locator('.save-row', { hasText: title }).locator('.save-resume').click();
      for (const n of seq.slice(1)) await a.click('#move' + n);
      const result = await a.innerText('#winner');
      await a.click('#home');

      // Solo AI
      await a.click('#bottomNav [data-tab="shelf"]');
      await a.click(`#shelfCards .ogs-card[data-game="${id}"]`);
      await a.click('#launchSheet [data-launch-mode="solo"]');
      await a.click('#move0');
      await a.locator('#winner, #move0:enabled, #move1:enabled').first().waitFor();
      await a.click('#home');

      // By message (e3_)
      await a.click('#bottomNav [data-tab="shelf"]');
      await a.click(`#shelfCards .ogs-card[data-game="${id}"]`);
      await a.click('#launchSheet [data-launch-mode="mail"]');
      for (const [i, n] of [...seq].entries()) {
        const [p, q] = i % 2 ? [b, a] : [a, b];
        await p.click('#move' + n);
        const turn = await p.inputValue('#out');
        const frag = turn.split('#').pop();
        assert(frag.startsWith('e3_'), `Expected e3_ envelope, got ${frag}`);
        if (i % 2 === 0) {
          await b.goto(base);
          await b.click('#desktopTabs [data-tab="library"]');
        } else {
          await a.click('#home');
          await a.click('#bottomNav [data-tab="library"]');
        }
        await q.click('#libJoinBtn');
        await q.fill('#joinLinkInput', turn);
        await q.click('#joinOpenBtn');
      }
      for (const p of [a, b]) {
        assert.equal(await p.innerText('#winner'), result);
      }
      await a.click('#home');
      await b.click('#desktopBack');
      console.log(id, 'resumed, solo AI, and encrypted e3_ mail:', result);
    }

    // Daily + yesterday's shared daily preservation
    const completeDaily = async (page) => {
      for (let i = 0; i < 25 && !(await page.locator('#out').count()); i++) {
        await page.locator('#grid button:enabled').first().click();
      }
      return page.inputValue('#out');
    };
    const streakKey = 'ogs:daily:v1';
    const readStorage = (page, key) =>
      page.evaluate((k) => localStorage.getItem(k), key);

    let priorStreak;
    for (const day of [1, 2]) {
      await a.clock.setFixedTime(new Date(`2026-12-0${day}T09:00Z`));
      await a.goto(base);
      await a.click('#bottomNav [data-tab="shelf"]');
      await a.click('#dailyStrip');
      const name = await a.innerText('#gameStripTitle');
      const text = await completeDaily(a);
      assert(text.includes(`${day} day streak`));
      const shared = text.split('\n').at(-1);
      if (day === 1) {
        await b.clock.setFixedTime(new Date('2026-12-01T09:00Z'));
        await b.goto(shared);
        await b.locator('#gameStripTitle').getByText(name, { exact: true }).waitFor({ state: 'attached' });
        assert.match(await completeDaily(b), /1 day streak/);
        priorStreak = await readStorage(b, streakKey);
        assert.equal(JSON.parse(priorStreak).streak, 1);
        await b.click('#desktopBack');
      } else {
        await b.clock.setFixedTime(new Date('2026-12-03T09:00Z'));
        await b.click('#desktopTabs [data-tab="shelf"]');
        const dailyId = name === 'Echo Fleet' ? 'sonar' : 'draft';
        await b.click(`#shelfCards .ogs-card[data-game="${dailyId}"]`);
        await b.click('#launchSheet [data-launch-mode="solo"]');
        const slotKey = `ogs:local:v1:${dailyId}`;
        await b.locator('#grid button:enabled').first().click();
        const priorSlot = await readStorage(b, slotKey);
        assert.deepEqual(JSON.parse(priorSlot).actions, [0]);
        const ordinaryBoard = () =>
          b.locator('#grid button').evaluateAll((buttons) =>
            buttons.map((button) => [button.textContent, button.disabled]),
          );
        const priorBoard = await ordinaryBoard();
        await b.goto(shared);
        await b.locator('.game-status-mode').getByText('Daily · 2026-12-02 UTC').waitFor();
        const replay = await completeDaily(b);
        assert.equal(replay, text.replace(' · 2 day streak', ''));
        assert.equal(await readStorage(b, streakKey), priorStreak);
        assert.equal(await readStorage(b, slotKey), priorSlot);
        await b.click('#desktopBack');
        await b.click('#desktopTabs [data-tab="library"]');
        await b.locator('.save-row .save-resume').first().click();
        assert.deepEqual(await ordinaryBoard(), priorBoard);
      }
      await a.click('#home');
    }

    assert.deepEqual(errors, []);
    console.log('Play smoke passed: 24-game mode counts, Solo AI, e3_ mail, and daily preservation.');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
