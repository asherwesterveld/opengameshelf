const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

const base = process.env.BASE || 'http://127.0.0.1:4173/';

const GAMES = [
  ['dice', 'High Five'],
  ['car', 'Car Jam'],
  ['draft', 'Twelve'],
  ['sonar', 'Echo Fleet'],
  ['triplet', 'Triplet'],
  ['race', 'Snakes & Ladders'],
  ['duel', 'Tide Vault'],
  ['salvo', 'Salvo Fleet'],
  ['pebbles', 'Pebble Banks'],
  ['edges', 'Edge Market'],
  ['solo', 'Green Light'],
  ['trail', 'Mine Trail'],
  ['words', 'Word Compass'],
  ['digits', 'Dial Lock'],
  ['orbit', 'Orbit Lines'],
  ['veil', 'Veil Run'],
  ['sudoku', 'Sudoku'],
  ['cornerstone', 'Cornerstone'],
  ['connect4', 'Four in a Row'],
  ['chess', 'Chess'],
  ['nonogram', 'Nonogram'],
  ['spider', 'Spider Solitaire'],
  ['nummatch', 'Number Match'],
  ['flow', 'Pipe Connect'],
];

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

async function openShelfTab(page, width) {
  const sel =
    width < 768
      ? '#bottomNav [data-tab="shelf"]'
      : '#desktopTabs [data-tab="shelf"]';
  await page.click(sel);
  await page.locator('#shelfCards .ogs-card').first().waitFor();
}

async function checkLayout(page, width) {
  await page.setViewportSize({ width, height: 840 });
  await page.goto(base);
  await openShelfTab(page, width);
  assert.equal(await page.locator('#shelfCards .ogs-card:visible').count(), GAMES.length);
  assert.equal(
    await page.locator('#shelfCards .ogs-card svg[aria-hidden="true"]').count(),
    GAMES.length,
  );
  const layout = await page.locator('#shelfCards').evaluate((grid) => ({
    fits: document.documentElement.scrollWidth <= window.innerWidth,
    columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length,
  }));
  assert.equal(layout.fits, true, `${width}px shelf viewport has horizontal overflow`);
  assert.equal(layout.columns >= (width < 768 ? 2 : 3), true);
}

async function checkLaunches(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base);
  await openShelfTab(page, 390);
  for (const [id, title] of GAMES) {
    await page.click(`#shelfCards .ogs-card[data-game="${id}"]`);
    await page.locator('#launchSheet.open').waitFor();
    const launchBtn = page.locator('#launchSheet [data-launch-mode]').first();
    await launchBtn.click();
    await page.locator('#gameStripTitle').getByText(title, { exact: true }).waitFor();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
      `${title} has horizontal overflow at 390px`,
    );
    await page.click('#home');
    await page.locator('#shelfCards .ogs-card').first().waitFor();
  }

  // Cornerstone hides/disables By message when seats > 2
  await page.click('#shelfCards .ogs-card[data-game="cornerstone"]');
  await page.locator('#launchSheet.open').waitFor();
  await page.selectOption('#launchSeats', '4');
  assert.equal(
    await page.locator('#launchSheet [data-launch-mode="mail"]').isVisible(),
    false,
  );
  await page.selectOption('#launchSeats', '2');
  assert.equal(
    await page.locator('#launchSheet [data-launch-mode="mail"]').isVisible(),
    true,
  );
  await page.click('#launchSheet .sheet-close-btn');
}

async function checkFilters(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base);
  await openShelfTab(page, 390);
  const search = page.locator('#shelfSearch');
  const count = page.locator('#shelfCount');
  const titles = () =>
    page.locator('#shelfCards .ogs-card:visible .ogs-card-title').allTextContents();

  await search.fill('  CONSTELLATION ');
  assert.deepEqual(await titles(), ['Orbit Lines']);
  assert.equal(await count.textContent(), '1 game');

  await page.click('#shelfFilterBtn');
  await page.locator('#filterSheet.open').waitFor();
  await page.selectOption('#sheetPlayers', '2');
  await page.click('#sheetApplyBtn');
  assert.deepEqual(await titles(), []);
  await page.locator('#shelfEmpty').getByText('No games match your filters.').waitFor();
  assert.equal(await count.textContent(), '0 games');

  await page.click('#shelfClearAll');
  assert.equal((await titles()).length, GAMES.length);

  await page.click('#shelfFilterBtn');
  await page.selectOption('#sheetCategory', 'Strategy');
  await page.selectOption('#sheetPlayers', '4');
  await page.click('#sheetApplyBtn');
  assert.deepEqual(await titles(), ['Cornerstone']);
  await page.click('#shelfClearAll');
}

async function checkPreferences(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base);
  await openShelfTab(page, 390);

  const star = page.locator(
    '#shelfCards .ogs-card[data-game="orbit"] .ogs-fav-btn',
  );
  await star.click();
  assert.equal(await star.getAttribute('aria-pressed'), 'true');

  await page.click('#shelfFilterBtn');
  await page.click('#sheetFavToggle');
  await page.selectOption('#sheetCategory', 'Puzzle');
  await page.selectOption('#sheetPlayers', '1');
  await page.click('#sheetApplyBtn');
  await page.reload();
  await openShelfTab(page, 390);

  assert.equal(await page.locator('#shelfCards .ogs-card:visible').count(), 1);
  assert.equal(await star.getAttribute('aria-pressed'), 'true');

  await page.click('#bottomNav [data-tab="library"]');
  await page.locator('#libFavGrid .ogs-card[data-game="orbit"]').waitFor();
  await page.click('#bottomNav [data-tab="shelf"]');
  await star.click();
  await page.locator('#shelfEmpty').getByText('No games match your filters.').waitFor();
  await page.click('#shelfClearAll');
  assert.equal(await page.locator('#shelfCards .ogs-card:visible').count(), GAMES.length);
  assert.equal(await star.getAttribute('aria-pressed'), 'false');
}

(async () => {
  const browser = await chromium.launch(launchOpts());
  try {
    const page = await browser.newPage({ isMobile: true, hasTouch: true });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    for (const width of [320, 390, 768, 1280]) await checkLayout(page, width);
    await checkLaunches(page);
    await checkFilters(page);
    await checkPreferences(page);
    assert.deepEqual(errors, []);
    console.log(
      'Library smoke passed: 24 games, 3-tab shell, 4-zone launches, filters, and favorites.',
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
