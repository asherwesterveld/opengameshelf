import "./games.css";
import { picker, puzzles } from "../paperData";
import { sonar, trail, draft, hints } from "../engine/games";
import { daily, record } from "../engine/play";
import { WORDS } from "../engine/words";
import { canShare, shareTurn } from "../share";
import { mountGameShell } from "../shell/gameDom";
import { registerGameMenu } from "../shell/gameMenu";
import { playTap, playWin } from "../shell/sound";
import { hapticTap } from "../shell/storage";
import { $, checkpoint, fail, grid, link, output, saves } from "./dom";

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

function shareOrCopyText(btn: HTMLButtonElement, getText: () => string) {
  const text = getText().trim();
  if (!text) return;
  if (canShare()) {
    const lines = text.split("\n");
    const lastLine = lines[lines.length - 1];
    if (/^https?:\/\//.test(text) && !text.includes("\n")) {
      void shareTurn(document.title, "", text);
      return;
    }
    if (/^https?:\/\//.test(lastLine)) {
      lines.pop();
      void shareTurn(document.title, lines.join("\n"), lastLine);
      return;
    }
    void shareTurn(document.title, text, "");
    return;
  }
  navigator.clipboard
    ?.writeText(text)
    .then(() => {
      btn.textContent = "Copied";
      window.setTimeout(() => {
        if (btn.isConnected) btn.textContent = "Share";
      }, 1500);
    })
    .catch(() => {
      const out = document.getElementById("out") as HTMLTextAreaElement | null;
      out?.select();
      fail("Copy the selected text manually.");
    });
}

function makeShareActionButton(getText: () => string): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "alt";
  btn.textContent = "Share";
  btn.onclick = () => {
    playTap();
    hapticTap();
    shareOrCopyText(btn, getText);
  };
  return btn;
}

export function solo(
  level: number,
  save: { moves: number; lights: string } | undefined,
  enter: (id: string, seed?: number) => void,
) {
  enter("solo");
  registerGameMenu({
    onNewGame: () => {
      saves.remove("solo");
      solo(level, undefined, enter);
    },
  });

  const shell = mountGameShell({
    title: "Green Light",
    mode: `Solo · Junction ${level} of ${puzzles.length}`,
    desc: "Turn every light green. Tap a tile to flip it and its neighbors above, below, left and right.",
    playClass: "solo-play",
  });
  shell.statusEl.className = "game-status-pill";

  const pickerMarkup = `<nav class="junction-picker" aria-label="Junctions">${puzzles
    .map(
      (_, idx) =>
        `<button type="button" class="junction-btn${idx + 1 === level ? " active" : ""}" data-level="${idx + 1}" aria-current="${idx + 1 === level ? "true" : "false"}">${idx + 1}</button>`,
    )
    .join("")}</nav>`;

  shell.body.innerHTML = `${pickerMarkup}<div class="ogs-board-stage"><div id="grid"></div></div>`;

  for (const btn of shell.body.querySelectorAll<HTMLButtonElement>(
    ".junction-btn",
  )) {
    btn.onclick = () => {
      playTap();
      hapticTap();
      solo(Number(btn.dataset.level), undefined, enter);
    };
  }

  const resetBtn = document.createElement("button");
  resetBtn.id = "reset";
  resetBtn.type = "button";
  resetBtn.className = "alt";
  resetBtn.textContent = "Restart";
  resetBtn.onclick = () => {
    playTap();
    hapticTap();
    saves.remove("solo");
    solo(level, undefined, enter);
  };

  let latestShareText = "";
  const shareBtn = makeShareActionButton(() => latestShareText);
  shareBtn.id = "soloShare";

  const nextBtn = document.createElement("button");
  nextBtn.id = "next";
  nextBtn.type = "button";
  nextBtn.className = "cta-primary";
  nextBtn.textContent = "Next junction →";
  nextBtn.onclick = () => {
    playTap();
    hapticTap();
    solo((level % puzzles.length) + 1, undefined, enter);
  };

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
    shell.statusEl.textContent =
      (done ? "All green! · " : "") + moves + " moves";
    shell.statusEl.classList.toggle("active", done);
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
        hapticTap();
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
      latestShareText = `Green Light · Junction ${level} · ${moves} moves\nCan you beat it? ${link("solo" + level)}`;
      output(latestShareText);
      shell.setActions([resetBtn, shareBtn, nextBtn]);
    } else {
      shell.setActions([resetBtn]);
    }
  }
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
  const restartChallenge = () =>
    edition
      ? challenge(id, seed, [], edition, deps)
      : challenge(id, (seed % 256) + 1, [], undefined, deps);
  registerGameMenu({
    onNewGame: restartChallenge,
  });

  function remember(action: number | string) {
    actions.push(action);
    if (!edition) checkpoint(id, { actions, seed });
  }

  const mode = edition
    ? `Daily · ${edition.date} UTC`
    : "Solo · Challenge " + seed;
  const title = deps.catalog[id]?.[0] || id;
  const desc = deps.catalog[id]?.[1] || "";
  const isClue = id === "digits" || id === "words";
  const shell = mountGameShell({
    title,
    mode,
    desc,
    playClass: isClue
      ? `challenge-play clue-play challenge-${id}`
      : `challenge-play challenge-${id}`,
  });
  shell.statusEl.className = "game-status-pill active";

  const againBtn = document.createElement("button");
  againBtn.id = "again";
  againBtn.type = "button";
  againBtn.className = "alt";
  againBtn.textContent = edition ? "Replay daily" : "New challenge";
  againBtn.onclick = () => {
    playTap();
    hapticTap();
    restartChallenge();
  };

  let latestShareText = "";
  const shareBtn = makeShareActionButton(() => latestShareText);

  if (!isClue) {
    shell.setActions([againBtn]);
  }

  const pick = picker(seed);
  const pool = Array.from({ length: 25 }, (_, i) => i);
  function sample(n: number) {
    return Array.from(
      { length: n },
      () => pool.splice(pick(pool.length), 1)[0],
    );
  }
  const status = (s: string) => {
    shell.setStatus(s);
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
      latestShareText = `${title} · ${edition.date} UTC · ${s}${tail}\n${link("daily-" + edition.date)}`;
      output(latestShareText);
    } else {
      saves.finish(id);
      status(s);
      latestShareText = `${title} · ${s}\n${link(id + "-" + seed)}`;
      output(latestShareText);
    }
    againBtn.className = "cta-primary";
    againBtn.textContent = edition ? "Replay daily" : "New challenge";
    againBtn.removeAttribute("aria-label");
    againBtn.removeAttribute("title");
    shell.setActions([shareBtn, againBtn]);
  }

  if (id === "sonar") {
    const game = sonar(sample(3));
    (actions as number[]).forEach((i) => game.fire(i));
    if (game.won()) throw Error();
    const pipsEl = document.createElement("span");
    pipsEl.className = "sonar-pips";
    shell.statusStrip.insertBefore(pipsEl, shell.modeEl);
    shell.body.innerHTML = `<div class="ogs-board-stage"><div id="grid" class="compact"></div></div>`;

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
      pipsEl.setAttribute("aria-label", `${found} of 3 vessels found`);
      pipsEl.innerHTML = Array.from(
        { length: 3 },
        (_, k) => `<i class="${k < found ? "hit" : ""}">${k < found ? "◆" : "◇"}</i>`,
      ).join("");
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
          hapticTap();
          if (game.won()) {
            playWin();
          } else {
            playTap();
            remember(i);
          }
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
    shell.body.innerHTML = `<div class="trail-edge">START ↑ · top row</div><div class="ogs-board-stage"><div id="grid" class="compact"></div></div><div class="trail-edge goal">GOAL ↓ · bottom row</div>`;
    const render = () => {
      status(
        game.path.length
          ? `Steps: ${game.path.length}`
          : "Steps: 0 · Start top row",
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
          hapticTap();
          if (game.end === "Across!") {
            playWin();
          } else {
            playTap();
            if (!game.end) remember(i);
          }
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
    shell.body.innerHTML = `<div class="draft-hud"></div><div class="draft-stage"><div id="grid" class="cards"></div></div>`;
    const hud = shell.body.querySelector<HTMLElement>(".draft-hud")!;
    const stage = shell.body.querySelector<HTMLElement>(".draft-stage")!;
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
      status(`${game.score} pts · Hand ${round}/5 ${last}`);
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
          hapticTap();
          if (sum) {
            handScores.push(
              sum === 12 ? 10 : sum < 12 ? Math.max(0, sum - 5) : 0,
            );
            runningSum = 0;
            pickInHand = 0;
          }
          if (game.done()) {
            playWin();
            renderHud();
            $("grid").replaceChildren();
            const card = document.createElement("div");
            card.className = "draft-complete-card";
            card.innerHTML = `<strong>${game.score} / 50</strong><span>All 5 hands scored</span>`;
            stage.append(card);
            return finish(game.score + " / 50 points");
          }
          playTap();
          remember(i);
          if (sum) round++;
          render(sum ? "· Last " + sum : "");
        },
      );
      $("grid").className = "cards";
      $("grid").style.gridTemplateColumns = "repeat(4, minmax(0, 1fr))";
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

    const legend = document.createElement("div");
    legend.className = "clue-legend";
    legend.setAttribute("aria-hidden", "true");
    legend.innerHTML = `<span class="exact">✓ exact</span><span class="up">↑ ${word ? "later" : "higher"}</span><span class="down">↓ ${word ? "earlier" : "lower"}</span>`;
    shell.statusStrip.insertBefore(legend, shell.modeEl);

    shell.body.innerHTML = `<div class="clue-board" id="clueBoard"><ol id="history" class="clue-history"></ol><div id="slots" class="clue-slots" aria-hidden="true"></div></div>`;

    const form = document.createElement("form");
    form.id = "form";
    form.className = "clue-bar-form";
    form.innerHTML = `<input required maxlength="4" minlength="4" id="guess" aria-label="${word ? "Four letters" : "Four digits"}" placeholder="${word ? "WORD" : "0000"}" autocomplete="off" inputmode="${word ? "text" : "numeric"}" pattern="${word ? "[A-Za-z]" : "[0-9]"}{4}"><button id="check" type="submit" class="cta-primary">Check</button>`;

    againBtn.className = "alt clue-again-compact";
    againBtn.textContent = "↻";
    againBtn.setAttribute(
      "aria-label",
      edition ? "Replay daily" : "New challenge",
    );
    againBtn.title = edition ? "Replay daily" : "New challenge";
    shell.setActions([form, againBtn]);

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
      const boardEl = document.getElementById("clueBoard");
      const used = $("history").children.length;
      if (boardEl) {
        boardEl.style.setProperty("--clue-used", String(used));
        boardEl.style.setProperty("--clue-left", String(left));
      }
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
    form.onsubmit = (e) => {
      e.preventDefault();
      const input = $<HTMLInputElement>("guess");
      const guess = input.value.toUpperCase();
      appendRow(guess);
      left--;
      renderSlots();
      hapticTap();
      if (guess === answer || !left) {
        if (guess === answer) playWin();
        else playTap();
        form.remove();
        finish(
          guess === answer
            ? "Solved in " + $("history").children.length
            : "Out of guesses",
        );
        if (guess !== answer) status("Answer: " + answer);
      } else {
        playTap();
        status(left + " guesses left");
        remember(guess);
        input.select();
      }
    };
  }
}
