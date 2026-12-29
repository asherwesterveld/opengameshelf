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
    const click = (p, s) => p.locator("#" + s).click(),
      val = (p, s) => p.locator("#" + s).inputValue(),
      cell = (p, i) => p.locator("#grid button").nth(i).click();
    assert.equal(await a.locator("#solo").count(), 1, "missing solo game");
    await click(a, "local");
    for (const i of [0, 4, 1, 5, 2]) await cell(a, i);
    await a.getByText("◆ wins!").waitFor();
    await click(a, "home");
    await click(a, "race");
    await click(a, "roll");
    await a.getByText(/Player 2 to move/).waitFor();
    await click(a, "home");
    await click(a, "dice");
    for (let i = 0; i < 12; i++) {
      await click(a, "roll");
      if (i === 0) {
        await click(a, "die0");
        let v = await a.locator("#die0").innerText();
        await click(a, "roll");
        assert.equal(await a.locator("#die0").innerText(), v);
      }
      await click(a, "score" + Math.floor(i / 2));
    }
    await a.waitForSelector("#winner");
    await click(a, "home");
    console.log("local multiplayer");
    for (const id of ["sonar", "trail", "digits", "words", "draft"]) {
      await click(a, id);
      assert(
        await a.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (id === "trail" || id === "sonar") {
        await cell(a, 0);
        await a.waitForSelector("#grid button:first-child:disabled");
      } else if (id === "draft") {
        for (let j = 0; j < 5; j++)
          for (let i = 0; i < 3; i++) await cell(a, i);
        await a.waitForSelector("#out");
      } else {
        await a.fill("#guess", id === "words" ? "SALT" : "1234");
        await click(a, "check");
        await a.waitForSelector("#history li");
      }
      await click(a, "home");
    }
    console.log("five mobile game flows");
    await click(a, "solo");
    for (let i of [0, 4, 8]) await cell(a, i);
    assert.match(await val(a, "out"), /3 moves.*#solo1/s);
    console.log("solo solved");
    await click(a, "home");
    await click(a, "mail");
    const key = await val(a, "key");
    await cell(a, 0);
    await a.waitForSelector("#out");
    const turn = await val(a, "out");
    assert(!turn.includes(key));
    await z.goto(turn);
    await z.fill("#key", (key[0] === "A" ? "B" : "A") + key.slice(1));
    await click(z, "unlock");
    await z.waitForSelector("#err:not(:empty)");
    assert.equal(await z.locator("#grid").count(), 0);
    const bad = turn
      .replace("t1.", "t1." + (turn.split("t1.")[1][0] === "A" ? "B" : "A"))
      .replace(/(t1\..)./, "$1");
    await z.goto(bad);
    await z.waitForSelector("#err:empty", { state: "attached" });
    await z.fill("#key", key);
    await click(z, "unlock");
    await z.waitForSelector("#err:not(:empty)");
    await z.goto(turn);
    await z.waitForSelector("#err:empty", { state: "attached" });
    await z.fill("#key", key);
    await click(z, "unlock");
    await cell(z, 1);
    await z.waitForSelector("#out");
    await a.goto(await val(z, "out"));
    await a.fill("#key", key);
    await click(a, "unlock");
    await a.waitForSelector("#grid");
    assert.equal(await a.locator("#grid button:disabled").count(), 2);
    console.log("encrypted round trip");
    for (const p of [a, z]) {
      await click(p, "home");
      await click(p, "live");
    }
    await click(a, "host");
    await a.waitForSelector("#out");
    await z.fill("#signal", await val(a, "out"));
    await click(z, "apply");
    await z.waitForSelector("#out");
    await a.fill("#signal", await val(z, "out"));
    await click(a, "apply");
    await cell(a, 4);
    await cell(z, 3);
    await a.waitForSelector('#grid button:nth-child(4):has-text("○")');
    assert.equal(await a.locator("#grid button:disabled").count(), 2);
    await cell(a, 5);
    await cell(z, 7);
    await cell(a, 6);
    await z.getByText("◆ wins!").waitFor();
    assert.equal(await z.locator("#grid button:disabled").count(), 16);
    for (const id of ["race", "dice"]) {
      for (const p of [a, z]) await click(p, "home");
      await click(a, id + "Mail");
      const k = await val(a, "key");
      await click(a, "roll");
      if (id === "dice") await click(a, "score0");
      await a.waitForSelector("#out");
      await z.goto(await val(a, "out"));
      await z.fill("#key", k);
      await click(z, "unlock");
      await z.getByText(/Player 2 to move/).waitFor();
    }
    await a.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await a.context().setOffline(true);
    await a.reload();
    await click(a,"home");
    await click(a, "race");
    await click(a, "roll");
    console.log("offline reload and encrypted board games");
    assert.deepEqual(errors, []);
    console.log("WebRTC two-way");
  } finally {
    await b.close();
  }
})();
