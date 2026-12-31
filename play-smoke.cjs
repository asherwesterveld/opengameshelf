const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || "/run/current-system/sw/bin/chromium",
  });
  try {
    const base = process.env.BASE || "http://127.0.0.1:4173/",
      errors = [];
    const a = await browser.newPage({
        viewport: { width: 340, height: 800 },
        hasTouch: true,
        isMobile: true,
      }),
      b = await browser.newPage();
    for (const p of [a, b]) {
      p.setDefaultTimeout(5000);
      p.on("pageerror", (e) => errors.push(e.message));
      await p.goto(base);
    }
    const count = () => a.locator(".shelf article:visible").count();
    for (const [mode, n] of Object.entries({
      solo: 8,
      local: 7,
      mail: 6,
      live: 6,
      all: 15,
    })) {
      await a.tap(`[data-mode=${mode}]`);
      assert.equal(await count(), n, mode);
      assert(
        await a.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    }
    const diceSeats = a.locator("#diceSeats"),
      diceLive = a.locator("#diceLive");
    await diceSeats.selectOption("3");
    await a.tap("[data-mode=live]");
    assert(await diceSeats.isDisabled(), "Live locks the High Five seat selector");
    assert.equal(await diceSeats.inputValue(), "2");
    assert(await diceLive.isVisible());
    await a.tap("[data-mode=all]");
    assert(await diceSeats.isEnabled());
    assert.equal(await diceSeats.inputValue(), "3");
    assert(await diceLive.isHidden());
    await a.tap("[data-mode=live]");
    await a.reload();
    await a.waitForSelector("[data-mode=live][aria-pressed=true]");
    assert(await diceSeats.isDisabled());
    await a.selectOption("#library-players", "4");
    assert.equal(await count(), 0);
    await a.tap("[data-mode=mail]");
    assert.equal(await count(), 2);
    assert(await diceSeats.isDisabled());
    assert.equal(await diceSeats.inputValue(), "4");
    assert(await diceLive.isHidden());
    await a.click("#diceMail");
    await a.getByRole("heading", { name: "High Five", exact: true }).waitFor();
    assert.match(await a.locator(".play small").textContent(), /By message/);
    await a.locator('.ledger').waitFor();
    assert.deepEqual(await a.locator('.ledger > b').allTextContents(), [
      'Scorecard', 'P1', 'P2', 'P3', 'P4', 'Total', '0', '0', '0', '0',
    ]);
    await a.click("#home");
    await a.tap(".library-reset");
    assert(await diceSeats.isEnabled());
    assert(await diceLive.isVisible());
    console.log("Mode and seat filters, phone layout, persisted selection");
    for (const [id, seq] of [
      ["pebbles", "025"],
      ["edges", "00000000"],
    ]) {
      await a.click("#" + id);
      await a.click("#move0");
      await a.reload();
      await a.waitForSelector("#move0");await a.click("#home");
      await a.click("#resume-" + id);
      for (const n of seq.slice(1)) await a.click("#move" + n);
      const result = await a.innerText("#winner");
      await a.click("#home");
      await a.click("#" + id + "Mail");
      const key = await a.inputValue("#key");
      await a.waitForSelector("#copyKey");
      for (const [i, n] of [...seq].entries()) {
        const [p, q] = i % 2 ? [b, a] : [a, b];
        await p.click("#move" + n);
        const turn = await p.inputValue("#out");
        assert(!turn.includes(key));
        await q.click("#home");
        await q.click("#join");
        await q.fill("#invite", turn);
        await q.click("#openInvite");
        await q.fill("#key", key);
        await q.click("#unlock");
      }
      for (const p of [a, b]) {
        assert.equal(await p.innerText("#winner"), result);
        await p.click("#home");
      }
      const join = async () => {
        const url = await a.inputValue("#out");
        assert(url.includes("#join_" + id) || url.includes("#join." + id));
        await b.goto(url);
        await b.click("#apply");
        await a.fill("#signal", await b.inputValue("#out"));
        await a.click("#apply");
        await b.waitForSelector(".bank");
      };
      await a.click("#" + id + "Live");
      await a.click("#host");
      await join();
      for (const [i, n] of [...seq].entries()) {
        if (i === 1 && id === "pebbles") {
          await b.waitForSelector("#move2:enabled");
          await b.click("#home");
          await a.click("#reconnect");
          await join();
        }
        await (i % 2 ? b : a).click("#move" + n);
      }
      for (const p of [a, b])
        assert.equal(await p.innerText("#winner"), result);
      for (const p of [a, b]) await p.click("#home");
      console.log(id, "resumed, encrypted and live:", result);
    }
    const completeDaily = async (page) => {
      for (let i = 0; i < 25 && !(await page.locator("#out").count()); i++)
        await page.locator("#grid button:enabled").first().click();
      return page.inputValue("#out");
    };
    const streakKey = "ogs:daily:v1";
    const readStorage = (page, key) =>
      page.evaluate((key) => localStorage.getItem(key), key);
    let priorStreak;
    for (const day of [1, 2]) {
      await a.clock.setFixedTime(new Date(`2026-12-0${day}T09:00Z`));
      await a.reload();
      await a.click("#daily");
      const name = await a.innerText(".play h2");
      const text = await completeDaily(a);
      assert(text.includes(`${day} day streak`));
      const shared = text.split("\n").at(-1);
      if (day === 1) {
        await b.clock.setFixedTime(new Date("2026-12-01T09:00Z"));
        await b.goto(shared);
        await b.getByRole("heading", { name, exact: true }).waitFor();
        assert.match(await completeDaily(b), /1 day streak/);
        priorStreak = await readStorage(b, streakKey);
        assert.equal(JSON.parse(priorStreak).streak, 1);
        await b.click("#home");
      } else {
        await b.clock.setFixedTime(new Date("2026-12-03T09:00Z"));
        const ordinary = b.locator(".shelf article", {
          has: b.getByRole("heading", { name, exact: true }),
        }).getByRole("button", { name: /Play solo/ });
        const id = await ordinary.getAttribute("id");
        const slotKey = `ogs:local:v1:${id}`;
        await ordinary.click();
        await b.locator("#grid button:enabled").first().click();
        const priorSlot = await readStorage(b, slotKey);
        assert.deepEqual(JSON.parse(priorSlot).actions, [0]);
        const ordinaryBoard = () =>
          b.locator("#grid button").evaluateAll((buttons) =>
            buttons.map((button) => [button.textContent, button.disabled]),
          );
        const priorBoard = await ordinaryBoard();
        await b.goto(shared);
        await b.getByRole("heading", { name, exact: true }).waitFor();
        assert.equal(
          await b.locator(".play small").textContent(),
          "Daily · 2026-12-02 UTC",
        );
        const replay = await completeDaily(b);
        assert.equal(replay, text.replace(" · 2 day streak", ""));
        assert.equal(await readStorage(b, streakKey), priorStreak);
        assert.equal(await readStorage(b, slotKey), priorSlot);
        await b.click("#home");
        await b.click("#resume-" + id);
        assert.deepEqual(await ordinaryBoard(), priorBoard);
        console.log("Yesterday’s shared daily completed; existing streak and ordinary save preserved");
      }
      await a.click("#home");
      console.log(name, "shared daily");
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
