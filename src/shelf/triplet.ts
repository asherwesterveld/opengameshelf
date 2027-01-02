import "./games.css";
import { crypt, enc, pack, random } from "../crypto/legacy";
import {
  advanceEnvelope,
  createMatch,
  detectInAppBrowser,
  openEnvelope,
  PassphraseRequiredError,
} from "../crypto/envelope";
import { canShare, shareTurn } from "../share";
import { mountGameShell } from "../shell/gameDom";
import { registerGameMenu } from "../shell/gameMenu";
import { playTap, playWin } from "../shell/sound";
import { hapticTap } from "../shell/storage";
import { pickTripletMove } from "./ai";
import { publishCastSnapshot } from "../cast/sender";
import {
  $,
  bumpEpoch,
  checkpoint,
  epoch,
  fail,
  grid,
  keyButton,
  link,
  output,
  rematch,
  saves,
} from "./dom";

// A transcript is the entire state. Replay before rendering, never trust a supplied board.
export function replay(log: string) {
  if (typeof log !== "string" || !/^[0-9a-f]{0,16}$/.test(log)) throw Error();
  const board = Array<string>(16).fill("");
  let result = "";
  let line: number[] = [];
  for (const [t, c] of [...log].entries()) {
    const i = parseInt(c, 16);
    if (board[i] || result) throw Error();
    const mark = t % 2 ? "○" : "◆";
    board[i] = mark;
    for (let j = 0; j < 16; j++) {
      for (const [x, y] of [
        [1, 0],
        [0, 1],
        [1, 1],
        [-1, 1],
      ]) {
        const end = (j % 4) + 2 * x;
        const d = x + y * 4;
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
  }
  return { board, line, result: result || (log.length === 16 ? "Draw" : "") };
}

export function triplet(mode: string, enter: (id: string) => void) {
  enter("triplet");
  const shell = mountGameShell({
    title: "Triplet",
    mode,
    desc: "Make three in a row, including diagonals.",
    playClass: "triplet-play",
  });
  shell.statusEl.className = "game-status-pill";

  const mainStatus = document.createElement("div");
  mainStatus.className = "game-status-main";
  const turnEl = document.createElement("div");
  turnEl.className = "triplet-players";
  turnEl.id = "tripletTurn";
  turnEl.innerHTML = `<span data-p="0">◆ P1</span><span data-p="1">○ P2</span>`;
  mainStatus.append(turnEl, shell.statusEl);
  shell.statusStrip.insertBefore(mainStatus, shell.modeEl);

  shell.body.innerHTML = `<div class="ogs-board-stage"><div id="grid"></div></div>`;
  return shell;
}

export function board(
  log: string,
  allowed: boolean,
  play: (next: string) => void,
) {
  const s = replay(log);
  publishCastSnapshot({
    kind: "triplet",
    gameId: "triplet",
    title: "Triplet",
    palette: "rust",
    log,
  });
  const turnP = log.length % 2;
  const bar = document.getElementById("tripletTurn");
  if (bar) {
    for (const sp of bar.children) {
      sp.className =
        !s.result && Number((sp as HTMLElement).dataset.p) === turnP
          ? "active"
          : "";
    }
  }
  const statusEl = $("status");
  statusEl.textContent =
    s.result ||
    (allowed ? `Your turn · ${turnP ? "○" : "◆"}` : "Waiting for friend");
  statusEl.classList.toggle("active", Boolean(s.result));
  grid(
    4,
    (b, i) => {
      b.textContent = s.board[i];
      b.className = s.board[i] === "○" ? "blue" : "red";
      if (s.line.includes(i)) b.classList.add("win-cell");
      if (s.board[i] && !s.result && i === parseInt(log.at(-1)!, 16)) {
        b.classList.add("fresh");
      }
      b.disabled = !!(s.result || s.board[i] || !allowed);
    },
    (i) => {
      playTap();
      hapticTap();
      play(log + i.toString(16));
    },
  );
}

function setTripletBar(actions: HTMLElement[]) {
  const bar = document.getElementById("gameActionBar");
  if (!bar) return;
  bar.replaceChildren(...actions);
  bar.hidden = actions.length === 0;
}

function makeTripletNewButton(label: string, onClick: () => void) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "alt";
  btn.textContent = label;
  btn.onclick = () => {
    playTap();
    hapticTap();
    onClick();
  };
  return btn;
}

function makeTripletShareButton(getText: () => string) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "alt";
  btn.textContent = "Share";
  btn.onclick = () => {
    playTap();
    hapticTap();
    const text = getText();
    if (canShare()) {
      void shareTurn("Triplet · Open Game Shelf", text, link("triplet"));
      return;
    }
    navigator.clipboard
      ?.writeText(`${text}\n${link("triplet")}`)
      .then(() => {
        btn.textContent = "Copied";
        window.setTimeout(() => {
          if (btn.isConnected) btn.textContent = "Share";
        }, 1500);
      })
      .catch(() => {
        fail("Copy manually: " + link("triplet"));
      });
  };
  return btn;
}

export function localTriplet(
  start: string,
  enter: (id: string) => void,
  opts?: { vsAi?: boolean },
) {
  if (replay(start).result) throw Error();
  const vsAi = Boolean(opts?.vsAi);
  const token = bumpEpoch();
  const restart = () => {
    saves.remove("triplet");
    localTriplet("", enter, opts);
  };
  triplet(vsAi ? "Solo · vs Bot" : "Pass & play", enter);
  const turnBar = document.getElementById("tripletTurn");
  if (turnBar && vsAi) {
    turnBar.innerHTML = `<span data-p="0">◆ You</span><span data-p="1">○ Bot</span>`;
  }
  registerGameMenu({ onNewGame: restart });
  const newBtn = makeTripletNewButton("New game", restart);
  setTripletBar([newBtn]);

  const next = (log: string) => {
    if (token !== epoch) return;
    const res = replay(log).result;
    const isBotTurn = vsAi && !res && log.length % 2 === 1;
    board(log, !isBotTurn, next);
    if (res) {
      playWin();
      saves.finish("triplet");
      const shareBtn = makeTripletShareButton(() => `Triplet · ${res}`);
      setTripletBar([shareBtn]);
      rematch(() => localTriplet("", enter, opts));
    } else {
      if (log) {
        if (vsAi) saves.save("triplet", { log, vsAi: true });
        else checkpoint("triplet", { log });
      }
      if (isBotTurn) {
        $("status").textContent = "Bot thinking… · ○";
        window.setTimeout(() => {
          if (token !== epoch) return;
          const move = pickTripletMove(log);
          playTap();
          next(log + move.toString(16));
        }, 280);
      } else {
        $("status").textContent = vsAi
          ? "Your turn · ◆"
          : `P${1 + (log.length % 2)} to move · ${log.length % 2 ? "○" : "◆"}`;
      }
    }
  };
  next(start);
}

export function soloTriplet(start: string, enter: (id: string) => void) {
  localTriplet(start, enter, { vsAi: true });
}

export function mail(
  log: string,
  key: string,
  enter: (id: string) => void,
) {
  const token = bumpEpoch();
  triplet("By message · encrypted", enter);
  registerGameMenu({ onNewGame: () => localTriplet("", enter) });
  setTripletBar([
    makeTripletNewButton("New game", () => localTriplet("", enter)),
  ]);

  $("extra").innerHTML =
    `<label for=key>Game key · save for every turn</label><input readonly id=key><p>Send this key once through a separate trusted channel. Anyone with it can read or make moves. Use only the latest link.</p>`;
  $<HTMLInputElement>("key").value = key;
  keyButton();
  $("key").onclick = () => $<HTMLInputElement>("key").select();
  const render = () => {
    board(log, true, async (next) => {
      board(next, false, () => {});
      try {
        const iv = random(12);
        const data = await crypt("encrypt", key, iv, enc.encode(next));
        if (token === epoch) {
          output(link("t1." + pack([...iv, ...data])), "Send this turn link");
        }
      } catch {
        if (token === epoch) {
          fail("Encryption failed. Use HTTPS or localhost.");
          render();
        }
      }
    });
  };
  render();
}

export function mailV2(
  fragment: string | undefined,
  enter: (id: string) => void,
  passphraseOverride?: string,
) {
  const token = bumpEpoch();
  const restart = () => mailV2(undefined, enter);
  triplet("By message · v2 encrypted", enter);
  registerGameMenu({ onNewGame: restart });
  setTripletBar([makeTripletNewButton("New game", restart)]);

  if (detectInAppBrowser()) {
    $("extra").innerHTML =
      `<div class="salvo-banner" role="alert">In-app browser detected. Open this link in Safari or Chrome so your match keys stay saved.</div>`;
  } else {
    $("extra").innerHTML =
      `<p>No manual key sharing needed. Send each new link back and forth in chat.</p>`;
  }

  if (!fragment) {
    $("send").innerHTML =
      `<p class="mail-hint">By message: play your first turn below to generate an encrypted invite link to send.</p>`;
    board("", true, async (next) => {
      board(next, false, () => {});
      try {
        const created = await createMatch("triplet", { log: next }, {});
        if (token === epoch) {
          output(link(created.fragment), "Send this v2 turn link");
        }
      } catch (err) {
        if (token === epoch) {
          fail(
            err instanceof Error && err.message
              ? `Could not encrypt move: ${err.message}`
              : "Encryption failed. Use HTTPS or localhost.",
          );
        }
      }
    });
    return;
  }

  $("status").textContent = "Opening encrypted turn…";
  openEnvelope<{ log: string }>(fragment, passphraseOverride)
    .then((opened) => {
      if (token !== epoch) return;
      const log = opened.publicState.log;
      const state = replay(log);
      if (state.result) {
        board(log, false, () => {});
        setTripletBar([]);
        rematch(restart);
        return;
      }
      $("send").innerHTML =
        `<p class="mail-hint">By message: play your turn below to generate the encrypted reply link.</p>`;
      board(log, true, async (next) => {
        board(next, false, () => {});
        try {
          const { fragment: nextFrag } = await advanceEnvelope(
            opened.gameId,
            { log: next },
            {},
          );
          if (token === epoch) {
            const done = Boolean(replay(next).result);
            if (done) playWin();
            output(
              link(nextFrag),
              done ? "Share final result" : "Send this turn link",
            );
          }
        } catch (err) {
          if (token === epoch) {
            fail(
              err instanceof Error && err.message
                ? `Could not encrypt move: ${err.message}`
                : "Could not encrypt move. Check browser storage.",
            );
          }
        }
      });
    })
    .catch((err) => {
      if (token !== epoch) return;
      if (err instanceof PassphraseRequiredError) {
        $("status").textContent = "Unlock match";
        $("send").innerHTML =
          `<form id="passUnlockForm" class="turn-card group-list" style="margin-top:8px"><label class="turn-field" for="passUnlockInput"><span>Sync passphrase required</span><input id="passUnlockInput" type="password" placeholder="Enter sync passphrase" autocomplete="off"></label><div class="turn-actions"><button type="submit">Unlock match</button></div></form>`;
        fail(err.message);
        $<HTMLFormElement>("passUnlockForm").onsubmit = (e) => {
          e.preventDefault();
          const pass = $<HTMLInputElement>("passUnlockInput").value;
          mailV2(fragment, enter, pass);
        };
        return;
      }
      fail(
        err instanceof Error
          ? err.message
          : "Cannot open this turn. Check the link and browser.",
      );
    });
}
