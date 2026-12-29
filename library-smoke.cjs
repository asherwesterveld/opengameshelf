const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

const base = process.env.BASE || 'http://127.0.0.1:4173/';
const games = [
  ['solo', 'Green Light'], ['local', 'Triplet'], ['duel', 'Tide Vault'],
  ['race', 'Snakes & Ladders'], ['dice', 'High Five'], ['sonar', 'Echo Fleet'],
  ['trail', 'Mine Trail'], ['words', 'Word Compass'], ['digits', 'Dial Lock'],
  ['draft', 'Twelve'], ['veil', 'Veil Run'], ['orbit', 'Orbit Lines'], ['pebbles','Pebble Banks'], ['edges','Edge Market'],
];

async function checkLayout(page, width) {
  await page.setViewportSize({ width, height: 840 });
  await page.goto(base);
  await page.getByRole('heading', { name: 'Game Library', exact: true }).waitFor();
  assert.equal(await page.locator('.shelf article:visible').count(), games.length + 1);
  assert.equal(await page.locator('.shelf article svg[aria-hidden="true"]').count(), games.length + 1);
  await page.getByRole('heading', { name: 'Car Jam', exact: true }).waitFor();
  assert.equal(await page.getByRole('link', { name: /Open Car Jam/ }).getAttribute('href'), '/carjam.html');
  const layout = await page.locator('.shelf').evaluate(shelf => ({
    fits: document.documentElement.scrollWidth === window.innerWidth,
    columns: getComputedStyle(shelf).gridTemplateColumns.split(' ').length,
    undersized: [...shelf.querySelectorAll('button:not([hidden]), a, select')]
      .filter(node => node.getBoundingClientRect().height < 44).map(node => node.id || node.textContent),
  }));
  assert.equal(layout.fits, true, `${width}px viewport has horizontal overflow`);
  assert.equal(layout.columns, width < 620 ? 1 : width < 880 ? 2 : 3);
  assert.deepEqual(layout.undersized, [], 'Every card control has a 44px touch target');
}

async function checkLaunches(page) {
  for (const [id, title] of games) {
    await page.locator(`#${id}`).click();
    await page.locator('#view').getByRole('heading', { name: title, exact: true }).waitFor();
    assert.equal(await page.locator('.shelf').count(), 0, `${title} did not leave the library`);
    await page.locator('#home').click();
  }
  await page.locator('#raceSeats').selectOption('4');
  assert.equal(await page.locator('#raceLive').isVisible(), false);
  await page.locator('#raceSeats').selectOption('2');
  assert.equal(await page.locator('#raceLive').isVisible(), true);
}

async function checkFilters(page) {
  const search = page.getByRole('searchbox', { name: 'Search games' });
  const category = page.getByLabel('Category', { exact: true });
  const players = page.getByLabel('Player count', { exact: true });
  const results = page.getByRole('status', { name: 'Library results' });
  const titles = () => page.locator('.shelf article:visible :is(h2,h3)').allTextContents();
  await search.fill('  CONSTELLATION ');
  assert.deepEqual(await titles(), ['Orbit Lines']);
  assert.equal(await results.textContent(), '1 game');
  await players.selectOption('2');
  assert.deepEqual(await titles(), []);
  await page.getByText('No games match your filters.').waitFor();
  assert.equal(await results.textContent(), '0 games');
  const reset = page.getByRole('button', { name: 'Clear filters' });
  await reset.focus();
  await page.keyboard.press('Enter');
  assert.equal(await search.evaluate(node => node === document.activeElement), true);
  assert.equal((await titles()).length, games.length + 1);
  await category.selectOption('Tabletop');
  await players.selectOption('4');
  assert.deepEqual(await titles(), ['Snakes & Ladders', 'High Five']);
  await players.selectOption('1');
  assert.deepEqual(await titles(), ['Twelve']);
  await reset.click();
}

async function checkPreferences(page) {
  const favorites = page.getByRole('button', { name: 'Favorites only', exact: true });
  const star = page.getByRole('button', { name: 'Favorite Orbit Lines', exact: true });
  const search = page.getByRole('searchbox', { name: 'Search games' });
  const category = page.getByLabel('Category', { exact: true });
  const players = page.getByLabel('Player count', { exact: true });
  await favorites.click();
  await page.getByText('No favorites yet.').waitFor();
  await favorites.click();
  await star.focus();
  await page.keyboard.press('Space');
  assert.equal(await star.getAttribute('aria-pressed'), 'true');
  await search.fill('Orbit');
  await category.selectOption('Puzzles');
  await players.selectOption('1');
  await favorites.click();
  await page.reload();
  assert.equal(await search.inputValue(), 'Orbit');
  assert.equal(await category.inputValue(), 'Puzzles');
  assert.equal(await players.inputValue(), '1');
  assert.equal(await favorites.getAttribute('aria-pressed'), 'true');
  assert.equal(await star.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.shelf article:visible').count(), 1);
  await page.locator('#orbit').click();
  await page.locator('#home').click();
  assert.equal(await favorites.getAttribute('aria-pressed'), 'true');
  await star.click();
  await page.getByText('No favorites yet.').waitFor();
  assert.equal(await favorites.evaluate(node => node === document.activeElement), true);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  assert.equal(await page.locator('.shelf article:visible').count(), games.length + 1);
  assert.equal(await star.getAttribute('aria-pressed'), 'false');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/run/current-system/sw/bin/chromium' });
  try {
    const page = await browser.newPage({ isMobile: true, hasTouch: true });
    page.setDefaultTimeout(3500);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    for (const width of [320, 768, 1366]) await checkLayout(page, width);
    await page.setViewportSize({ width: 375, height: 812 });
    await checkLaunches(page);
    await checkFilters(page);
    await checkPreferences(page);
    assert.deepEqual(errors, []);
    console.log('Library smoke passed: responsive illustrated cards, touch targets, and all game launches.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
