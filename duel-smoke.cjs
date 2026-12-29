const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
const base = process.env.BASE || "http://127.0.0.1:4173/";
async function live(a, b) {
  if (process.env.DUEL_HARNESS) {
    const connect = async (host) => {
      const pc = (window.pc = new RTCPeerConnection());
      const attach = (channel) =>
        (channel.onopen = () => window.show({ mode: "live", channel, host }));
      if (host) attach(pc.createDataChannel("test"));
      else pc.ondatachannel = (e) => attach(e.channel);
      window.sdp = async (remote) => {
        if (remote) await pc.setRemoteDescription(remote);
        await pc.setLocalDescription();
        if (pc.iceGatheringState !== "complete")
          await new Promise(
            (ok) =>
              (pc.onicegatheringstatechange = () => {
                if (pc.iceGatheringState === "complete") ok();
              }),
          );
        return pc.localDescription.toJSON();
      };
    };
    await a.evaluate(connect, true);
    await b.evaluate(connect, false);
    const offer = await a.evaluate(() => sdp());
    const answer = await b.evaluate((x) => sdp(x), offer);
    await a.evaluate((x) => pc.setRemoteDescription(x), answer);
    return;
  }
  for (const p of [a, b]) await p.click("#duelLive");
  await a.click("#host");
  await b.fill("#signal", await a.inputValue("#out"));
  await b.click("#apply");
  await a.fill("#signal", await b.inputValue("#out"));
  await a.click("#apply");
}
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || "/run/current-system/sw/bin/chromium",
  });
  try {
    const a = await browser.newPage({ viewport: { width: 350, height: 750 } }),
      b = await browser.newPage(),
      errors = [];
    for (const p of [a, b]) {
      p.setDefaultTimeout(6000);
      p.on("pageerror", (e) => errors.push(e.message));
      await p.goto(base);
    }
    const native = await browser.newPage();
    await native.addInitScript(() => { window.Capacitor = {isNativePlatform:()=>true} });
    await native.goto(base);
    assert(await native.locator('#duelMail').isDisabled(), 'Do not strand private bids in a WebView');
    await native.close();
    const bids = [
        [2, 2],
        [4, 0],
        [0, 1],
      ],
      win = (p) =>
        p.locator("#duelResult").filter({ hasText: "Player 1 wins" }).waitFor();
    await a.click("#duel");
    for (const pair of bids) {
      for (const n of pair) {
        await a.click("#ready");
        await a.click("#bid" + n);
        await a.waitForSelector("#ready, #both");
        assert.equal(await a.locator("[id^=bid]").count(), 0);
      }
      await a.click("#both");
    }
    await win(a);
    await a.click("#again");
    await a.waitForSelector("#ready");
    console.log("Local handoff, scoring and restart passed");
    await a.reload();
    await a.waitForSelector("#duelPanel");await a.click("#home");
    await a.click("#duelMail");
    const key = await a.inputValue("#key");
    assert.equal(key.length, 43);
    const open = async (p, link) => {
      await p.goto("about:blank");
      await p.goto(link);
      await p.fill("#key", key);
      await p.click("#unlock");
    };
    for (const pair of bids) {
      for (const i of [0, 1, 2, 3]) {
        const [p, q] = i % 2 ? [b, a] : [a, b];
        await p.click(i < 2 ? "#bid" + pair[i] : "#reveal");
        const link = await p.inputValue("#out");
        assert.ok(link.includes("#d1.") && !link.includes(key));
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        await open(q, link);
        if (i === 1 && pair === bids[0]) {
          const third = await browser.newPage();
          await open(third, link);
          await third.waitForSelector("[role=alert]");
          await third.close();
        }
      }
    }
    await Promise.all([win(a), win(b)]);
    console.log(
      "Encrypted mail across isolated browsers, missing storage and final delivery passed",
    );
    for (const p of [a, b]) {
      await p.goto("about:blank");
      await p.goto(base);
    }
    await live(a, b);
    for (const [x, y] of bids) {
      await a.click("#bid" + x);
      await b.click("#bid" + y);
      await a.click("#reveal");
      await b.click("#reveal");
    }
    await Promise.all([win(a), win(b)]);
    assert.deepEqual(errors, []);
    console.log("Two-way WebRTC through game over passed");
  } finally {
    await browser.close();
  }
})();
