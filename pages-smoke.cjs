const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    executablePath: "/run/current-system/sw/bin/chromium",
  });
  try {
    const p = await b.newPage({ viewport: { width: 1366, height: 800 } }),
      errors = [],
      base = process.env.BASE;
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(4500);
    await p.goto(base);
    await p.fill("#library-search", "YaHtZeE");
    assert.deepEqual(
      await p.locator(".library-card:visible h2").allTextContents(),
      ["High Five"],
    );
    const menu = await p.locator(".library-tools").boundingBox(),
      grid = await p.locator(".shelf").boundingBox();
    assert(menu.x + menu.width <= grid.x);
    await p.fill("#library-search", "");
    const links = await p
      .locator(".library-card h2 a")
      .evaluateAll((as) => as.map((a) => a.href));
    assert.equal(new Set(links).size, 15);
    await p.click("#dice");
    assert.equal(p.url(), base + "high-five/");
    await p.goBack();
    await p.waitForSelector("#solo");
    await p.goForward();
    await p.waitForSelector("#roll");
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await p.reload();
    await p.waitForSelector("#roll");
    await p.context().setOffline(true);
    for (const href of links) {
      await p.goto(href);
      if (href.endsWith("/carjam/")) {
        await p.waitForSelector(".single-board-svg");
        continue;
      }
      await p.waitForSelector(".play");
      await p.click("#paper");
      await p.waitForSelector("dialog[open] .sheet");
      await p.emulateMedia({ media: "print" });
      const pdf = await p.pdf({
        format: "Letter",
        margin: { top: "10mm", bottom: "10mm", left: "10mm", right: "10mm" },
      });
      assert(pdf.length > 2000);
      assert.equal(
        pdf.toString("latin1").match(/\/Type \/Page\b/g)?.length,
        1,
        href,
      );
      await p.emulateMedia({ media: "screen" });
      await p.keyboard.press("Escape");
    }
    assert.deepEqual(errors, []);
    console.log(
      "Sidebar, alias, history, 15 offline routes and printable sheets passed",
    );
  } finally {
    await b.close();
  }
})();
