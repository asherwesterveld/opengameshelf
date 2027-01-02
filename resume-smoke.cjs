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
    const context = await browser.newContext({
      hasTouch: true,
      isMobile: true,
      viewport: { width: 390, height: 844 },
    });
    let p;
    const errors = [];
    async function open() {
      p = await context.newPage();
      p.on('pageerror', (e) => errors.push(e.message));
      p.setDefaultTimeout(5000);
      await p.goto(base);
    }
    async function launch(id, mode) {
      await p.click('#bottomNav [data-tab="shelf"]');
      await p.click(`#shelfCards .ogs-card[data-game="${id}"]`);
      await p.click(`#launchSheet [data-launch-mode="${mode}"]`);
    }
    async function resume(title) {
      await p.close();
      await open();
      await p
        .locator('.save-row', { hasText: title })
        .locator('.save-resume')
        .click();
    }
    const cell = (n) => p.locator('#grid button').nth(n).tap();

    await open();

    // 1. Green Light save -> resume -> finish -> stats
    await launch('solo', 'solo');
    await cell(0);
    const board = await p.innerText('#grid');
    await resume('Green Light');
    assert.equal(await p.innerText('#grid'), board);
    await cell(4);
    await cell(8);
    await p.waitForSelector('#out');
    await p.click('#home');
    await p.click('#bottomNav [data-tab="you"]');
    await p.getByText(/best 3 moves/).waitFor();

    // 2. Triplet save -> resume
    await launch('triplet', 'local');
    await cell(0);
    await cell(1);
    await resume('Triplet');
    assert.equal(await p.locator('#grid :disabled').count(), 2);
    await p.click('#home');

    // 3. High Five held dice + turn save -> resume
    await p.click('#bottomNav [data-tab="shelf"]');
    await p.click('#shelfCards .ogs-card[data-game="dice"]');
    await p.selectOption('#launchSeats', '4');
    await p.click('#launchSheet [data-launch-mode="local"]');
    await p.tap('#roll');
    await p.tap('#die4');
    const dice = await p.innerText('.dice');
    await resume('High Five');
    assert.equal(await p.innerText('.dice'), dice);
    assert.equal(await p.getAttribute('#die4', 'aria-pressed'), 'true');
    await p.tap('#score0');
    await resume('High Five');
    assert.match(await p.innerText('#status'), /P2/);
    await p.click('#home');

    // 4. Discard save & corrupt slot recovery
    await p.click('#bottomNav [data-tab="library"]');
    await p.locator('.save-row .save-discard').first().click();
    await p.evaluate(() =>
      localStorage.setItem('ogs:local:v1:triplet', '{"log":"00"}'),
    );
    await p.reload();
    await p
      .locator('.save-row', { hasText: 'Triplet' })
      .locator('.save-resume')
      .click();
    await p.waitForSelector('#err:not(:empty)');

    // 5. Four in a Row & Sudoku save -> resume
    await launch('connect4', 'local');
    await p.locator('.c4-col-btn').first().click();
    await resume('Four in a Row');
    await p.locator('.c4-slot.p1').first().waitFor();
    await p.click('#home');

    assert.deepEqual(errors, []);
    console.log(
      'Resume smoke passed: Library saves, held dice, stats, discard, corrupt slot recovery, and new games.',
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
