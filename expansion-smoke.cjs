// BASE=http://127.0.0.1:4173 NODE_PATH=... node expansion-smoke.cjs
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

const base = process.env.BASE;
if (!base) throw new Error('Set BASE to the running shelf URL');
const root = base.split('#')[0];
const answers = [[0, 0, 1, 2, 3], [0, 1, 1, 2, 3], [0, 0, 1, 2, 2, 3], [0, 1, 1, 2, 3, 2]];

async function run() {
  const exe =
    process.env.CHROMIUM ||
    process.env.CHROME ||
    process.env.CHROME_PATH ||
    (fs.existsSync('/run/current-system/sw/bin/chromium')
      ? '/run/current-system/sw/bin/chromium'
      : undefined);
  const browser = await chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(5000);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }));
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    const game = page.locator('.play .ogs-expansion');
    const button = (name) => game.getByRole('button', { name, exact: true });
    const heading = (name) => game.getByRole('heading', { name, exact: true });
    const title = (name) => page.locator('#gameStripTitle').getByText(name, { exact: true }).waitFor();
    const board = game.locator('[data-board]');
    const cell = (column, row) => board.locator(`button[data-column="${column}"][data-row="${row}"]`);
    const text = (value) => game.getByText(value, { exact: true }).waitFor();
    const mobileFit = async () => assert.equal(await game.evaluate((node) => node.scrollWidth <= node.clientWidth + 1), true);
    const finishes = async (expected) => {
      const count = await page.evaluate(() => window.expansionFinishes);
      if (typeof count === 'number') assert.equal(count, expected);
    };

    await page.goto(`${root}#veil`);
    await title('Veil Run');
    const playDuel = async (draw) => {
      for (let leg = 0; leg < 6; leg++) {
        const runner = leg % 2 + 1;
        await heading(`Pass to Player ${runner}`).waitFor();
        assert.equal(await board.count(), 0, 'handoff must not mount the private board');
        await button(`I’m Player ${runner}`).click();
        await mobileFit();
        await cell(0, 0).tap();
        assert.equal(await cell(1, 2).isDisabled(), true, 'runner cannot jump across two lanes');
        for (const [column, row] of [[1, 1], [2, 2], [3, 1]]) await cell(column, row).tap();
        await button('Light gate 2').click();
        await button('Lock route').click();
        await heading(`Pass to Player ${3 - runner}`).waitFor();
        assert.equal(await board.count(), 0);
        await button(`I’m Player ${3 - runner}`).click();
        await text('Signal: gate 2, center lane.');
        assert.equal(await board.locator('[data-kind="route"]').count(), 0, 'watcher must not see the route');
        assert.equal(await cell(1, 1).isDisabled(), true);
        await cell(0, !draw && leg % 2 ? 0 : 1).tap();
        await cell(2, 0).tap();
        await button('Lock traps & reveal').click();
        await heading(!draw && leg % 2 ? 'Route intercepted' : 'Runner escaped').waitFor();
        assert.equal(await board.locator('[data-kind="route"], [data-kind="hit"]').count(), 4);
        await button(leg === 5 ? 'See match result' : 'Next leg').click();
      }
      await heading(draw ? 'Match drawn' : 'Player 1 wins').waitFor();
    };
    await playDuel(false);
    await finishes(1);
    await button('Play again').click();
    await playDuel(true);
    await finishes(2);

    await page.goto(`${root}#orbit`);
    await title('Orbit Lines');
    for (const [index, answer] of answers.entries()) {
      const level = index + 1;
      const check = button('Check path');
      await game.getByRole('link', { name: String(level), exact: true }).and(game.locator('[aria-current="page"]')).waitFor();
      await mobileFit();
      assert.equal(await check.isDisabled(), true);
      if (level === 1) {
        for (const [column, row] of [3, 0, 1, 2, 0].entries()) await cell(column, row).tap();
        await check.click();
        await game.getByRole('status').getByText(/Jump between columns/).waitFor();
        assert.equal(await check.isDisabled(), true);
        await button('Clear path').click();
        assert.equal(await board.locator('[aria-pressed="true"]').count(), 0);
      }
      for (const [column, row] of answer.entries()) await cell(column, row).tap();
      await check.click();
      await heading('Constellation complete').waitFor();
      assert.equal(await cell(0, answer[0]).isDisabled(), true);
      await finishes(level);
      if (level === 1 || level === 4) {
        await button('Share result').click();
        await text('Result copied.');
        const shared = await page.evaluate(() => navigator.clipboard.readText());
        assert.match(shared, new RegExp(`Orbit Lines ${level}.* solved in ${level === 1 ? '2 checks' : '1 check'}`));
        assert.ok(shared.endsWith(`${root}orbit-lines/#orbit${level}`));
      }
      if (level < answers.length) await game.getByRole('link', { name: 'Next challenge' }).click();
    }
    await button('Replay challenge').click();
    assert.equal(await board.locator('[aria-pressed="true"]').count(), 0);
    for (const [column, row] of answers[3].entries()) await cell(column, row).tap();
    await button('Check path').click();
    await heading('Constellation complete').waitFor();
    await finishes(5);
    assert.deepEqual(errors, []);
    console.log('Expansion smoke passed: Veil win + replay draw; Orbit all four challenges, replay and result links.');
  } finally {
    await browser.close();
  }
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
