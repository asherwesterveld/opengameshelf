import { play as match, rules } from "./engine/play";
import { getGame } from "./games/registry";
import { validFleet, fleetDestroyed, type Fleet } from "./duel/salvo";
import { ORBITS, checkOrbit } from "./expansion/orbit";
import { GATES, LANES } from "./expansion/veil";
import { generateSudoku, decodeValues, isSolved as isSudokuSolved } from "./games/sudoku/engine";
import { applyLog } from "./games/connect4/engine";
import { validChessMoves, replayChess } from "./games/chess/engine";
import { validCornerstoneMoves, replayCornerstone } from "./games/cornerstone/engine";
import {
  deserializeNonogramGrid,
  generateNonogram,
  isNonogramSolved,
} from "./games/nonogram/engine";
import { deserializeSpider } from "./games/spider/engine";
import { generateFlow, isFlowWon, restoreFlow } from "./games/flow/engine";
type StoragePort = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const prefix = "ogs:local:v1:";
function int(n: unknown, min: number, max: number): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;
}
function exact(o: object, fields: string) {
  return Object.keys(o).sort().join(" ") === fields;
}
function hasOptionalTrueVsAi(v: Record<string, unknown>, baseFields: string) {
  if (exact(v, baseFields)) return true;
  const withVsAi = [...baseFields.split(" "), "vsAi"].sort().join(" ");
  return exact(v, withVsAi) && v.vsAi === true;
}
function hasOptionalBoolVsAi(v: Record<string, unknown>, baseFields: string) {
  if (exact(v, baseFields)) return true;
  const withVsAi = [...baseFields.split(" "), "vsAi"].sort().join(" ");
  return exact(v, withVsAi) && typeof v.vsAi === "boolean";
}

const solvable4x4 = (() => {
  const boards = new Set([0xffff]); // All lights on.
  // Each tile flips itself and its orthogonal neighbors. Flips commute and
  // cancel in pairs, so consider each tile pressed either once or not at all.
  for (let tile = 0; tile < 16; tile++) {
    let mask = 0;
    for (let cell = 0; cell < 16; cell++) {
      if (
        Math.abs((tile % 4) - (cell % 4)) +
          Math.abs(Math.floor(tile / 4) - Math.floor(cell / 4)) <=
        1
      )
        mask |= 1 << (15 - cell);
    }
    for (const board of [...boards]) boards.add(board ^ mask);
  }
  return boards;
})();

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256Base64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes, 0);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(off + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);

  return btoa(String.fromCharCode(...out))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function duelDigest(id: string, index: number, secret: string): string {
  return sha256Base64Url(JSON.stringify(["d1", id, index, secret]));
}

function validVeilSignal(sig: unknown): sig is { gate: number; lane: number } {
  if (!sig || typeof sig !== "object" || Array.isArray(sig)) return false;
  const s = sig as Record<string, unknown>;
  return (
    exact(s, "gate lane") &&
    GATES.includes(s.gate as 0 | 1 | 2 | 3) &&
    LANES.includes(s.lane as 0 | 1 | 2)
  );
}

function validVeilRoute(route: unknown): route is number[] {
  return (
    Array.isArray(route) &&
    route.length === 4 &&
    route.every(
      (lane, i) =>
        LANES.includes(lane as 0 | 1 | 2) &&
        (i === 0 || Math.abs((lane as number) - (route[i - 1] as number)) <= 1),
    )
  );
}

function valid(id: string, raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !getGame(id)?.resumable)
    return false;
  const v = raw as Record<string, unknown>;
  if (Object.hasOwn(rules, id))
    return (
      hasOptionalTrueVsAi(v, "log seats") &&
      v.seats === 2 &&
      typeof v.log === "string" &&
      v.log.length > 0 &&
      !match(id, v.log).done
    );
  switch (id) {
    case "race":
    case "dice": {
      if (
        !int(v.seats, 2, 4) ||
        typeof v.log !== "string" ||
        match(id, v.log, v.seats).done
      )
        return false;
      if (!v.hand)
        return hasOptionalTrueVsAi(v, "log seats") && v.log.length > 0;
      if (
        id !== "dice" ||
        typeof v.hand !== "object" ||
        v.hand === null ||
        Array.isArray(v.hand) ||
        !hasOptionalTrueVsAi(v, "hand log seats") ||
        !exact(v.hand, "dice held rolls")
      )
        return false;
      const hand = v.hand as Record<string, unknown>;
      return (
        int(hand.rolls, 1, 3) &&
        Array.isArray(hand.dice) &&
        hand.dice.length === 5 &&
        hand.dice.every((n) => int(n, 1, 6)) &&
        Array.isArray(hand.held) &&
        hand.held.length === 5 &&
        hand.held.every((x) => typeof x === "boolean")
      );
    }
    case "solo":
      return (
        exact(v, "level lights moves") &&
        int(v.moves, 1, 1e8) &&
        int(v.level, 1, 6) &&
        typeof v.lights === "string" &&
        v.lights.length === (v.level < 4 ? 9 : 16) &&
        /^[01]+$/.test(v.lights) &&
        v.lights.includes("0") &&
        (v.level < 4 || solvable4x4.has(Number.parseInt(v.lights, 2)))
      );
    case "triplet":
      return (
        hasOptionalTrueVsAi(v, "log") &&
        typeof v.log === "string" &&
        /^[0-9a-f]{1,15}$/.test(v.log)
      );
    case "trail":
    case "sonar":
    case "draft":
    case "words":
    case "digits": {
      if (
        !exact(v, "actions seed") ||
        !int(v.seed, 1, 256) ||
        !Array.isArray(v.actions) ||
        !int(v.actions.length, 1, 4096)
      )
        return false;
      return v.actions.every((x) =>
        id === "words" || id === "digits"
          ? typeof x === "string" &&
            (id === "words" ? /^[A-Z]{4}$/ : /^\d{4}$/).test(x)
          : int(x, 0, id === "draft" ? 3 : 24),
      );
    }
    case "duel": {
      if (
        !exact(v, "log mode secrets") ||
        (v.mode !== "local" && v.mode !== "solo") ||
        !v.log ||
        typeof v.log !== "object" ||
        Array.isArray(v.log)
      )
        return false;
      const log = v.log as Record<string, unknown>;
      if (
        !exact(log, "id m") ||
        typeof log.id !== "string" ||
        !/^[A-Za-z0-9_-]{22}$/.test(log.id) ||
        !Array.isArray(log.m) ||
        log.m.length < 1 ||
        log.m.length >= 12
      )
        return false;
      const coins = [6, 6];
      const entries = log.m as string[];
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        if (typeof entry !== "string") return false;
        if (i % 4 < 2) {
          if (!/^[A-Za-z0-9_-]{43}$/.test(entry)) return false;
        } else {
          if (!/^[0-4][A-Za-z0-9_-]{22}$/.test(entry)) return false;
          const bid = Number(entry[0]);
          if (bid > coins[i % 2]) return false;
          if (duelDigest(log.id, i - 2, entry) !== entries[i - 2]) {
            return false;
          }
          coins[i % 2] -= bid;
        }
      }
      if (!Array.isArray(v.secrets) || v.secrets.length > 2) return false;
      if (
        !v.secrets.every(
          (s) =>
            s === undefined ||
            s === null ||
            (typeof s === "string" && /^[0-4][A-Za-z0-9_-]{22}$/.test(s)),
        )
      ) {
        return false;
      }
      const roundBase = Math.floor((entries.length - 1) / 4) * 4;
      for (const seat of [0, 1] as const) {
        const commitIdx = roundBase + seat;
        const openIdx = roundBase + 2 + seat;
        const needsSecret =
          commitIdx < entries.length && openIdx >= entries.length;
        const secret = v.secrets[seat];
        if (needsSecret) {
          if (typeof secret !== "string") return false;
          const bid = Number(secret[0]);
          if (bid > coins[seat]) return false;
          if (duelDigest(log.id, commitIdx, secret) !== entries[commitIdx]) {
            return false;
          }
        } else if (secret !== undefined && secret !== null) {
          return false;
        }
      }
      return true;
    }
    case "salvo": {
      if (
        !exact(v, "fleets mode shotsBy turn") ||
        (v.mode !== "local" && v.mode !== "solo") ||
        (v.turn !== 0 && v.turn !== 1) ||
        !Array.isArray(v.fleets) ||
        v.fleets.length !== 2 ||
        !Array.isArray(v.shotsBy) ||
        v.shotsBy.length !== 2
      )
        return false;
      if (
        !Array.isArray(v.fleets[0]) ||
        !Array.isArray(v.fleets[1]) ||
        !validFleet(v.fleets[0] as Fleet) ||
        !validFleet(v.fleets[1] as Fleet)
      )
        return false;
      for (const shots of v.shotsBy) {
        if (!Array.isArray(shots) || shots.length > 36) return false;
        const seen = new Set<number>();
        for (const c of shots) {
          if (!int(c, 0, 35) || seen.has(c)) return false;
          seen.add(c);
        }
      }
      const shots0 = v.shotsBy[0] as number[];
      const shots1 = v.shotsBy[1] as number[];
      if (shots0.length + shots1.length === 0) return false;
      return (
        !fleetDestroyed(v.fleets[0] as Fleet, shots1) &&
        !fleetDestroyed(v.fleets[1] as Fleet, shots0)
      );
    }
    case "orbit": {
      if (
        !exact(v, "checks level path") ||
        !int(v.level, 1, 4) ||
        !int(v.checks, 0, 1e6) ||
        !Array.isArray(v.path)
      )
        return false;
      const challenge = ORBITS[v.level - 1];
      if (v.path.length !== challenge.sky[0].length) return false;
      if (!v.path.some((r) => r !== null)) return false;
      const validCells = v.path.every(
        (r, col) =>
          r === null || (int(r, 0, 3) && challenge.sky[r][col] !== "."),
      );
      if (!validCells) return false;
      return !checkOrbit({
        challenge,
        path: v.path as (0 | 1 | 2 | 3 | null)[],
        solved: false,
        checked: false,
        checks: v.checks,
      }).solved;
    }
    case "veil": {
      if (
        !exact(v, "history mode state") ||
        (v.mode !== "local" && v.mode !== "solo") ||
        !Array.isArray(v.history) ||
        v.history.length > 6 ||
        !v.history.every((x) => x === "escape" || x === "hit") ||
        !v.state ||
        typeof v.state !== "object" ||
        Array.isArray(v.state)
      )
        return false;
      const st = v.state as Record<string, unknown>;
      if (
        !int(st.leg, 0, 5) ||
        (st.runner !== 0 && st.runner !== 1) ||
        !Array.isArray(st.scores) ||
        st.scores.length !== 2 ||
        !int(st.scores[0], 0, 12) ||
        !int(st.scores[1], 0, 12)
      )
        return false;
      if (st.phase === "plan") {
        return exact(st, "leg phase runner scores") && st.leg > 0;
      }
      if (st.phase === "watch") {
        return (
          exact(st, "leg phase route runner scores signal") &&
          validVeilRoute(st.route) &&
          validVeilSignal(st.signal) &&
          st.route[st.signal.gate] === st.signal.lane
        );
      }
      if (st.phase === "reveal") {
        return (
          exact(st, "caught leg phase route runner scores signal traps") &&
          typeof st.caught === "boolean" &&
          validVeilRoute(st.route) &&
          validVeilSignal(st.signal) &&
          st.route[st.signal.gate] === st.signal.lane &&
          Array.isArray(st.traps) &&
          st.traps.length === 2 &&
          validVeilSignal(st.traps[0]) &&
          validVeilSignal(st.traps[1]) &&
          st.traps[0].gate !== st.traps[1].gate &&
          st.traps[0].gate !== st.signal.gate &&
          st.traps[1].gate !== st.signal.gate
        );
      }
      return false;
    }
    case "sudoku": {
      if (
        !exact(v, "diff notes seed values") ||
        !int(v.seed, 1, 256) ||
        (v.diff !== "easy" && v.diff !== "medium" && v.diff !== "hard") ||
        typeof v.values !== "string" ||
        !/^[0-9]{81}$/.test(v.values) ||
        !v.notes ||
        typeof v.notes !== "object" ||
        Array.isArray(v.notes)
      )
        return false;
      const notes = v.notes as Record<string, unknown>;
      for (const [k, list] of Object.entries(notes)) {
        const idx = Number(k);
        if (
          !int(idx, 0, 80) ||
          String(idx) !== k ||
          !Array.isArray(list) ||
          list.length === 0 ||
          list.length > 9
        )
          return false;
        const seen = new Set<number>();
        for (const d of list) {
          if (!int(d, 1, 9) || seen.has(d)) return false;
          seen.add(d);
        }
      }
      const puz = generateSudoku(v.seed, v.diff);
      const board = decodeValues(v.values, puz.puzzle);
      return !isSudokuSolved(board, puz.solution);
    }
    case "nonogram": {
      if (
        !exact(v, "grid seed size") ||
        !int(v.seed, 1, 256) ||
        (v.size !== 5 && v.size !== 8 && v.size !== 10) ||
        typeof v.grid !== "string"
      )
        return false;
      const parsed = deserializeNonogramGrid(v.grid, v.size);
      if (!parsed) return false;
      const puz = generateNonogram(v.seed, v.size);
      return !isNonogramSolved(parsed, puz.rowClues, puz.colClues);
    }
    case "spider": {
      if (
        !exact(v, "moves seed state suits") ||
        !int(v.seed, 1, 256) ||
        (v.suits !== 1 && v.suits !== 2 && v.suits !== 4) ||
        !int(v.moves, 0, 1e8)
      )
        return false;
      const sp = deserializeSpider(v.state);
      return Boolean(
        sp &&
          !sp.won &&
          sp.seed === v.seed &&
          sp.suits === v.suits &&
          sp.moves === v.moves,
      );
    }
    case "nummatch": {
      if (
        !exact(v, "addsLeft rows score seed") ||
        !int(v.seed, 1, 256) ||
        !int(v.addsLeft, 0, 5) ||
        !int(v.score, 0, 1e8) ||
        !Array.isArray(v.rows) ||
        v.rows.length < 1 ||
        v.rows.length > 80
      )
        return false;
      let activeCount = 0;
      for (const row of v.rows) {
        if (!Array.isArray(row) || row.length === 0 || row.length > 9)
          return false;
        for (const cell of row) {
          if (!int(cell, 0, 9)) return false;
          if (cell >= 1) activeCount++;
        }
      }
      return activeCount > 0;
    }
    case "flow": {
      if (
        !exact(v, "paths seed size") ||
        !int(v.seed, 1, 256) ||
        (v.size !== 5 && v.size !== 6 && v.size !== 7) ||
        !v.paths ||
        typeof v.paths !== "object" ||
        Array.isArray(v.paths)
      )
        return false;
      const rawPaths = v.paths as Record<string, unknown>;
      const base = generateFlow(v.seed, v.size);
      const validIds = new Set(base.pairs.map((p) => String(p.id)));
      const nonEmptyKeys: string[] = [];
      for (const [k, arr] of Object.entries(rawPaths)) {
        if (!validIds.has(k) || !Array.isArray(arr)) return false;
        if (arr.length > v.size * v.size) return false;
        for (const cell of arr) {
          if (!int(cell, 0, v.size * v.size - 1)) return false;
        }
        if (arr.length > 0) nonEmptyKeys.push(k);
      }
      const restored = restoreFlow({
        seed: v.seed,
        size: v.size,
        paths: rawPaths as Record<string, number[]>,
      });
      if (nonEmptyKeys.some((k) => !restored.paths[k]?.length)) return false;
      return !isFlowWon(restored);
    }
    case "connect4": {
      if (
        !hasOptionalBoolVsAi(v, "log") ||
        typeof v.log !== "string" ||
        !/^[0-6]{1,41}$/.test(v.log)
      )
        return false;
      try {
        return !applyLog(v.log).done;
      } catch {
        return false;
      }
    }
    case "chess": {
      if (
        !hasOptionalBoolVsAi(v, "moves") ||
        !Array.isArray(v.moves) ||
        v.moves.length < 1 ||
        v.moves.length > 300 ||
        !validChessMoves(v.moves)
      )
        return false;
      return replayChess(v.moves).status === "active";
    }
    case "cornerstone": {
      if (
        !hasOptionalBoolVsAi(v, "moves seats") ||
        (v.seats !== 2 && v.seats !== 3 && v.seats !== 4) ||
        !Array.isArray(v.moves) ||
        v.moves.length < 1 ||
        v.moves.length > 96 ||
        !validCornerstoneMoves(v.seats, v.moves)
      )
        return false;
      return !replayCornerstone(v.seats, v.moves).done;
    }
    default:
      return false;
  }
}
export function journal(port?: StoragePort) {
  const access = () => port ?? window.localStorage;
  function read(k: string) {
    const text = access().getItem(prefix + k);
    return text && text.length < 32768 ? JSON.parse(text) : null;
  }
  function write(k: string, v: unknown) {
    try {
      access().setItem(prefix + k, JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  }
  function remove(id: string) {
    try {
      access().removeItem(prefix + id);
    } catch {}
  }
  function stats(id: string) {
    try {
      const s = read("stats:" + id);
      if (s && int(s.count, 1, 1e9))
        return {
          count: s.count,
          best: int(s.best, 1, 1e8) ? s.best : undefined,
        };
    } catch {}
    return { count: 0, best: undefined };
  }
  return {
    stats,
    remove,
    load(id: string) {
      try {
        const v = read(id);
        if (valid(id, v)) return v;
      } catch {}
      return null;
    },
    save(id: string, v: unknown) {
      try {
        return valid(id, v) && write(id, v);
      } catch {
        return false;
      }
    },
    finish(id: string, moves?: number) {
      remove(id);
      const s = stats(id);
      return write("stats:" + id, {
        count: s.count + 1,
        best: moves ? Math.min(s.best ?? moves, moves) : undefined,
      });
    },
  };
}
