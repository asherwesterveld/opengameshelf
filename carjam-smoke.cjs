const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

const origin =
  process.env.CARJAM_ORIGIN ||
  (process.env.BASE ? new URL(process.env.BASE).origin : 'http://127.0.0.1:4291');
const entry = `${origin}/carjam.html`;

function launchOptions() {
  const exe =
    process.env.CHROMIUM ||
    process.env.CHROME ||
    process.env.CHROME_PATH ||
    (fs.existsSync('/run/current-system/sw/bin/chromium')
      ? '/run/current-system/sw/bin/chromium'
      : undefined);
  return { ...(exe ? { executablePath: exe } : {}), args: ['--no-sandbox'] };
}

async function main() {
  const browser = await chromium.launch(launchOptions());
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    page.setDefaultTimeout(10000);
    const errors = [];
    const unexpectedOrigins = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      if (new URL(route.request().url()).origin === origin) return route.continue();
      unexpectedOrigins.push(route.request().url());
      return route.abort();
    });
    const db = page.waitForResponse(r => r.url() === `${origin}/db/index.json`, { timeout: 10000 });
    // Capture the promise now so that an earlier assertion cannot produce an unhandled rejection.
    db.catch(() => {});
    const response = await page.goto(entry);
    assert.equal(response.status(), 200, 'Car Jam must be a real HTML entry');
    const home = page.getByRole('link', { name: 'Open Game Shelf' });
    await home.waitFor({ timeout: 5000 });
    assert.equal(await home.getAttribute('href'), '/');
    assert.equal((await db).ok(), true);
    await page.getByRole('button', { name: 'New Game', exact: true }).waitFor();
    await page.waitForURL(url => url.pathname === '/carjam/' && !!url.searchParams.get('code'));
    for (const width of [1280,320,390]) {
      await page.setViewportSize({width,height:800});
      const rail = await page.locator('.workspace-rail').boundingBox();
      const board = await page.locator('.single-board-svg').boundingBox();
      assert(width>=1050 ? rail.x+rail.width<=board.x : rail.y+rail.height<=board.y);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Car Jam overflow at ${width}`);
    }
    await page.getByRole('button', { name: 'Game options', exact: true }).click();
    await page.getByRole('button', { name: /Print Studio/ }).waitFor();
    await page.getByRole('button', { name: 'Close options', exact: true }).click();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('button', { name: 'About Car Jam and credits' }).click();
    const guide = page.getByRole('link', { name: /Read the 51-Move & Print Guide/ });
    assert.equal(await guide.getAttribute('href'), '/carjam/guide.html');
    await guide.click();
    await page.waitForURL(`${origin}/carjam/guide.html`);
    await page.getByRole('link', { name: 'Play Online', exact: true }).click();
    await page.waitForURL(url => url.pathname === '/carjam/');
    await page.getByRole('button', { name: 'New Game', exact: true }).waitFor();

    await page.getByRole('button', { name: 'Bulk & Print', exact: true }).click();
    await page.waitForURL(url => url.pathname === '/carjam/' && url.searchParams.get('mode') === 'print');
    await page.goto(`${entry}?mode=print&exact=1&count=1`);
    const print = page.getByRole('button', { name: /Print \(2 pg\)/ });
    const requestedTier = page.waitForResponse(r => r.url() === `${origin}/db/m01.bin` && r.ok());
    await page.getByRole('button', { name: 'Generate New Deck (1)', exact: true }).click();
    await requestedTier;
    await print.waitFor();
    assert.equal(await print.isEnabled(), true);
    await page.evaluate(() => {
      window.print = () => { window.printInvokedWith = document.querySelectorAll('.print-page').length; };
    });
    await print.click();
    assert.equal(await page.evaluate(() => window.printInvokedWith), 2);
    await page.emulateMedia({ media: 'print' });
    const printSheets = page.locator('.print-page');
    assert.equal(await printSheets.count(), 2);
    await printSheets.last().waitFor();
    const pdf = await page.pdf({format:'Letter',preferCSSPageSize:true});
    assert.equal(pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length,2,'front and back');
    const printedQr = printSheets.first().getByRole('img', { name: /^QR code for / });
    await printedQr.waitFor();
    const puzzle = (await printedQr.getAttribute('aria-label')).replace('QR code for ', '');
    const puzzleUrl = new URL(puzzle);
    assert.equal(puzzleUrl.origin + puzzleUrl.pathname, `${origin}/carjam/`);
    assert.match(puzzleUrl.search, /^\?code=[A-Z0-9-]+$/);
    await page.emulateMedia({ media: 'screen' });

    const other = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    other.setDefaultTimeout(10000);
    other.on('pageerror', error => errors.push(error.message));
    await other.goto(puzzle);
    await other.getByRole('button', { name: 'Share / QR' }).click();
    await other.getByRole('img', { name: `QR code for ${puzzle}`, exact: true }).waitFor();
    await other.getByRole('button', { name: 'Close share modal' }).click();
    const car = other.locator('.rh-vehicle-interactive');
    await car.waitFor();
    const bounds = await car.boundingBox();
    const board = await other.getByRole('img', { name: 'Rush Hour 6 by 6 puzzle board' }).boundingBox();
    const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    await other.mouse.move(center.x, center.y);
    await other.mouse.down();
    await other.mouse.move(center.x + board.width * 176 / 292, center.y, { steps: 6 });
    await other.mouse.up();
    await other.getByRole('dialog', { name: 'Puzzle solved' }).waitFor();
    assert.equal(await other.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

    // Also verify Car Jam SPA embed inside the 3-Tab Shell (zero reload / white flash)
    const spa = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    spa.setDefaultTimeout(10000);
    spa.on('pageerror', error => errors.push(error.message));
    await spa.goto(`${origin}/`);
    await spa.click('#bottomNav [data-tab="shelf"]');
    await spa.click('#shelfCards .ogs-card[data-game="car"]');
    await spa.click('#launchSheet [data-launch-mode="solo"]');
    await spa.locator('.app-root.embedded .single-board-svg').waitFor();
    assert.equal(await spa.locator('.cj-top-strip').count(), 0, 'Embedded Car Jam must omit standalone cj-top-strip');
    assert.equal(await spa.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await spa.click('#overflowBtn');
    await spa.locator('#overflowSheet [data-extra-idx]').first().waitFor();
    await spa.click('#ovBack');
    await spa.locator('#bottomNav').waitFor();
    await spa.close();

    assert.deepEqual(errors, []);
    assert.deepEqual(unexpectedOrigins, []);
    console.log('Car Jam browser smoke passed (standalone + embedded SPA)');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
