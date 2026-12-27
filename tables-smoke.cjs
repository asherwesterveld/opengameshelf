const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME || "/run/current-system/sw/bin/chromium",
  });
  try {
    const a = await b.newPage({ viewport: { width: 375, height: 780 } }),
      z = await b.newPage(),
      errors = [];
    const base = process.env.BASE || "http://127.0.0.1:4173/";
    for (const p of [a, z]) {
      p.setDefaultTimeout(3500);
      p.on("pageerror", (e) => errors.push(e.message));
      await p.goto(base);
    }
    const click = (p, id) => p.locator("#" + id).click();
    const val = (p, id) => p.locator("#" + id).inputValue();
    const move = async (p, id, i, seats) => {
      await click(p, "roll");
      if (id === "dice") await click(p, "score" + Math.floor(i / seats));
    };
    const reset = async (p) => {
      await click(p, "home");
      await p.waitForSelector("#race");
    };
    for (const id of ["dice", "race"]) {
      await a.selectOption("#" + id + "Seats", "4");
      await click(a, id);
      for (let i = 0; i < (id === "dice" ? 24 : 4); i++) {
        await a.getByText(`Player ${1 + (i % 4)} to move`).waitFor();
        await move(a, id, i, 4);
      }
      if (id === "dice") await a.waitForSelector("#winner");
      await reset(a);
      await a.selectOption("#" + id + "Seats", "3");
      await click(a, id + "Mail");
      const key = await val(a, "key");
      const y = await b.newPage();
      const peers = [a, z, y];
      for (let i = 0; i < 3; i++) {
        const p = peers[i],
          q = peers[(i + 1) % 3];
        await p.getByText(`Player ${i + 1} to move`).waitFor();
        await move(p, id, i, 3);
        await q.goto(await val(p, "out"));
        await q.fill("#key", key);
        await click(q, "unlock");
      }
      await a.getByText("Player 1 to move").waitFor();
      await y.close();
      await reset(a);
      await reset(z);
      console.log(id, "4 local, 3 encrypted");
    }
    for (const id of ["dice", "race"]) {
      for (const p of [a, z]) await click(p, id + "Live");
      await click(a, "host");
      await z.fill("#signal", await val(a, "out"));
      await click(z, "apply");
      await a.fill("#signal", await val(z, "out"));
      await click(a, "apply");
      if (id === "race") {
        await a.evaluate(() => {
          const rolls = [6, 6, 6, 4];
          Math.random = () => ((rolls.shift() || 1) - 0.5) / 6;
        });
        await z.evaluate(() => (Math.random = () => 0));
      }
      const turns = id === "dice" ? 12 : 7;
      for (let i = 0; i < turns; i++) {
        const p = i % 2 ? z : a;
        await p.getByText(`Player ${1 + (i % 2)} to move`).waitFor();
        await move(p, id, i, 2);
      }
      for (const p of [a, z]) await p.waitForSelector("#winner");
      assert.equal(await a.innerText("#winner"), await z.innerText("#winner"));
      await reset(a);
      await reset(z);
      console.log(id, "live final state agreed");
    }
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
