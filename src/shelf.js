import { picker, puzzles } from "./paperData";
import { paths, gameAt } from "./pages";
import { openSheet } from "./paper";
import { parked, slot } from "./carjam/parking";
import { renderLibrary } from "./library/index.js";
import Games from "./expansion/Games";
import { journal } from "./resume";
import { createRoot } from "react-dom/client";
import { createElement } from "react";
import Duel from "./duel/Duel";
import { Table } from "./App";
import { RuleTable } from "./RuleTable";
import { play as match, rules, daily, record } from "./engine/play";
import { sonar, trail, draft, hints } from "./engine/games";
import { native, shareBase } from "./platform";
import { shareTurn } from "./share";
const titles = {
  solo: "Green Light",
  triplet: "Triplet",
  duel: "Tide Vault",
  orbit: "Orbit Lines",
  veil: "Veil Run",
};
let shelfRendered = false;
function enter(id, seed) {
  const fromShelf = shelfRendered;
  shelfRendered = false;
  const title = titles[id] || catalog[id][0];
  document.title = title + " · Open Game Shelf";
  $("paper").hidden = false;
  $("paper").onclick = () => openSheet(id, title, seed);
  if (
    location.protocol === "file:" ||
    location.pathname.endsWith("portable.html")
  )
    return;
  const path = "/" + paths[id] + "/";
  if (fromShelf || (!gameAt(location.pathname) && !location.hash))
    history.pushState(null, "", path);
  else if (location.pathname !== path)
    history.replaceState(null, "", path + location.hash);
}
function expansion(id, level = 1) {
  enter(id);
  show("<div id=expansion class=play></div>");
  root = createRoot($("expansion"));
  root.render(
    createElement(Games, { id, level, onFinish: () => saves.finish(id) }),
  );
}
const saves = journal();
function checkpoint(id, data) {
  if (!saves.save(id, data))
    fail("Progress could not be saved on this device.");
}
function rematch(again) {
  const btn = document.createElement("button");
  btn.id = "rematch";
  btn.textContent = "Play again";
  btn.onclick = again;
  $("extra").append(btn);
}
function localTriplet(start = "") {
  if (replay(start).result) throw Error();
  triplet("Pass & play");
  function next(log) {
    board(log, true, next);
    if (replay(log).result) {
      saves.finish("triplet");
      rematch(() => localTriplet());
    } else {
      if (log) checkpoint("triplet", { log });
      $("status").textContent =
        `Player ${1 + (log.length % 2)} to move · ${log.length % 2 ? "○" : "◆"}`;
    }
  }
  next(start);
}
function progress() {
  const names = {
    solo: "Green Light",
    triplet: "Triplet",
    veil: "Veil Run",
    orbit: "Orbit Lines",
    ...Object.fromEntries(
      Object.entries(catalog).map(([id, [title]]) => [id, title]),
    ),
  };
  const box = document.createElement("section");
  box.id = "progress";
  const rows = [];
  let total = 0;
  for (const [id, title] of Object.entries(names)) {
    const { count, best } = saves.stats(id);
    total += count;
    if (count)
      rows.push(
        `${title}: ${count}${best ? " · best " + best + " moves" : ""}`,
      );
    const data = saves.load(id);
    if (!data) continue;
    const row = document.createElement("div");
    row.className = "row";
    const btn = document.createElement("button");
    btn.id = "resume-" + id;
    btn.textContent = "Resume " + title;
    btn.onclick = () => {
      try {
        if (id === "solo") solo(data.level, data);
        else if (id === "triplet") localTriplet(data.log);
        else if (id === "race" || id === "dice" || rules[id])
          table(id, data.log, null, data.seats, data.hand);
        else challenge(id, data.seed, data.actions);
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
      const stats = JSON.parse(localStorage.getItem("ogs:carjam:stats"));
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
    } catch {}
    if (saved && (saved.log || saved.peek)) {
      const row = document.createElement("div");
      row.className = "row";
      const btn = document.createElement("a");
      btn.id = "resume-carjam";
      btn.href = "/carjam/?code=" + encodeURIComponent(saved.code);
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
function panel(id, mode) {
  const [title, desc] = catalog[id];
  show(
    `<div class=play><small>${mode}</small><h2>${title}</h2><p>${desc}</p><div id=panel></div><section id=send></section><div id=extra></div></div>`,
  );
}
function table(id, log, key, seats = 2, hand) {
  enter(id);
  const token = ++epoch;
  panel(id, key ? "By message · encrypted" : "Pass & play");
  root = createRoot($("panel"));
  if (key) {
    $("extra").innerHTML =
      `<label for=key>Game key</label><input readonly id=key><p>Save and send this key once in a separate trusted channel. Open only the latest turn. Play with friends: rolls are not verified.</p>`;
    $("key").value = key;
    keyButton();
    $("key").onclick = () => $("key").select();
  }
  function draw(history, play) {
    root.render(
      createElement(rules[id] ? RuleTable : Table, {
        key: history,
        kind: id,
        log: history,
        hand: history === log ? hand : undefined,
        onHand: !key
          ? (hand) => checkpoint(id, { log: history, seats, hand })
          : undefined,
        seats,
        play,
      }),
    );
  }
  function next(history) {
    if (!key) {
      if (match(id, history, seats).done) {
        saves.finish(id);
        rematch(() => table(id, "", null, seats));
      } else checkpoint(id, { log: history, seats });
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
        if (epoch === token)
          output(
            link("g1." + pack([...iv, ...data])),
            match(id, history, seats).done
              ? "Share final result"
              : `Send to player ${1 + (match(id, history, seats).turn % seats)}`,
          );
      })
      .catch(() => {
        if (epoch === token) {
          fail("Encryption unavailable. Use HTTPS.");
          draw(log, next);
        }
      });
  }
  draw(log, next);
}
function challenge(id, seed, actions = [], edition) {
  enter(id, seed);
  function remember(action) {
    actions.push(action);
    if (!edition) checkpoint(id, { actions, seed });
  }
  panel(
    id,
    edition ? `Daily · ${edition.date} UTC` : "Solo · Challenge " + seed,
  );
  $("panel").innerHTML =
    "<div id=status role=status></div><div id=grid class=compact></div>";
  $("extra").innerHTML = "<button id=again class=alt>New challenge</button>";
  if (edition) $("again").textContent = "Replay daily";
  $("again").onclick = () =>
    edition
      ? challenge(id, seed, [], edition)
      : challenge(id, (seed % 256) + 1);
  const pick = picker(seed);
  const pool = Array.from({ length: 25 }, (_, i) => i);
  function sample(n) {
    return Array.from(
      { length: n },
      () => pool.splice(pick(pool.length), 1)[0],
    );
  }
  const status = (s) => ($("status").textContent = s);
  function finish(s) {
    if (edition) {
      status(s);
      let tail = "";
      if (edition.day === daily().day)
        try {
          const next = record(streak(), edition.day);
          localStorage.setItem(streakKey, JSON.stringify(next));
          tail = ` · ${next.streak} day streak`;
        } catch {
          fail("Streak not saved on this device.");
        }
      return output(
        `${catalog[id][0]} · ${edition.date} UTC · ${s}${tail}\n${link("daily-" + edition.date)}`,
      );
    }
    saves.finish(id);
    status(s);
    output(`${catalog[id][0]} · ${s}\n${link(id + "-" + seed)}`);
  }
  if (id === "sonar") {
    const game = sonar(sample(3));
    actions.forEach((i) => game.fire(i));
    if (game.won()) throw Error();
    const shipsBar = document.createElement("div");
    shipsBar.className = "sonar-hud";
    $("panel").prepend(shipsBar);
    function clearCrosshair() {
      for (const btn of $("grid").querySelectorAll(".crosshair")) {
        btn.classList.remove("crosshair");
      }
    }
    function setCrosshair(idx) {
      clearCrosshair();
      const r = Math.floor(idx / 5),
        c = idx % 5;
      const btns = $("grid").children;
      for (let j = 0; j < btns.length; j++) {
        if (Math.floor(j / 5) === r || j % 5 === c) {
          btns[j].classList.add("crosshair");
        }
      }
    }
    $("grid").onmouseleave = clearCrosshair;
    function render() {
      const count = game.shots.size;
      const found = [...game.shots.values()].filter((v) => v === 9).length;
      status(`${found}/3 found · ${count} scans`);
      shipsBar.innerHTML = `<span class="sonar-pips" aria-label="${found} of 3 vessels found">${Array.from({ length: 3 }, (_, k) => `<i class="${k < found ? "hit" : ""}">${k < found ? "◆" : "◇"}</i>`).join("")}</span><span class="sonar-scans">${count} scans</span>`;
      grid(
        5,
        (b, i) => {
          const v = game.shots.get(i);
          b.textContent = v === 9 ? "◆" : (v ?? "·");
          b.disabled = v !== undefined || game.won();
          if (v === 9) b.className = "lit";
          else if (v === 0) b.className = "clue-zero";
          else if (v === 1) b.className = "clue-low";
          else if (v !== undefined) b.className = "clue-high";
          b.onmouseenter = () => setCrosshair(i);
          b.onfocus = () => setCrosshair(i);
          b.onblur = clearCrosshair;
        },
        (i) => {
          game.fire(i);
          if (!game.won()) remember(i);
          render();
        },
      );
      if (game.won()) finish(`Fleet found in ${count} scans`);
    }
    render();
  }
  if (id === "trail") {
    const corridor = pick(5);
    const mines = sample(25)
        .filter((i) => i >= 5 && i < 20 && i % 5 !== corridor)
        .slice(0, 5),
      game = trail(mines);
    actions.forEach((i) => game.step(i));
    if (game.end) throw Error();
    const startEdge = document.createElement("div");
    startEdge.className = "trail-edge";
    startEdge.textContent = "START ↑ · top row";
    const goalEdge = document.createElement("div");
    goalEdge.className = "trail-edge goal";
    goalEdge.textContent = "GOAL ↓ · bottom row";
    $("grid").before(startEdge);
    $("grid").after(goalEdge);
    function render() {
      status(
        game.path.length
          ? `Steps: ${game.path.length}`
          : "Start anywhere on the top row",
      );
      grid(
        5,
        (b, i) => {
          const seen = game.path.includes(i);
          const isMine = mines.includes(i);
          const clue = game.clue(i);
          b.disabled = !game.can(i);
          b.textContent =
            seen || game.end
              ? isMine
                ? "✳"
                : clue
              : b.disabled
                ? ""
                : "·";
          if (game.end && isMine) b.className = "mine-hit";
          else if (game.path.at(-1) === i) b.className = "lit";
          else if (seen)
            b.className =
              clue === 0 ? "clue-zero" : clue === 1 ? "clue-low" : "clue-high";
          else if (!b.disabled) b.className = "step-open";
          else b.className = "";
        },
        (i) => {
          game.step(i);
          if (!game.end) remember(i);
          render();
        },
      );
      if (game.end) finish(game.end + " · " + game.path.length + " steps");
    }
    render();
  }
  if (id === "draft") {
    const deck = Array.from({ length: 20 }, () => 1 + pick(6));
    const game = draft(deck);
    const handScores = [];
    let runningSum = 0;
    let pickInHand = 0;
    actions.forEach((i) => {
      const cardVal = game.hand()[i];
      runningSum += cardVal;
      pickInHand++;
      const sum = game.take(i);
      if (sum) {
        handScores.push(
          sum === 12 ? 10 : sum < 12 ? Math.max(0, sum - 5) : 0,
        );
        runningSum = 0;
        pickInHand = 0;
      }
    });
    if (game.done()) throw Error();
    let round = 1 + Math.floor(actions.length / 3);
    const hud = document.createElement("div");
    hud.className = "draft-hud";
    $("grid").before(hud);
    function renderHud() {
      const preview =
        runningSum === 12
          ? "10 pts!"
          : runningSum > 12
            ? "Bust (0)"
            : runningSum >= 6
              ? `${runningSum - 5} pts if stopped`
              : `Need ${12 - runningSum} for 12`;
      hud.innerHTML = `<div class="draft-sum"><strong>Hand sum: ${runningSum} / 12</strong><span>${pickInHand}/3 cards · ${preview}</span></div><div class="draft-rounds" aria-label="Hand scores">${Array.from({ length: 5 }, (_, k) => `<span class="${k < handScores.length ? "done" : k === handScores.length ? "current" : ""}"><small>H${k + 1}</small><b>${k < handScores.length ? handScores[k] : "–"}</b></span>`).join("")}</div>`;
    }
    function render(last = "") {
      status(`${game.score} points · Hand ${round}/5 ${last}`);
      renderHud();
      grid(
        2,
        (b, i) => {
          const val = game.hand()[i];
          b.innerHTML = `<span class="card-rank">${val}</span><span class="card-pips" aria-hidden="true">${"◆".repeat(val)}</span>`;
          b.disabled = game.selected.includes(i);
          if (b.disabled) b.className = "lit";
        },
        (i) => {
          const val = game.hand()[i];
          runningSum += val;
          pickInHand++;
          const sum = game.take(i);
          if (sum) {
            handScores.push(
              sum === 12 ? 10 : sum < 12 ? Math.max(0, sum - 5) : 0,
            );
            runningSum = 0;
            pickInHand = 0;
          }
          if (game.done()) {
            renderHud();
            $("grid").replaceChildren();
            return finish(game.score + " / 50 points");
          }
          remember(i);
          if (sum) round++;
          render(sum ? "· Last sum " + sum : "");
        },
      );
      $("grid").className = "cards";
      $("grid").style.gridTemplateColumns = "repeat(4,1fr)";
    }
    render();
  }
  if (id === "digits" || id === "words") {
    const words =
        "SALT MOON LAMP MOSS HARP COIN WAVE GLOW BEAR TIDE STAR LANE BLUE SNOW PINE WOLF MINT DAWN WREN BIRD CLAY REED LAKE SAIL ROCK HILL LIME PEAR WIND DUNE FERN CORN GOLD OPAL BOAT FISH ECHO KITE KING WISH".split(
          " ",
        ),
      word = id === "words",
      answer = word
        ? words[pick(words.length)]
        : Array.from({ length: 4 }, () => pick(10)).join("");
    const maxTries = word ? 8 : 6;
    let left = maxTries;
    status(left + " guesses left");
    $("grid").outerHTML =
      `<div class="clue-legend" aria-hidden="true"><span class="exact">✓ exact</span><span class="up">↑ ${word ? "later" : "higher"}</span><span class="down">↓ ${word ? "earlier" : "lower"}</span></div><ol id=history class="clue-history"></ol><div id="slots" class="clue-slots" aria-hidden="true"></div><form id=form class="clue-form"><label for=guess>${word ? "Four letters" : "Four digits"}</label><div class="clue-input-row"><input required maxlength=4 minlength=4 id=guess autocomplete=off inputmode=${word ? "text" : "numeric"} pattern="${word ? "[A-Za-z]" : "[0-9]"}{4}"><button id=check>Check</button></div></form>`;
    function appendRow(guess) {
      const marks = hints(answer, guess);
      const li = document.createElement("li");
      li.className = "clue-row";
      for (let i = 0; i < 4; i++) {
        const m = marks[i];
        const tile = document.createElement("span");
        tile.className =
          "clue-tile " + (m === "✓" ? "exact" : m === "↑" ? "up" : "down");
        tile.innerHTML = `<b class="clue-char">${guess[i]}</b><i class="clue-mark">${m}</i>`;
        li.append(tile);
      }
      $("history").append(li);
    }
    function renderSlots() {
      const el = $("slots");
      if (!el) return;
      el.replaceChildren();
      for (let i = 0; i < left; i++) {
        const row = document.createElement("div");
        row.className = "clue-row empty";
        row.innerHTML = "<span></span><span></span><span></span><span></span>";
        el.append(row);
      }
    }
    if (actions.length >= left || actions.includes(answer)) throw Error();
    for (const guess of actions) {
      appendRow(guess);
      left--;
    }
    renderSlots();
    status(left + " guesses left");
    $("form").onsubmit = (e) => {
      e.preventDefault();
      const guess = $("guess").value.toUpperCase();
      appendRow(guess);
      left--;
      renderSlots();
      if (guess === answer || !left) {
        $("form").remove();
        finish(
          guess === answer
            ? "Solved in " + $("history").children.length
            : "Out of guesses",
        );
        if (guess !== answer) status("Answer: " + answer);
      } else {
        status(left + " guesses left");
        remember(guess);
        $("guess").select();
      }
    };
  }
}
function duel(mode, props = {}) {
  enter("duel");
  show("<div class=play id=duelPanel></div>");
  root = createRoot($("duelPanel"));
  root.render(createElement(Duel, { mode, ...props }));
}
let root;
const catalog = {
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

const $ = (s) => document.getElementById(s),
  view = $("view");
let pc,
  channel,
  epoch = 0;
function show(markup) {
  root?.unmount();
  root = null;
  window.scrollTo(0, 0);
  $("err").textContent = "";
  view.innerHTML = markup;
}
function fail(s) {
  $("err").textContent = s;
}
function clear() {
  document.querySelector("dialog.paper-dialog[open]")?.close();
  epoch++;
  if (channel) {
    channel.onclose =
      channel.onmessage =
      channel.onerror =
      channel.onopen =
        null;
    channel.close();
  }
  if (pc) {
    pc.ondatachannel = pc.onconnectionstatechange = null;
    pc.close();
  }
  pc = channel = null;
}
function home() {
  clear();
  try {
    if (gameAt(location.pathname)) history.pushState(null, "", "/");
    else history.replaceState(null, "", location.href.split("#")[0]);
  } catch {}
  shelf();
}
$("home").onclick = home;
function art(duo) {
  return `<div aria-hidden=true class="art ${duo ? "duo" : ""}"><i>${Array.from("101010101", (v) => `<b class="${+v ? "on" : ""}"></b>`).join("")}</i></div>`;
}
const streakKey = "ogs:daily:v1";
function streak() {
  try {
    const v = JSON.parse(localStorage.getItem(streakKey));
    if (
      v &&
      [v.day, v.streak, v.best].every(Number.isSafeInteger) &&
      v.streak > 0 &&
      v.best >= v.streak
    )
      return v;
  } catch {}
  return null;
}
function shortcuts() {
  const today = daily(),
    last = streak();
  const bar = document.createElement("div");
  bar.className = "shortcuts";
  bar.innerHTML = `<button id=daily>${last?.day === today.day ? "✓ Replay" : "Daily"} · ${catalog[today.id][0]}</button><button id=join>Join a game</button><small>${last && today.day - last.day <= 1 ? last.streak : 0} day streak · best ${last?.best || 0} · UTC</small>`;
  document.querySelector(".library-tools").before(bar);
  $("daily").onclick = () => {
    const d = daily();
    challenge(d.id, d.seed, [], d);
  };
  $("join").onclick = () => {
    show(
      `<div class=play><h2>Join a game</h2><label for=invite>Paste a turn link or live invitation from a friend</label><textarea id=invite maxlength=18000></textarea><button id=openInvite>Continue</button></div>`,
    );
    $("openInvite").onclick = () => {
      const fragment = $("invite").value.trim().split("#").pop();
      if (!/^(?:[dgt]1\.|join\.)[A-Za-z0-9._-]+$/.test(fragment))
        return fail("Paste a complete game link.");
      location.hash = fragment;
    };
  };
}
function keyButton() {
  const input = $("key"),
    btn = document.createElement("button");
  btn.textContent = "Copy key separately";
  btn.id = "copyKey";
  btn.className = "alt";
  input.after(btn);
  btn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(input.value);
      btn.textContent = "Key copied";
    } catch {
      input.select();
      btn.textContent = "Copy selected key";
    }
  };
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
      )}</div><article class="car row"><div><small>Solo · Puzzle studio</small><h2>Car Jam</h2>Slide cars, solve puzzles or print a deck.</div><a href="${location.protocol === "file:" ? "https://opengameshelf.org/carjam/" : "/carjam/"}">Open Car Jam →</a>${location.protocol === "file:" ? "" : '<a class="alt" href="/carjam/?mode=print">Print studio</a>'}</article>`,
  );
  $("duel").onclick = () => duel("local");
  $("duelMail").onclick = () => duel("mail", { fragment: "" });
  if (native) {
    $("duelMail").disabled = true;
    $("duelMail").textContent = "Message play requires a browser";
  }
  $("duelLive").onclick = () => live("duel");
  $("local").onclick = () => localTriplet();
  for (const id of Object.keys(catalog)) {
    if ($(id + "Mail")) {
      $(id + "Live").onclick = () => live(id);
      if (!rules[id])
        $(id + "Seats").onchange = () => {
          $(id + "Live").hidden = $(id + "Seats").value !== "2";
        };
      $(id + "Mail").onclick = () =>
        table(id, "", pack(random(32)), rules[id] ? 2 : +$(id + "Seats").value);
      $(id).onclick = () =>
        table(id, "", null, rules[id] ? 2 : +$(id + "Seats").value);
    } else $(id).onclick = () => challenge(id, random(1)[0] + 1);
  }
  $("solo").onclick = () => solo(1);
  $("mail").onclick = () => mail();
  $("live").onclick = () => live("triplet");
  view
    .querySelector(".shelf")
    .insertAdjacentHTML(
      "beforeend",
      `<article data-game="veil"><small>Two players · Hidden paths</small><h2>Veil Run</h2><p>Plan your route in secret and pass the phone.</p><button id=veil>Pass & play</button></article><article data-game="orbit"><small>Solo · Logic</small><h2>Orbit Lines</h2><p>Solve the constellation puzzle and share your result.</p><button id=orbit>Play solo →</button></article>`,
    );
  $("veil").onclick = () => expansion("veil");
  $("orbit").onclick = () => expansion("orbit");
  renderLibrary();
  shortcuts();
  progress();
}
function output(text, label = "Share result") {
  $("send").innerHTML =
    `<label for=out>${label}</label><textarea readonly id=out rows=3></textarea><div class=row><button id=copy>Copy</button>${navigator.share ? "<button id=share class=alt>Share…</button>" : ""}</div>`;
  $("out").value = text;
  $("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(text);
      $("copy").textContent = "Copied";
    } catch {
      $("out").select();
      fail("Copy the selected text manually.");
    }
  };
  if ($("share"))
    $("share").onclick = () => {
      const lines = text.split("\n");
      const url = lines.length > 1 ? lines.pop() : "";
      shareTurn(document.title, lines.join(" "), url);
    };
}
function link(fragment) {
  return shareBase() + "#" + fragment;
}
function grid(n, draw, play) {
  const el = $("grid");
  el.style.gridTemplateColumns = `repeat(${n},1fr)`;
  el.replaceChildren();
  for (let i = 0; i < n * n; i++) {
    const b = document.createElement("button");
    draw(b, i);
    b.setAttribute(
      "aria-label",
      `Row ${1 + Math.floor(i / n)}, column ${1 + (i % n)}: ${b.title || b.textContent || "empty"}`,
    );
    b.onclick = () => play(i);
    el.append(b);
  }
}
function solo(level, save) {
  enter("solo");
  const pickerMarkup = `<nav class="junction-picker" aria-label="Junctions">${puzzles.map((_, idx) => `<button type="button" class="junction-btn${idx + 1 === level ? " active" : ""}" data-level="${idx + 1}" aria-current="${idx + 1 === level ? "true" : "false"}">${idx + 1}</button>`).join("")}</nav>`;
  show(
    `<div class=play><small>Solo / Junction ${level} of ${puzzles.length}</small><h2>Green Light</h2><p>Turn every light green. Tap a tile to flip it and its neighbors above, below, left and right.</p>${pickerMarkup}<div class=row><span id=status role=status></span><button id=reset class=alt>Restart</button></div><div id=grid></div><section id=send></section><button id=next hidden>Next junction →</button></div>`,
  );
  for (const btn of document.querySelectorAll(".junction-btn")) {
    btn.onclick = () => solo(Number(btn.dataset.level));
  }
  const n = level < 4 ? 3 : 4,
    lights = Array(n * n).fill(true);
  let moves = 0;
  function flip(i) {
    lights.forEach((v, j) => {
      if (
        Math.abs((i % n) - (j % n)) +
          Math.abs(Math.floor(i / n) - Math.floor(j / n)) <=
        1
      )
        lights[j] = !v;
    });
  }
  puzzles[level - 1].forEach(flip);
  if (save) {
    moves = save.moves;
    lights.splice(0, lights.length, ...[...save.lights].map((x) => x === "1"));
  }
  function render() {
    const done = lights.every(Boolean);
    $("status").textContent = (done ? "All green! · " : "") + moves + " moves";
    grid(
      n,
      (b, i) => {
        b.disabled = done;
        b.className = lights[i] ? "lit" : "";
        b.textContent = lights[i] ? "●" : "○";
        b.title = lights[i] ? "green" : "off";
      },
      (i) => {
        flip(i);
        moves++;
        if (!lights.every(Boolean))
          checkpoint("solo", {
            level,
            moves,
            lights: lights.map(Number).join(""),
          });
        else saves.finish("solo", moves);
        render();
      },
    );
    if (done) {
      output(
        `Green Light · Junction ${level} · ${moves} moves\nCan you beat it? ${link("solo" + level)}`,
      );
      $("next").hidden = false;
    }
  }
  $("next").onclick = () => solo((level % puzzles.length) + 1);
  $("reset").onclick = () => {
    saves.remove("solo");
    solo(level);
  };
  render();
}

// A transcript is the entire state. Replay before rendering, never trust a supplied board.
function replay(log) {
  if (typeof log !== "string" || !/^[0-9a-f]{0,16}$/.test(log)) throw Error();
  const board = Array(16).fill("");
  let result = "",
    line = [];
  for (const [t, c] of [...log].entries()) {
    const i = parseInt(c, 16);
    if (board[i] || result) throw Error();
    const mark = t % 2 ? "○" : "◆";
    board[i] = mark;
    for (let j = 0; j < 16; j++)
      for (const [x, y] of [
        [1, 0],
        [0, 1],
        [1, 1],
        [-1, 1],
      ]) {
        const end = (j % 4) + 2 * x,
          d = x + y * 4;
        if (
          end >= 0 &&
          end < 4 &&
          [j, j + d, j + 2 * d].every((k) => board[k] === mark)
        ) {
          result = mark + " wins!";
          line = [j, j + d, j + 2 * d];
        }
      }
  }
  return { board, line, result: result || (log.length === 16 ? "Draw" : "") };
}
function triplet(mode) {
  enter("triplet");
  show(
    `<div class=play><small>${mode}</small><h2>Triplet</h2><p>Make three in a row, including diagonals.</p><div class="triplet-players" id="tripletTurn"><span data-p="0">◆ P1</span><span data-p="1">○ P2</span></div><div id=status role=status></div><div id=grid></div><section id=send></section><div id=extra></div></div>`,
  );
}
function board(log, allowed, play) {
  const s = replay(log);
  const turnP = log.length % 2;
  const bar = $("tripletTurn");
  if (bar) {
    for (const sp of bar.children) {
      sp.className = !s.result && Number(sp.dataset.p) === turnP ? "active" : "";
    }
  }
  $("status").textContent =
    s.result ||
    (allowed
      ? `Your turn · ${turnP ? "○" : "◆"}`
      : "Waiting for your friend");
  grid(
    4,
    (b, i) => {
      b.textContent = s.board[i];
      b.className = s.board[i] === "○" ? "blue" : "red";
      if (s.line.includes(i)) b.classList.add("win-cell");
      if (s.board[i] && !s.result && i === parseInt(log.at(-1), 16))
        b.classList.add("fresh");
      b.disabled = !!(s.result || s.board[i] || !allowed);
    },
    (i) => play(log + i.toString(16)),
  );
}
const enc = new TextEncoder(),
  aad = enc.encode("ogs/triplet/t1");
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
function pack(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
function unpack(text) {
  const bytes = Uint8Array.from(
    atob(text.replaceAll("-", "+").replaceAll("_", "/")),
    (c) => c.charCodeAt(0),
  );
  if (pack(bytes) !== text) throw Error();
  return bytes;
}
async function crypt(op, key, iv, data, protocol = "t1") {
  const k = await crypto.subtle.importKey(
    "raw",
    unpack(key),
    "AES-GCM",
    false,
    [op],
  );
  return new Uint8Array(
    await crypto.subtle[op](
      {
        name: "AES-GCM",
        iv,
        additionalData: protocol === "t1" ? aad : enc.encode("ogs/table/g1"),
      },
      k,
      data,
    ),
  );
}
function mail(log = "", key = pack(random(32))) {
  const token = ++epoch;
  triplet("By message · encrypted");
  $("extra").innerHTML =
    `<label for=key>Game key · save for every turn</label><input readonly id=key><p>Send this key once through a separate trusted channel. Anyone with it can read or make moves. Use only the latest link.</p>`;
  $("key").value = key;
  keyButton();
  $("key").onclick = () => $("key").select();
  function render() {
    board(log, true, async (next) => {
      board(next, false);
      try {
        const iv = random(12),
          data = await crypt("encrypt", key, iv, enc.encode(next));
        if (token === epoch)
          output(link("t1." + pack([...iv, ...data])), "Send this turn link");
      } catch {
        if (token === epoch) {
          fail("Encryption failed. Use HTTPS or localhost.");
          render();
        }
      }
    });
  }
  render();
}
function unlock(f) {
  const generic = f.startsWith("g1.");
  const token = epoch;
  show(
    `<div class=play><small>Encrypted turn</small><h2>${generic ? "Open game" : "Triplet"}</h2><p>Ask your friend for the game key separately. Only open the latest turn.</p><label for=key>Game key</label><input id=key type=password autocomplete=off maxlength=43><button id=unlock>Open turn</button></div>`,
  );
  $("unlock").onclick = async () => {
    try {
      const key = $("key").value.trim();
      if (key.length !== 43 || f.length > (generic ? 740 : 62)) throw Error();
      const bytes = unpack(f.slice(3));
      const log = new TextDecoder().decode(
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
      if (token === epoch) mail(log, key);
    } catch {
      if (token === epoch)
        fail("Cannot open this turn. Check the key and link.");
    }
  };
}
function parseInvite(text) {
  const m =
    /^join\.([a-z]{1,16})\.([0-9a-f]{0,512})\.([a-zA-Z0-9_-]{1,15000})$/.exec(
      text.split("#").pop(),
    );
  if (!m) throw Error();
  const [, id, history, code] = m;
  if (id === "triplet") replay(history);
  else if (id === "duel") {
    if (history) throw Error();
  } else match(id, history);
  return { id, history, code };
}
function live(id, start = "", offer = "") {
  enter(id);
  const classic = id === "triplet";
  const label = id + "1" + (start ? ":" + start : "");
  const title = classic
    ? "Triplet"
    : id === "duel"
      ? "Tide Vault"
      : catalog[id][0];
  const step = id === "dice" ? 6 : 1;
  clear();
  const token = epoch;
  show(
    `<div class=play><small>Live nearby · WebRTC · Two players</small><h2>${title}</h2><p>Stay on this page. Send the invite link to a friend. They open it, tap Join game and send the answer back. Paste the answer here. Use a trusted chat: codes may reveal network addresses.</p><button id=host>Create invite</button><section id=send></section><label id=prompt for=signal>Or paste an invite</label><textarea id=signal maxlength=16000></textarea><button id=apply>Join game</button><p>No relay. If the connection fails, try By message instead.</p></div>`,
  );
  let host = false,
    duelDone = false,
    log = start;
  if (offer) {
    $("signal").value = offer;
    $("host").hidden = true;
    $("prompt").textContent =
      `Invite received${start ? " · resume after " + start.length / step + " moves" : ""}. Join only if you trust the sender.`;
    try {
      history.replaceState(null, "", location.href.split("#")[0]);
    } catch {}
  }
  function stop() {
    if (epoch !== token) return;
    const complete =
      id === "duel"
        ? duelDone
        : Boolean(log && (classic ? replay(log).result : match(id, log).done));
    clear();
    if (complete) return;
    show(
      `<h2>Connection ended</h2><p>${log && host ? "Invite your friend back from your last recorded turn. Unbanked dice reset." : log ? "Ask the host for a fresh link to continue." : "Try another invite or play by message."}</p>${host && log ? "<button id=reconnect>Reconnect from last move</button>" : ""}<button id=retry>Start new connection</button>`,
    );
    if ($("reconnect"))
      $("reconnect").onclick = () => {
        live(id, log);
        $("host").click();
      };
    $("retry").onclick = () => live(id);
  }
  function connect() {
    const peer = (pc = new RTCPeerConnection({ iceServers: [] }));
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === "disconnected")
        setTimeout(() => {
          if (peer.connectionState === "disconnected") stop();
        }, 8000);
      if (["failed", "closed"].includes(peer.connectionState)) stop();
    };
    return peer;
  }
  function listen(dc) {
    if (epoch !== token || channel || dc.label !== label) {
      dc.close();
      return;
    }
    channel = dc;
    const myTurn = () => (log.length / step) % 2 === (host ? 0 : 1);
    function validate(next, local) {
      if (
        epoch !== token ||
        typeof next !== "string" ||
        next.length !== log.length + step ||
        !next.startsWith(log) ||
        myTurn() !== local
      )
        throw Error();
      if (classic) replay(next);
      else match(id, next);
    }
    function send(next) {
      try {
        validate(next, true);
        dc.send(next);
        log = next;
        draw();
      } catch {
        stop();
      }
    }
    function draw() {
      if (classic) board(log, myTurn(), send);
      else
        root.render(
          createElement(rules[id] ? RuleTable : Table, {
            key: log,
            kind: id,
            log,
            play: myTurn() ? send : undefined,
          }),
        );
    }
    dc.onopen = () => {
      if (epoch !== token) return;
      if (id === "duel") {
        dc.onmessage = null;
        duel("live", {
          host,
          channel: dc,
          onDone: () => {
            duelDone = true;
          },
        });
        return;
      }
      if (classic) triplet("Live nearby · connected");
      else {
        panel(id, "Live nearby · connected");
        root = createRoot($("panel"));
      }
      draw();
    };
    dc.onclose = dc.onerror = stop;
    dc.onmessage = ({ data }) => {
      try {
        validate(data, false);
        log = data;
        draw();
      } catch {
        stop();
      }
    };
  }
  async function publish(peer) {
    await peer.setLocalDescription(
      await (host ? peer.createOffer() : peer.createAnswer()),
    );
    if (peer.iceGatheringState !== "complete")
      await new Promise((resolve) => {
        peer.onicegatheringstatechange = () => {
          if (peer.iceGatheringState === "complete") resolve();
        };
        setTimeout(resolve, 2500);
      });
    if (epoch !== token || !$("signal")) return;
    output(
      (host ? link(`join.${id}.${start}.`) : "") +
        pack(enc.encode(peer.localDescription.sdp)),
      host ? "Send invite" : "Send answer",
    );
    $("signal").value = "";
    if (host) {
      $("prompt").textContent = "Paste their answer";
      $("apply").textContent = "Connect";
      $("apply").disabled = false;
    } else {
      $("signal").hidden = $("prompt").hidden = $("apply").hidden = true;
    }
  }
  function busy() {
    $("host").disabled = $("apply").disabled = true;
  }
  $("host").onclick = async () => {
    busy();
    host = true;
    try {
      const peer = connect();
      listen(peer.createDataChannel(label));
      await publish(peer);
    } catch {
      stop();
    }
  };
  $("apply").onclick = async () => {
    const code = $("signal").value.trim();
    if (!code) return fail("Paste a connection code first.");
    busy();
    try {
      let payload = code;
      if (!host && code.includes(".")) {
        const invite = parseInvite(code);
        if (invite.id !== id) throw Error();
        if (invite.history !== start) {
          live(id, invite.history, invite.code);
          return;
        }
        payload = invite.code;
      }
      const sdp = new TextDecoder().decode(unpack(payload));
      if (!sdp.includes("m=application ") || /\nm=(audio|video)/.test(sdp))
        throw Error();
      const peer = host ? pc : connect();
      if (!host) peer.ondatachannel = (e) => listen(e.channel);
      await peer.setRemoteDescription({
        type: host ? "answer" : "offer",
        sdp,
      });
      if (!host) await publish(peer);
      else if (epoch === token && $("apply"))
        $("apply").textContent = "Connecting…";
    } catch {
      stop();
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
    if (id === "solo") return solo(1);
    if (id === "triplet") return localTriplet();
    if (id === "duel") return duel("local");
    if (id === "orbit" || id === "veil") return expansion(id);
    if (id === "race" || id === "dice" || rules[id]) return table(id, "", null);
    if (catalog[id]) return challenge(id, random(1)[0] + 1);
  }
  if (/^daily-20\d\d-\d\d-\d\d$/.test(f)) {
    const date = f.slice(6),
      time = Date.parse(date);
    if (
      !Number.isFinite(time) ||
      daily(time).date !== date ||
      time > Date.now()
    ) {
      shelf();
      return fail("This daily is not available.");
    }
    const d = daily(time);
    return challenge(d.id, d.seed, [], d);
  }
  if (f.startsWith("join.")) {
    try {
      const invite = parseInvite(f);
      return live(invite.id, invite.history, invite.code);
    } catch {
      shelf();
      return fail("Invalid live invitation. Ask for a new one.");
    }
  }
  if (f.startsWith("d1.")) duel("mail", { fragment: f });
  else if (f === "veil") expansion("veil");
  else if (/^orbit([1-4])?$/.test(f)) expansion("orbit", +(f.slice(5) || 1));
  else if (/^solo[1-6]$/.test(f)) solo(+f.at(-1));
  else if (/^[tg]1\./.test(f)) unlock(f);
  else if (
    /^(trail|sonar|digits|words|draft)-[1-9]\d{0,2}$/.test(f) &&
    +f.split("-")[1] <= 256
  )
    challenge(f.split("-")[0], +f.split("-")[1]);
  else shelf();
}
window.onpopstate = route;
route();
