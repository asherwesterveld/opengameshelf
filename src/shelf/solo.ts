import { picker, puzzles } from "../paperData";
import { sonar, trail, draft, hints } from "../engine/games";
import { daily, record } from "../engine/play";
import { WORDS } from "../engine/words";
import { playTap, playWin } from "../shell/sound";
import { $, checkpoint, fail, grid, link, output, saves, show } from "./dom";

export const streakKey = "ogs:daily:v1";

export type Streak = { day: number; streak: number; best: number };

export function streak(): Streak | null {
  try {
    const v = JSON.parse(localStorage.getItem(streakKey) || "null");
    if (
      v &&
      [v.day, v.streak, v.best].every(Number.isSafeInteger) &&
      v.streak > 0 &&
      v.best >= v.streak
    ) {
      return v as Streak;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function solo(
  level: number,
  save: { moves: number; lights: string } | undefined,
  enter: (id: string, seed?: number) => void,
) {
  enter("solo");
  const pickerMarkup = `<nav class="junction-picker" aria-label="Junctions">${puzzles
    .map(
      (_, idx) =>
        `<button type="button" class="junction-btn${idx + 1 === level ? " active" : ""}" data-level="${idx + 1}" aria-current="${idx + 1 === level ? "true" : "false"}">${idx + 1}</button>`,
    )
    .join("")}</nav>`;
  show(
    `<div class=play><small>Solo / Junction ${level} of ${puzzles.length}</small><h2>Green Light</h2><p>Turn every light green. Tap a tile to flip it and its neighbors above, below, left and right.</p><div class="game-status-strip"><span id=status role=status></span><button id=reset class=alt style="min-height:32px;padding:4px 10px;font-size:13px">Restart</button></div><div class="game-play-area">${pickerMarkup}<div id=grid></div><section id=send></section></div><div class="game-action-bar" id="soloActionBar" hidden><button id=next class="cta-primary">Next junction →</button></div></div>`,
  );
  for (const btn of document.querySelectorAll<HTMLButtonElement>(".junction-btn")) {
    btn.onclick = () => solo(Number(btn.dataset.level), undefined, enter);
  }
  const n = level < 4 ? 3 : 4;
  const lights = Array<boolean>(n * n).fill(true);
  let moves = 0;
  function flip(i: number) {
    lights.forEach((v, j) => {
      if (
        Math.abs((i % n) - (j % n)) +
          Math.abs(Math.floor(i / n) - Math.floor(j / n)) <=
        1
      ) {
        lights[j] = !v;
      }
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
        if (!lights.every(Boolean)) {
          playTap();
          checkpoint("solo", {
            level,
            moves,
            lights: lights.map(Number).join(""),
          });
        } else {
          playWin();
          saves.finish("solo", moves);
        }
        render();
      },
    );
    if (done) {
      output(
        `Green Light · Junction ${level} · ${moves} moves\nCan you beat it? ${link("solo" + level)}`,
      );
      const bar = document.getElementById("soloActionBar");
      if (bar) bar.hidden = false;
    }
  }
  $("next").onclick = () => solo((level % puzzles.length) + 1, undefined, enter);
  $("reset").onclick = () => {
    saves.remove("solo");
    solo(level, undefined, enter);
  };
  render();
}

export type DailyEdition = ReturnType<typeof daily>;

export function challenge(
  id: string,
  seed: number,
  actions: (number | string)[] = [],
  edition: DailyEdition | undefined,
  deps: {
    catalog: Record<string, [string, string, string]>;
    panel: (id: string, mode: string) => void;
    enter: (id: string, seed?: number) => void;
  },
) {
  deps.enter(id, seed);
  function remember(action: number | string) {
    actions.push(action);
    if (!edition) checkpoint(id, { actions, seed });
  }
  deps.panel(
    id,
    edition ? `Daily · ${edition.date} UTC` : "Solo · Challenge " + seed,
  );
  $("panel").innerHTML =
    "<div id=status role=status></div><div id=grid class=compact></div>";
  $("extra").innerHTML = "<button id=again class=alt>New challenge</button>";
  if (edition) $("again").textContent = "Replay daily";
  $("again").onclick = () =>
    edition
      ? challenge(id, seed, [], edition, deps)
      : challenge(id, (seed % 256) + 1, [], undefined, deps);
  const pick = picker(seed);
  const pool = Array.from({ length: 25 }, (_, i) => i);
  function sample(n: number) {
    return Array.from(
      { length: n },
      () => pool.splice(pick(pool.length), 1)[0],
    );
  }
  const status = (s: string) => {
    $("status").textContent = s;
  };
  function finish(s: string) {
    if (edition) {
      status(s);
      let tail = "";
      if (edition.day === daily().day) {
        try {
          const next = record(streak(), edition.day);
          localStorage.setItem(streakKey, JSON.stringify(next));
          tail = ` · ${next.streak} day streak`;
        } catch {
          fail("Streak not saved on this device.");
        }
      }
      return output(
        `${deps.catalog[id][0]} · ${edition.date} UTC · ${s}${tail}\n${link("daily-" + edition.date)}`,
      );
    }
    saves.finish(id);
    status(s);
    output(`${deps.catalog[id][0]} · ${s}\n${link(id + "-" + seed)}`);
  }
  if (id === "sonar") {
    const game = sonar(sample(3));
    (actions as number[]).forEach((i) => game.fire(i));
    if (game.won()) throw Error();
    const shipsBar = document.createElement("div");
    shipsBar.className = "sonar-hud";
    $("panel").prepend(shipsBar);
    const clearCrosshair = () => {
      for (const btn of $("grid").querySelectorAll(".crosshair")) {
        btn.classList.remove("crosshair");
      }
    };
    const setCrosshair = (idx: number) => {
      clearCrosshair();
      const r = Math.floor(idx / 5);
      const c = idx % 5;
      const btns = $("grid").children;
      for (let j = 0; j < btns.length; j++) {
        if (Math.floor(j / 5) === r || j % 5 === c) {
          btns[j].classList.add("crosshair");
        }
      }
    };
    $("grid").onmouseleave = clearCrosshair;
    const render = () => {
      const count = game.shots.size;
      const found = [...game.shots.values()].filter((v) => v === 9).length;
      status(`${found}/3 found · ${count} scans`);
      shipsBar.innerHTML = `<span class="sonar-pips" aria-label="${found} of 3 vessels found">${Array.from({ length: 3 }, (_, k) => `<i class="${k < found ? "hit" : ""}">${k < found ? "◆" : "◇"}</i>`).join("")}</span><span class="sonar-scans">${count} scans</span>`;
      grid(
        5,
        (b, i) => {
          const v = game.shots.get(i);
          b.textContent = v === 9 ? "◆" : String(v ?? "·");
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
    };
    render();
  }
  if (id === "trail") {
    const corridor = pick(5);
    const mines = sample(25)
      .filter((i) => i >= 5 && i < 20 && i % 5 !== corridor)
      .slice(0, 5);
    const game = trail(mines);
    (actions as number[]).forEach((i) => game.step(i));
    if (game.end) throw Error();
    const startEdge = document.createElement("div");
    startEdge.className = "trail-edge";
    startEdge.textContent = "START ↑ · top row";
    const goalEdge = document.createElement("div");
    goalEdge.className = "trail-edge goal";
    goalEdge.textContent = "GOAL ↓ · bottom row";
    $("grid").before(startEdge);
    $("grid").after(goalEdge);
    const render = () => {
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
                : String(clue)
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
    };
    render();
  }
  if (id === "draft") {
    const deck = Array.from({ length: 20 }, () => 1 + pick(6));
    const game = draft(deck);
    const handScores: number[] = [];
    let runningSum = 0;
    let pickInHand = 0;
    (actions as number[]).forEach((i) => {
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
    const renderHud = () => {
      const preview =
        runningSum === 12
          ? "10 pts!"
          : runningSum > 12
            ? "Bust (0)"
            : runningSum >= 6
              ? `${runningSum - 5} pts if stopped`
              : `Need ${12 - runningSum} for 12`;
      hud.innerHTML = `<div class="draft-sum"><strong>Hand sum: ${runningSum} / 12</strong><span>${pickInHand}/3 cards · ${preview}</span></div><div class="draft-rounds" aria-label="Hand scores">${Array.from({ length: 5 }, (_, k) => `<span class="${k < handScores.length ? "done" : k === handScores.length ? "current" : ""}"><small>H${k + 1}</small><b>${k < handScores.length ? handScores[k] : "–"}</b></span>`).join("")}</div>`;
    };
    const render = (last = "") => {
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
    };
    render();
  }
  if (id === "digits" || id === "words") {
    const word = id === "words";
    const answer = word
      ? WORDS[pick(WORDS.length)]
      : Array.from({ length: 4 }, () => pick(10)).join("");
    const maxTries = word ? 8 : 6;
    let left = maxTries;
    status(left + " guesses left");
    $("grid").outerHTML =
      `<div class="clue-legend" aria-hidden="true"><span class="exact">✓ exact</span><span class="up">↑ ${word ? "later" : "higher"}</span><span class="down">↓ ${word ? "earlier" : "lower"}</span></div><ol id=history class="clue-history"></ol><div id="slots" class="clue-slots" aria-hidden="true"></div><form id=form class="clue-form"><label for=guess>${word ? "Four letters" : "Four digits"}</label><div class="clue-input-row"><input required maxlength=4 minlength=4 id=guess autocomplete=off inputmode=${word ? "text" : "numeric"} pattern="${word ? "[A-Za-z]" : "[0-9]"}{4}"><button id=check>Check</button></div></form>`;
    const appendRow = (guess: string) => {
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
    };
    const renderSlots = () => {
      const el = document.getElementById("slots");
      if (!el) return;
      el.replaceChildren();
      for (let i = 0; i < left; i++) {
        const row = document.createElement("div");
        row.className = "clue-row empty";
        row.innerHTML = "<span></span><span></span><span></span><span></span>";
        el.append(row);
      }
    };
    if (actions.length >= left || (actions as string[]).includes(answer)) {
      throw Error();
    }
    for (const guess of actions as string[]) {
      appendRow(guess);
      left--;
    }
    renderSlots();
    status(left + " guesses left");
    $<HTMLFormElement>("form").onsubmit = (e) => {
      e.preventDefault();
      const input = $<HTMLInputElement>("guess");
      const guess = input.value.toUpperCase();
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
        input.select();
      }
    };
  }
}
