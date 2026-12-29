const assert = require("node:assert/strict"),
  { chromium } = require("playwright-core");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || "/run/current-system/sw/bin/chromium",
  });
  try {
    const base = process.env.BASE || "http://127.0.0.1:4173/",
      p = await browser.newPage({
        viewport: { width: 360, height: 800 },
        isMobile: true,
        hasTouch: true,
      });
    p.setDefaultTimeout(6500);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const tap = (id) => p.tap("#" + id),
      fit = async () =>
        assert(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ),
      snap = async (name) => {
        if (process.env.SHOTS)
          await p.screenshot({ path: process.env.SHOTS + "/" + name + ".png" });
      };
    await p.goto(base);
    await p.selectOption("#raceSeats", "4");
    await tap("race");
    await p.waitForSelector(".race-board");
    assert.equal(await p.locator("[data-route]").count(), 8);
    await p.evaluate(() => {
      const rolls = [3, 3, 3, 3, 3];
      Math.random = () => ((rolls.shift() || 1) - 0.5) / 6;
    });
    for (let i = 0; i < 4; i++) await tap("roll");
    await p.waitForTimeout(900);
    assert.equal(await p.locator('[data-space="14"]').count(), 4);
    await fit();
    await snap("race");
    await p.waitForTimeout(450);
    await tap("roll");
    await p.waitForSelector('[data-piece="1"][data-space="5"]');
    await p.waitForFunction(() => {
      const pawn = document.querySelector('[data-piece="1"]');
      const box = pawn.ownerSVGElement.getBoundingClientRect();
      const x = (pawn.getScreenCTM().e - box.x) / box.width;
      return x > 0.35 && x < 0.65;
    });
    await p.waitForTimeout(1200);
    await p.waitForSelector('[data-piece="1"][data-space="5"]');
    assert.match(await p.innerText(".last-roll"), /slid to 5/);
    const xy = await p.locator('[data-piece="1"]').evaluate((el) => {
      let m = el.getScreenCTM(),
        r = el.ownerSVGElement.getBoundingClientRect();
      return [(m.e - r.x) / r.width, (m.f - r.y) / r.height];
    });
    assert(xy[0] > 0.7 && xy[0] < 0.8 && xy[1] > 0.85, xy.join(","));
    await p.click(".last-roll");
    await p.emulateMedia({ reducedMotion: "reduce" });
    await tap("roll");
    assert.equal(await p.locator("animateMotion").count(), 0);
    await tap("home");
    await p.selectOption("#diceSeats", "4");
    await tap("dice");
    await tap("roll");
    await tap("die2");
    await fit();
    await snap("dice");
    assert.equal(await p.locator(".ledger .option").count(), 6);
    assert.equal(await p.locator(".dice svg").count(), 5);
    await tap("home");
    await tap("local");
    for (const i of [0, 4, 1, 5, 2])
      await p.locator("#grid button").nth(i).tap();
    assert.equal(await p.locator(".win-cell").count(), 3);
    await tap("rematch");
    assert.equal(await p.locator("#grid button:enabled").count(), 16);
    await tap("home");
    console.log(
      "Four pawns, ladder, snake, reduced motion, dice preview and rematch",
    );
    await p.getByRole("link", { name: "Open Car Jam →" }).click();
    await p.waitForSelector(".single-board-svg");
    await fit();
    await p.getByRole("button", { name: /Hint/ }).first().click();
    await p.waitForFunction(
      () =>
        JSON.parse(localStorage.getItem("ogs:carjam:parked:v1"))?.hints === 1,
    );
    const code = new URL(p.url()).searchParams.get("code");
    await snap("car");
    const home = () => p.getByRole("link", { name: "Open Game Shelf" }).click();
    await home();
    await tap("resume-carjam");
    await p.waitForSelector(".single-board-svg");
    assert.equal(new URL(p.url()).searchParams.get("code"), code);
    await p
      .getByText(/1 \/ \d+ MOVES/)
      .first()
      .waitFor();
    await p.getByRole("button", { name: "Reset board" }).click();
    await home();
    await p.waitForSelector("#solo");
    assert.equal(await p.locator("#resume-carjam").count(), 0);
    await p.goto(`${base}carjam.html?code=${encodeURIComponent(code)}`);
    await p.getByRole('button', {name: /Solution/}).first().click();
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('ogs:carjam:parked:v1'))?.peek);
    await p.goto(base);
    await tap('resume-carjam');
    await p.waitForSelector('.single-board-svg');
    assert.equal(new URL(p.url()).searchParams.get('code'),code);
    await home();
    await p.getByRole('button',{name:'Discard Car Jam save'}).click();
    assert.equal(await p.evaluate(()=>localStorage.getItem('ogs:carjam:parked:v1')),null);
    await p.getByRole("link", { name: "Print studio" }).click();
    await p.waitForSelector(".mode-bulk");
    assert.deepEqual(errors, []);
    console.log("Car Jam hint, shelf, restore, reset, print");
  } finally {
    await browser.close();
  }
})();
