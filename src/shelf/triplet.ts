import { crypt, enc, pack, random } from "../crypto/legacy";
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
  show,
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
  show(
    `<div class=play><small>${mode}</small><h2>Triplet</h2><p>Make three in a row, including diagonals.</p><div class="triplet-players" id="tripletTurn"><span data-p="0">◆ P1</span><span data-p="1">○ P2</span></div><div id=status role=status></div><div id=grid></div><section id=send></section><div id=extra></div></div>`,
  );
}

export function board(
  log: string,
  allowed: boolean,
  play: (next: string) => void,
) {
  const s = replay(log);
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
  $("status").textContent =
    s.result ||
    (allowed ? `Your turn · ${turnP ? "○" : "◆"}` : "Waiting for your friend");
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
    (i) => play(log + i.toString(16)),
  );
}

export function localTriplet(
  start: string,
  enter: (id: string) => void,
) {
  if (replay(start).result) throw Error();
  triplet("Pass & play", enter);
  const next = (log: string) => {
    board(log, true, next);
    if (replay(log).result) {
      saves.finish("triplet");
      rematch(() => localTriplet("", enter));
    } else {
      if (log) checkpoint("triplet", { log });
      $("status").textContent =
        `Player ${1 + (log.length % 2)} to move · ${log.length % 2 ? "○" : "◆"}`;
    }
  };
  next(start);
}

export function mail(
  log: string,
  key: string,
  enter: (id: string) => void,
) {
  const token = bumpEpoch();
  triplet("By message · encrypted", enter);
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
