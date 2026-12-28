const assert = require("node:assert/strict"),
  { chromium } = require("playwright-core");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || "/run/current-system/sw/bin/chromium",
  });
  try {
    const base = process.env.BASE || "http://127.0.0.1:4173/",
      context = await browser.newContext({
        hasTouch: true,
        isMobile: true,
        viewport: { width: 360, height: 780 },
      });
    let p;
    const errors = [];
    async function open() {
      p = await context.newPage();
      p.on("pageerror", (e) => errors.push(e.message));
      p.setDefaultTimeout(4000);
      await p.goto(base);
    }
    const tap = (id) => p.tap("#" + id),
      cell = (n) => p.locator("#grid button").nth(n).tap(),
      text = (id) => p.innerText("#" + id);
    async function resume(id) {
      await p.close();
      await open();
      await tap("resume-" + id);
    }
    await open();
    await tap("solo");
    await cell(0);
    const board = await text("grid");
    await resume("solo");
    assert.equal(await text("grid"), board);
    await cell(4);
    await cell(8);
    await p.waitForSelector("#out");
    await tap("home");
    assert.equal(await p.locator("#resume-solo").count(), 0);
    await p.click("#progress summary");
    assert.match(await text("progress"), /best 3 moves/);
    await tap("local");
    await cell(0);
    await cell(1);
    await resume("triplet");
    assert.equal(await p.locator("#grid :disabled").count(), 2);
    await tap("home");
    await p.selectOption("#diceSeats", "4");
    await tap("dice");
    await tap("roll");
    await tap("die4");
    const dice = await p.innerText(".dice");
    await resume("dice");
    assert.equal(await p.innerText(".dice"), dice);
    assert.equal(await p.getAttribute("#die4", "aria-pressed"), "true");
    await tap("score0");
    await resume("dice");
    assert.match(await text("status"), /Player 2/);
    await tap("home");
    await tap("race");
    await tap("roll");
    await resume("race");
    assert.match(await text("status"), /Player 2/);
    for (const id of ["sonar", "trail", "draft", "digits", "words"]) {
      await tap("home");
      await tap(id);
      const guess = id === "digits" ? "1234" : id === "words" ? "AAAA" : "";
      if (guess) {
        await p.fill("#guess", guess);
        await tap("check");
      } else await cell(0);
      const field = guess ? "history" : "grid";
      const snapshot = await text(field);
      await resume(id);
      assert.equal(await text(field), snapshot);
    }
    await tap("home");
    await tap("discard-dice");
    assert.equal(await p.locator("#resume-dice").count(), 0);
    await p.evaluate(() =>
      localStorage.setItem("ogs:local:v1:triplet", '{"log":"00"}'),
    );
    await p.reload();
    await tap("resume-triplet");
    await p.waitForSelector("#err:not(:empty)");
    await tap("mail");
    const key = await p.inputValue("#key");
    await cell(2);
    await p.waitForSelector("#out");
    assert(
      !(await p.evaluate(() => JSON.stringify(localStorage))).includes(key),
    );
    assert.deepEqual(errors, []);
    console.log(
      "Touch: nine slots, held dice, local stats, discard, corrupt slot, no shared key persisted",
    );
  } finally {
    await browser.close();
  }
})();
