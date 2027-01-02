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

const PRINTABLE_IDS = new Set([
  'dice',
  'draft',
  'sonar',
  'triplet',
  'race',
  'duel',
  'salvo',
  'pebbles',
  'edges',
  'solo',
  'trail',
  'words',
  'digits',
  'orbit',
  'veil',
  'sudoku',
  'nonogram',
  'nummatch',
  'flow',
]);

(async () => {
  const b = await chromium.launch(launchOpts());
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    const base = process.env.BASE || 'http://127.0.0.1:4173/';
    p.on('pageerror', (e) => errors.push(e.message));
    p.setDefaultTimeout(6000);
    await p.goto(base);
    await p.click('#desktopTabs [data-tab="shelf"]');
    await p.fill('#shelfSearch', 'YaHtZeE');
    assert.deepEqual(
      await p.locator('#shelfCards .ogs-card:visible .ogs-card-title').allTextContents(),
      ['High Five'],
    );
    await p.fill('#shelfSearch', '');

    const ids = await p
      .locator('#shelfCards .ogs-card')
      .evaluateAll((cards) => cards.map((c) => c.dataset.game));
    assert.equal(new Set(ids).size, 24);

    await p.click('#shelfCards .ogs-card[data-game="dice"]');
    await p.click('#launchSheet [data-launch-mode="local"]');
    assert.equal(p.url(), base + 'high-five/');
    await p.goBack();
    await p.locator('#shelfCards').waitFor();
    await p.goForward();
    await p.waitForSelector('#roll');
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await p.reload();
    await p.waitForSelector('#roll');

    // Offline routes + 1-page Letter printouts for all printable games across 24 games
    await p.context().setOffline(true);
    const routes = [
      ['dice', 'high-five'],
      ['car', 'carjam'],
      ['draft', 'twelve'],
      ['sonar', 'echo-fleet'],
      ['triplet', 'triplet'],
      ['race', 'snakes-and-ladders'],
      ['duel', 'tide-vault'],
      ['salvo', 'salvo-fleet'],
      ['pebbles', 'pebble-banks'],
      ['edges', 'edge-market'],
      ['solo', 'green-light'],
      ['trail', 'mine-trail'],
      ['words', 'word-compass'],
      ['digits', 'dial-lock'],
      ['orbit', 'orbit-lines'],
      ['veil', 'veil-run'],
      ['sudoku', 'sudoku'],
      ['cornerstone', 'cornerstone'],
      ['connect4', 'four-in-a-row'],
      ['chess', 'chess'],
      ['nonogram', 'nonogram'],
      ['spider', 'spider-solitaire'],
      ['nummatch', 'number-match'],
      ['flow', 'pipe-connect'],
    ];

    for (const [id, slug] of routes) {
      await p.goto(`${base}${slug}/`);
      if (id === 'car') {
        await p.waitForSelector('.single-board-svg');
        continue;
      }
      await p.waitForSelector('.play');
      assert.equal(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        true,
        `${slug} overflow at 1280px`,
      );
      if (PRINTABLE_IDS.has(id)) {
        await p.click('#paper');
        await p.waitForSelector('dialog[open] .sheet');
        await p.emulateMedia({ media: 'print' });
        const pdf = await p.pdf({
          format: 'Letter',
          margin: { top: '10mm', bottom: '10mm', left: '10mm', right: '10mm' },
        });
        assert(pdf.length > 2000, `${slug} PDF too small`);
        assert.equal(
          pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length,
          1,
          `${slug} printout must fit on 1 US Letter page`,
        );
        await p.emulateMedia({ media: 'screen' });
        await p.keyboard.press('Escape');
      } else {
        assert.equal(await p.locator('#paper').isVisible(), false, `${slug} should not show Print`);
      }
    }

    assert.deepEqual(errors, []);
    console.log(
      'Pages smoke passed: 24 offline routes, history navigation, and 1-page Letter printouts.',
    );
  } finally {
    await b.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
