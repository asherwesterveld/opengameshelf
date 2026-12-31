import { createRoot } from "react-dom/client";
import { createElement } from "react";
import { paths, gameAt } from "./pages";
import { openSheet } from "./paper";
import { parked, slot } from "./carjam/parking";
import { renderLibrary } from "./library/index.js";
import Games from "./expansion/Games";
import Duel from "./duel/Duel";
import Salvo from "./duel/Salvo";
import { Table } from "./App";
import { RuleTable } from "./RuleTable";
import { play as match, rules, daily } from "./engine/play";
import { crypt, decodeUtf8, enc, pack, random, unpack } from "./crypto/legacy";
import {
  advanceEnvelope,
  createMatch,
  detectInAppBrowser,
  openEnvelope,
  peekEnvelopeMeta,
} from "./crypto/envelope";
import { carJamEntry, initNativeLinks, native } from "./platform";
import {
  $,
  bumpEpoch,
  checkpoint,
  clear,
  epoch,
  fail,
  keyButton,
  link,
  output,
  rematch,
  saves,
  setRoot,
  show,
  view,
} from "./shelf/dom";
import { challenge, solo, streak } from "./shelf/solo";
import { localTriplet, mail, mailV2, replay } from "./shelf/triplet";
import { live, parseInvite } from "./shelf/webrtc";

const titles: Record<string, string> = {
  solo: "Green Light",
  triplet: "Triplet",
  duel: "Tide Vault",
  orbit: "Orbit Lines",
  veil: "Veil Run",
  salvo: "Salvo Fleet",
};

const catalog: Record<string, [string, string, string]> = {
  ...Object.fromEntries(
    Object.entries(rules).map(([id, r]) => [id, [r.name, r.description, "◆"]]),
  ),
  race: [
    "Snakes & Ladders",
    "Roll to 36. Climb green ladders, slide down red snakes and bounce back on overshoots.",
    "↗ ↘",
  ],
  dice: [
    "High Five",
    "Roll up to three times. Tap dice to hold them, then bank one row each turn. Scores follow seat order.",
    "⚄ ⚁",
  ],
  sonar: [
    "Echo Fleet",
    "Find three hidden vessels. Each miss counts all ships in its row and column, including hits.",
    "◉ ≋",
  ],
  trail: [
    "Mine Trail",
    "Cross from the top row to the bottom. Step to any adjacent tile. Numbers count nearby mines.",
    "✳ ⋯",
  ],
  words: [
    "Word Compass",
    "Find a four-letter word in eight guesses. ↑ means later in the alphabet, ↓ earlier.",
    "A ↔ Z",
  ],
  digits: [
    "Dial Lock",
    "Crack four digits in six guesses. ↑ means higher and ↓ lower. Repeats allowed.",
    "0 ↔ 9",
  ],
  draft: [
    "Twelve",
    "Pick three cards per hand. Exactly 12 earns 10 points. Below 12 score one per pip above 5. Go over and score zero.",
    "♣ 12",
  ],
};

let shelfRendered = false;

function enter(id: string, seed?: number) {
  const fromShelf = shelfRendered;
  shelfRendered = false;
  const title = titles[id] || catalog[id][0];
  document.title = title + " · Open Game Shelf";
  const paperBtn = $("paper");
  paperBtn.hidden = false;
  paperBtn.onclick = () => openSheet(id, title, seed);
  if (
    location.protocol === "file:" ||
    location.pathname.endsWith("portable.html")
  ) {
    return;
  }
  const path = "/" + paths[id] + "/";
  if (fromShelf || (!gameAt(location.pathname) && !location.hash)) {
    history.pushState(null, "", path);
  } else if (location.pathname !== path) {
    history.replaceState(null, "", path + location.hash);
  }
}

function panel(id: string, mode: string) {
  const [title, desc] = catalog[id];
  show(
    `<div class=play><small>${mode}</small><h2>${title}</h2><p>${desc}</p><div id=panel></div><section id=send></section><div id=extra></div></div>`,
  );
}

function duel(
  mode: "local" | "mail" | "live",
  props: {
    host?: boolean;
    channel?: RTCDataChannel;
    fragment?: string;
    onDone?: () => void;
  } = {},
) {
  enter("duel");
  show("<div class=play id=duelPanel></div>");
  const r = createRoot($("duelPanel"));
  setRoot(r);
  r.render(createElement(Duel, { mode, ...props }));
}

function salvo(mode: "local" | "mail", fragment?: string) {
  enter("salvo");
  show("<div class=play id=salvoPanel></div>");
  const r = createRoot($("salvoPanel"));
  setRoot(r);
  r.render(
    createElement(Salvo, {
      mode,
      fragment,
      onDone: () => saves.finish("salvo"),
    }),
  );
}

function expansion(id: "orbit" | "veil", level = 1) {
  enter(id);
  show("<div id=expansion class=play></div>");
  const r = createRoot($("expansion"));
  setRoot(r);
  r.render(
    createElement(Games, { id, level, onFinish: () => saves.finish(id) }),
  );
}

function table(
  id: string,
  log: string,
  key: string | null,
  seats = 2,
  hand?: { dice: number[]; held: boolean[]; rolls: number },
) {
  enter(id);
  const token = bumpEpoch();
  panel(id, key ? "By message · encrypted" : "Pass & play");
  const r = createRoot($("panel"));
  setRoot(r);
  if (key) {
    $("extra").innerHTML =
      `<label for=key>Game key</label><input readonly id=key><p>Save and send this key once in a separate trusted channel. Open only the latest turn. Play with friends: rolls are not verified.</p>`;
    $<HTMLInputElement>("key").value = key;
    keyButton();
    $("key").onclick = () => $<HTMLInputElement>("key").select();
  }
  const draw = (history: string, play?: (nextLog: string) => void) => {
    const Comp = rules[id] ? RuleTable : Table;
    r.render(
      createElement(Comp as typeof Table, {
        key: history,
        kind: id as "race" | "dice",
        log: history,
        hand: history === log ? hand : undefined,
        onHand: !key
          ? (h) => checkpoint(id, { log: history, seats, hand: h })
          : undefined,
        seats,
        local: !key,
        play,
      }),
    );
  };
  const next = (history: string) => {
    if (!key) {
      if (match(id, history, seats).done) {
        saves.finish(id);
        rematch(() => table(id, "", null, seats));
      } else {
        checkpoint(id, { log: history, seats });
      }
      return draw(history, next);
    }
    draw(history);
    const iv = random(12);
    crypt(
      "encrypt",
      key,
      iv,
      enc.encode(id + (seats === 2 ? "" : seats) + ":" + history),
      "g1",
    )
      .then((data) => {
        if (token === epoch) {
          output(
            link("g1." + pack([...iv, ...data])),
            match(id, history, seats).done
              ? "Share final result"
              : `Send to player ${1 + (match(id, history, seats).turn % seats)}`,
          );
        }
      })
      .catch(() => {
        if (token === epoch) {
          fail("Encryption unavailable. Use HTTPS.");
          draw(log, next);
        }
      });
  };
  draw(log, next);
}

function tableV2(id: string, fragment?: string) {
  enter(id);
  const token = bumpEpoch();
  panel(id, "By message · v2 encrypted");
  const r = createRoot($("panel"));
  setRoot(r);
  if (detectInAppBrowser()) {
    $("extra").innerHTML =
      `<div class="salvo-banner" role="alert">In-app browser detected. Open this link in Safari or Chrome so your match keys stay saved.</div>`;
  } else {
    $("extra").innerHTML =
      `<p>No manual key sharing needed. Send each new link back and forth in chat. Play with friends: rolls are not verified.</p>`;
  }

  const draw = (
    history: string,
    play?: (nextLog: string) => void,
  ) => {
    const Comp = rules[id] ? RuleTable : Table;
    r.render(
      createElement(Comp as typeof Table, {
        key: history,
        kind: id as "race" | "dice",
        log: history,
        seats: 2,
        local: false,
        play,
      }),
    );
  };

  if (!fragment) {
    draw("", async (history) => {
      draw(history);
      try {
        const created = await createMatch(id, { log: history, seats: 2 }, {});
        if (token === epoch) {
          output(
            link(created.fragment),
            match(id, history, 2).done
              ? "Share final result"
              : "Send this v2 turn link",
          );
        }
      } catch {
        if (token === epoch) {
          fail("Encryption unavailable. Use HTTPS.");
        }
      }
    });
    return;
  }

  openEnvelope<{ log: string; seats: number }>(fragment)
    .then((opened) => {
      if (token !== epoch) return;
      const log = opened.publicState.log;
      const state = match(id, log, 2);
      if (state.done) {
        draw(log);
        return;
      }
      draw(log, async (history) => {
        draw(history);
        try {
          const { fragment: nextFrag } = await advanceEnvelope(
            opened.gameId,
            { log: history, seats: 2 },
            {},
          );
          if (token === epoch) {
            output(
              link(nextFrag),
              match(id, history, 2).done
                ? "Share final result"
                : "Send this v2 turn link",
            );
          }
        } catch {
          if (token === epoch) {
            fail("Could not encrypt move. Check browser storage.");
          }
        }
      });
    })
    .catch((err) => {
      if (token === epoch) {
        fail(
          err instanceof Error
            ? err.message
            : "Cannot open this turn. Check the link and browser.",
        );
      }
    });
}

function home() {
  clear();
  try {
    if (gameAt(location.pathname)) history.pushState(null, "", "/");
    else history.replaceState(null, "", location.href.split("#")[0]);
  } catch {
    // ignore history errors
  }
  shelf();
}
$("home").onclick = home;

function shortcuts() {
  const today = daily();
  const last = streak();
  const bar = document.createElement("div");
  bar.className = "shortcuts";
  bar.innerHTML = `<button id=daily>${last?.day === today.day ? "✓ Replay" : "Daily"} · ${catalog[today.id][0]}</button><button id=join>Join a game</button><small>${last && today.day - last.day <= 1 ? last.streak : 0} day streak · best ${last?.best || 0} · UTC</small>`;
  document.querySelector(".library-tools")!.before(bar);
  $("daily").onclick = () => {
    const d = daily();
    challenge(d.id, d.seed, [], d, { catalog, panel, enter });
  };
  $("join").onclick = () => {
    show(
      `<div class=play><h2>Join a game</h2><label for=invite>Paste a turn link or live invitation from a friend</label><textarea id=invite maxlength=18000></textarea><button id=openInvite>Continue</button></div>`,
    );
    $("openInvite").onclick = () => {
      const fragment = $<HTMLTextAreaElement>("invite")
        .value.trim()
        .split("#")
        .pop() || "";
      if (!/^(?:[dgt]1\.|e2\.|join\.)[A-Za-z0-9._-]+$/.test(fragment)) {
        return fail("Paste a complete game link.");
      }
      location.hash = fragment;
    };
  };
}

function progress() {
  const names: Record<string, string> = {
    solo: "Green Light",
    triplet: "Triplet",
    veil: "Veil Run",
    orbit: "Orbit Lines",
    salvo: "Salvo Fleet",
    ...Object.fromEntries(
      Object.entries(catalog).map(([id, [title]]) => [id, title]),
    ),
  };
  const box = document.createElement("section");
  box.id = "progress";
  const rows: string[] = [];
  let total = 0;
  for (const [id, title] of Object.entries(names)) {
    const { count, best } = saves.stats(id);
    total += count;
    if (count) {
      rows.push(
        `${title}: ${count}${best ? " · best " + best + " moves" : ""}`,
      );
    }
    const data = saves.load(id) as
      | {
          level?: number;
          moves?: number;
          lights?: string;
          log?: string;
          seats?: number;
          hand?: { dice: number[]; held: boolean[]; rolls: number };
          seed?: number;
          actions?: (number | string)[];
        }
      | null;
    if (!data) continue;
    const row = document.createElement("div");
    row.className = "row";
    const btn = document.createElement("button");
    btn.id = "resume-" + id;
    btn.textContent = "Resume " + title;
    btn.onclick = () => {
      try {
        if (id === "solo") solo(data.level!, data as { moves: number; lights: string }, enter);
        else if (id === "triplet") localTriplet(data.log || "", enter);
        else if (id === "race" || id === "dice" || rules[id]) {
          table(id, data.log || "", null, data.seats, data.hand);
        } else {
          challenge(id, data.seed!, data.actions || [], undefined, {
            catalog,
            panel,
            enter,
          });
        }
      } catch {
        saves.remove(id);
        home();
        fail("That save could not be restored. Other games are unchanged.");
      }
    };
    const discard = document.createElement("button");
    discard.id = "discard-" + id;
    discard.className = "alt";
    discard.textContent = "Discard";
    discard.setAttribute("aria-label", "Discard " + title + " save");
    discard.onclick = () => {
      saves.remove(id);
      row.remove();
    };
    row.append(btn, discard);
    box.append(row);
  }
  if (location.protocol !== "file:") {
    const saved = parked();
    const car = document.querySelector("article.car");
    try {
      const stats = JSON.parse(localStorage.getItem("ogs:carjam:stats") || "null");
      if (
        stats &&
        Number.isSafeInteger(stats.solved) &&
        stats.solved > 0 &&
        Number.isSafeInteger(stats.optimal)
      ) {
        const label = `${stats.solved} solved · ${stats.optimal} optimal`;
        rows.push("Car Jam: " + label);
        const meta = document.createElement("p");
        meta.textContent = label;
        if (car) car.append(meta);
      }
    } catch {
      // ignore storage errors
    }
    if (saved && (saved.log || saved.peek)) {
      const row = document.createElement("div");
      row.className = "row";
      const btn = document.createElement("a");
      btn.id = "resume-carjam";
      btn.href = carJamEntry() + "?code=" + encodeURIComponent(saved.code);
      btn.textContent = saved.log
        ? `Resume Car Jam · ${saved.log.length / 2} ${saved.log.length === 2 ? "move" : "moves"}`
        : "Resume Car Jam · solution viewed";
      const discard = document.createElement("button");
      discard.className = "alt";
      discard.textContent = "Discard";
      discard.setAttribute("aria-label", "Discard Car Jam save");
      discard.onclick = () => {
        try {
          localStorage.removeItem(slot);
          row.remove();
        } catch {
          fail("Could not clear this save.");
        }
      };
      row.append(btn, discard);
      box.prepend(row);
    }
  }
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = `This device · ${total} recorded finishes`;
  details.append(summary);
  const p = document.createElement("p");
  p.textContent =
    rows.join(" • ") ||
    "Play a solo puzzle or pass the phone to start tracking results.";
  details.append(p);
  const note = document.createElement("p");
  note.textContent =
    "One save per supported game. A new move replaces the old save. Private matches, live sessions and shared keys are not saved here.";
  details.append(note);
  box.append(details);
  view.prepend(box);
}

function art(duo: boolean) {
  return `<div aria-hidden=true class="art ${duo ? "duo" : ""}"><i>${Array.from("101010101", (v) => `<b class="${+v ? "on" : ""}"></b>`).join("")}</i></div>`;
}

function shelf() {
  shelfRendered = true;
  document.title = "Open Game Shelf";
  $("paper").hidden = true;
  show(
    `<h1>Pick a game.</h1><p>Play on your own, pass a turn in chat, or meet on the same network.</p><div class=shelf><article>${art(false)}<small>01 / Solo puzzle</small><h2>Green Light</h2><p>Light up the whole junction. Send your score and challenge a friend.</p><button id=solo>Play solo →</button></article><article>${art(true)}<small>02 / Two players</small><h2>Triplet</h2><p>Claim three in a row on a four-by-four board. Diagonals count.</p><div class=row><button id=local>Pass & play</button><button id=mail>By message</button><button id=live class=alt>Live nearby</button></div></article><article><small>Two players · Hidden moves</small><div class=stamp>◇ ◆</div><h2>Tide Vault</h2><p>Choose in secret. Reveal once both players have locked in.</p><div class=row><button id=duel>Pass & play</button><button id=duelMail class=alt>By message</button><button id=duelLive class=alt>Live nearby</button></div></article>${Object.entries(
      catalog,
    )
      .map(
        ([id, [name, desc, icon]]) =>
          `<article><small>${["dice", "race"].includes(id) ? "2–4 players" : rules[id] ? "2 players" : "Solo challenge"}</small><div class=stamp>${icon}</div><h2>${name}</h2><p>${desc}</p>${["dice", "race"].includes(id) ? `<label>Players <select id=${id}Seats><option>2</option><option>3</option><option>4</option></select></label>` : ""}<div class=row><button id=${id}>${rules[id] || ["dice", "race"].includes(id) ? "Pass & play" : "Play solo →"}</button>${rules[id] || ["dice", "race"].includes(id) ? `<button class=alt id=${id}Mail>By message</button><button class=alt id=${id}Live>Live nearby</button>` : ""}</div></article>`,
      )
      .join(
        "",
      )}</div><article class="car row"><div><small>Solo · Puzzle studio</small><h2>Car Jam</h2>Slide cars, solve puzzles or print a deck.</div><a href="${location.protocol === "file:" ? "https://opengameshelf.org/carjam/" : carJamEntry()}">Open Car Jam →</a>${location.protocol === "file:" ? "" : `<a class="alt" href="${carJamEntry()}?mode=print">Print studio</a>`}</article>`,
  );
  $("duel").onclick = () => duel("local");
  $("duelMail").onclick = () => duel("mail", { fragment: "" });
  if (native) {
    $<HTMLButtonElement>("duelMail").disabled = true;
    $("duelMail").textContent = "Message play requires a browser";
  }
  $("duelLive").onclick = () => live("duel", "", "", { catalog, enter, panel, duel });
  $("local").onclick = () => localTriplet("", enter);
  for (const id of Object.keys(catalog)) {
    if (document.getElementById(id + "Mail")) {
      $(id + "Live").onclick = () => live(id, "", "", { catalog, enter, panel, duel });
      if (!rules[id]) {
        $<HTMLSelectElement>(id + "Seats").onchange = () => {
          $(id + "Live").hidden = $<HTMLSelectElement>(id + "Seats").value !== "2";
        };
      }
      $(id + "Mail").onclick = () => {
        const seats = rules[id] ? 2 : +$<HTMLSelectElement>(id + "Seats").value;
        if (seats === 2) tableV2(id);
        else table(id, "", pack(random(32)), seats);
      };
      $(id).onclick = () =>
        table(
          id,
          "",
          null,
          rules[id] ? 2 : +$<HTMLSelectElement>(id + "Seats").value,
        );
    } else {
      $(id).onclick = () =>
        challenge(id, random(1)[0] + 1, [], undefined, { catalog, panel, enter });
    }
  }
  $("solo").onclick = () => solo(1, undefined, enter);
  $("mail").onclick = () => mailV2(undefined, enter);
  $("live").onclick = () => live("triplet", "", "", { catalog, enter, panel, duel });
  view
    .querySelector(".shelf")!
    .insertAdjacentHTML(
      "beforeend",
      `<article data-game="veil"><small>Two players · Hidden paths</small><h2>Veil Run</h2><p>Plan your route in secret and pass the phone.</p><button id=veil>Pass & play</button></article><article data-game="orbit"><small>Solo · Logic</small><h2>Orbit Lines</h2><p>Solve the constellation puzzle and share your result.</p><button id=orbit>Play solo →</button></article><article data-game="salvo"><small>Two players · v2 encrypted</small><h2>Salvo Fleet</h2><p>Hide your fleet and trade encrypted salvos by message or pass &amp; play.</p><div class=row><button id=salvo>Pass & play</button><button id=salvoMail class=alt>By message</button></div></article>`,
    );
  $("veil").onclick = () => expansion("veil");
  $("orbit").onclick = () => expansion("orbit");
  $("salvo").onclick = () => salvo("local");
  $("salvoMail").onclick = () => salvo("mail");
  renderLibrary();
  shortcuts();
  progress();
}

function unlock(f: string) {
  const generic = f.startsWith("g1.");
  const token = epoch;
  show(
    `<div class=play><small>Encrypted turn</small><h2>${generic ? "Open game" : "Triplet"}</h2><p>Ask your friend for the game key separately. Only open the latest turn.</p><label for=key>Game key</label><input id=key type=password autocomplete=off maxlength=43><button id=unlock>Open turn</button></div>`,
  );
  $("unlock").onclick = async () => {
    try {
      const key = $<HTMLInputElement>("key").value.trim();
      if (key.length !== 43 || f.length > (generic ? 740 : 62)) throw Error();
      const bytes = unpack(f.slice(3));
      const log = decodeUtf8(
        await crypt(
          "decrypt",
          key,
          bytes.slice(0, 12),
          bytes.slice(12),
          generic ? "g1" : "t1",
        ),
      );
      if (generic) {
        const m = /^([a-z]{1,16})([34]?):([0-6]+)$/.exec(log);
        if (!m) throw Error();
        const seats = Number(m[2] || 2);
        match(m[1], m[3], seats);
        if (token === epoch) table(m[1], m[3], key, seats);
        return;
      }
      if (!log) throw Error();
      replay(log);
      if (token === epoch) mail(log, key, enter);
    } catch {
      if (token === epoch) {
        fail("Cannot open this turn. Check the key and link.");
      }
    }
  };
}

function route() {
  shelfRendered = false;
  clear();
  $("paper").hidden = true;
  const f = location.hash.slice(1);
  const id = gameAt(location.pathname);
  if (!f && id) {
    if (id === "car" && native) {
      location.replace("/carjam.html" + location.search + location.hash);
      return;
    }
    if (id === "solo") return solo(1, undefined, enter);
    if (id === "triplet") return localTriplet("", enter);
    if (id === "duel") return duel("local");
    if (id === "salvo") return salvo("local");
    if (id === "orbit" || id === "veil") return expansion(id);
    if (id === "race" || id === "dice" || rules[id]) return table(id, "", null);
    if (catalog[id]) {
      return challenge(id, random(1)[0] + 1, [], undefined, {
        catalog,
        panel,
        enter,
      });
    }
  }
  if (/^daily-20\d\d-\d\d-\d\d$/.test(f)) {
    const date = f.slice(6);
    const time = Date.parse(date);
    if (
      !Number.isFinite(time) ||
      daily(time).date !== date ||
      time > Date.now()
    ) {
      shelf();
      return fail("This daily is not available.");
    }
    const d = daily(time);
    return challenge(d.id, d.seed, [], d, { catalog, panel, enter });
  }
  if (f.startsWith("join.")) {
    try {
      const invite = parseInvite(f);
      return live(invite.id, invite.history, invite.code, {
        catalog,
        enter,
        panel,
        duel,
      });
    } catch {
      shelf();
      return fail("Invalid live invitation. Ask for a new one.");
    }
  }
  if (f.startsWith("e2.")) {
    try {
      const meta = peekEnvelopeMeta(f);
      if (meta.game === "salvo") return salvo("mail", f);
      if (meta.game === "duel") return duel("mail", { fragment: f });
      if (meta.game === "triplet") return mailV2(f, enter);
      if (meta.game === "race" || meta.game === "dice" || rules[meta.game]) {
        return tableV2(meta.game, f);
      }
      shelf();
      return fail("Unsupported game link.");
    } catch {
      shelf();
      return fail("Invalid encrypted link. Ask for a new one.");
    }
  }
  if (f.startsWith("d1.")) duel("mail", { fragment: f });
  else if (f === "veil") expansion("veil");
  else if (/^orbit([1-4])?$/.test(f)) expansion("orbit", +(f.slice(5) || 1));
  else if (/^solo[1-6]$/.test(f)) solo(+f.at(-1)!, undefined, enter);
  else if (/^[tg]1\./.test(f)) unlock(f);
  else if (
    /^(trail|sonar|digits|words|draft)-[1-9]\d{0,2}$/.test(f) &&
    +f.split("-")[1] <= 256
  ) {
    challenge(f.split("-")[0], +f.split("-")[1], [], undefined, {
      catalog,
      panel,
      enter,
    });
  } else shelf();
}

window.onpopstate = route;
initNativeLinks((url) => {
  try {
    history.replaceState(null, "", url.pathname + url.search + url.hash);
    route();
  } catch {
    // ignore invalid history transitions
  }
});
route();
