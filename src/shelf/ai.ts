import { classicPoints } from "../engine/games";
import { play } from "../engine/play";

// All 24 winning 3-in-a-row lines on a 4x4 grid.
const TRIPLET_LINES: readonly [number, number, number][] = (() => {
  const lines: [number, number, number][] = [];
  for (let j = 0; j < 16; j++) {
    for (const [x, y] of [
      [1, 0],
      [0, 1],
      [1, 1],
      [-1, 1],
    ] as const) {
      const endX = (j % 4) + 2 * x;
      const endY = Math.floor(j / 4) + 2 * y;
      const d = x + y * 4;
      if (endX >= 0 && endX < 4 && endY >= 0 && endY < 4) {
        lines.push([j, j + d, j + 2 * d]);
      }
    }
  }
  return lines;
})();

const TRIPLET_ORDER = [5, 6, 9, 10, 0, 3, 12, 15, 1, 2, 4, 7, 8, 11, 13, 14];

function tripletWinner(board: Int8Array): number {
  for (let i = 0; i < TRIPLET_LINES.length; i++) {
    const [a, b, c] = TRIPLET_LINES[i];
    const v = board[a];
    if (v !== 0 && v === board[b] && v === board[c]) return v;
  }
  return 0;
}

function evalTriplet(board: Int8Array, player: number): number {
  let score = 0;
  for (let i = 0; i < TRIPLET_LINES.length; i++) {
    const [a, b, c] = TRIPLET_LINES[i];
    const va = board[a];
    const vb = board[b];
    const vc = board[c];
    const sum = va + vb + vc;
    const hasPos = va > 0 || vb > 0 || vc > 0;
    const hasNeg = va < 0 || vb < 0 || vc < 0;
    if (hasPos && hasNeg) continue;
    if (sum === 2 * player) score += 12;
    else if (sum === -2 * player) score -= 14;
    else if (sum === player) score += 2;
    else if (sum === -player) score -= 2;
  }
  for (const idx of [5, 6, 9, 10]) {
    score += board[idx] * player * 2;
  }
  return score;
}

export function pickTripletMove(log: string): number {
  if (!/^[0-9a-f]{0,15}$/.test(log)) {
    throw new Error("Invalid Triplet log");
  }
  const board = new Int8Array(16);
  for (let t = 0; t < log.length; t++) {
    const cell = Number.parseInt(log[t], 16);
    if (board[cell] !== 0) throw new Error("Duplicate Triplet move");
    board[cell] = t % 2 === 0 ? 1 : -1;
  }
  const player = log.length % 2 === 0 ? 1 : -1;
  const open = TRIPLET_ORDER.filter((idx) => board[idx] === 0);
  if (open.length === 0 || tripletWinner(board) !== 0) {
    throw new Error("Triplet game already finished");
  }

  // 1. Immediate win
  for (const idx of open) {
    board[idx] = player;
    const win = tripletWinner(board) === player;
    board[idx] = 0;
    if (win) return idx;
  }

  // 2. Immediate block against opponent winning next turn
  for (const idx of open) {
    board[idx] = -player;
    const oppWin = tripletWinner(board) === -player;
    board[idx] = 0;
    if (oppWin) return idx;
  }

  // 3. Depth-limited alpha-beta search with compact numeric memoization
  const maxDepth =
    open.length > 13 ? 4 : open.length > 9 ? 5 : open.length > 6 ? 6 : open.length;
  const cache = new Map<number, number>();
  let posMask = 0;
  let negMask = 0;
  for (let i = 0; i < 16; i++) {
    if (board[i] === 1) posMask |= 1 << i;
    else if (board[i] === -1) negMask |= 1 << i;
  }

  function search(
    turnPlayer: number,
    depth: number,
    ply: number,
    alpha: number,
    beta: number,
  ): number {
    const w = tripletWinner(board);
    if (w !== 0) return w === turnPlayer ? 1000 - ply : -1000 + ply;
    if (depth === 0) return evalTriplet(board, turnPlayer);
    if ((posMask | negMask) === 0xffff) return 0;

    // Only cache exact/full-window or depth-indexed states when alpha=-Inf/beta=Inf?
    // Even simpler: cache by packed (posMask, negMask, turn, depth) when open window or store exact bound.
    // To avoid alpha-beta bound contamination, pack exact scores or only cache when alpha === -Infinity && beta === Infinity, OR store [flag, val].
    // With depth <= 6 and integer bitmasks, search without bound contamination is already < 15ms;
    // still, caching exact node evaluations (when all children searched or alpha-beta exact) is safe if we key by turn + masks when full depth!
    const stateKey =
      ((posMask << 16) | negMask) * 32 + (turnPlayer > 0 ? 16 : 0) + depth;
    const isFullWindow = alpha <= -10000 && beta >= 10000;
    if (isFullWindow) {
      const hit = cache.get(stateKey);
      if (hit !== undefined) return hit;
    }

    let best = -Infinity;
    for (let k = 0; k < TRIPLET_ORDER.length; k++) {
      const idx = TRIPLET_ORDER[k];
      if (board[idx] !== 0) continue;
      board[idx] = turnPlayer;
      const bit = 1 << idx;
      if (turnPlayer > 0) posMask |= bit;
      else negMask |= bit;
      const val = -search(-turnPlayer, depth - 1, ply + 1, -beta, -alpha);
      board[idx] = 0;
      if (turnPlayer > 0) posMask &= ~bit;
      else negMask &= ~bit;
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }

    if (isFullWindow && cache.size < 20000) cache.set(stateKey, best);
    return best;
  }

  let bestMove = open[0];
  let bestScore = -Infinity;
  for (const idx of open) {
    board[idx] = player;
    const bit = 1 << idx;
    if (player > 0) posMask |= bit;
    else negMask |= bit;
    const score = -search(-player, maxDepth - 1, 1, -Infinity, -bestScore);
    board[idx] = 0;
    if (player > 0) posMask &= ~bit;
    else negMask &= ~bit;
    if (score > bestScore) {
      bestScore = score;
      bestMove = idx;
    }
  }
  return bestMove;
}

export function pickPebblesMove(banks: readonly number[]): {
  bank: number;
  take: number;
} {
  const total = banks.reduce((a, b) => a + b, 0);
  if (total <= 0) throw new Error("No pebbles remaining");

  const nimSum = banks.reduce((a, b) => a ^ b, 0);
  if (nimSum !== 0) {
    for (let bank = 0; bank < banks.length; bank++) {
      const target = banks[bank] ^ nimSum;
      if (target < banks[bank]) {
        return { bank, take: banks[bank] - target };
      }
    }
  }

  // Losing position against optimal play: take 1 stone from the largest bank.
  let bestBank = 0;
  for (let i = 1; i < banks.length; i++) {
    if (banks[i] > banks[bestBank]) bestBank = i;
  }
  return { bank: bestBank, take: 1 };
}

export function pickPebblesAction(log: string): number {
  const state = play("pebbles", log);
  if (state.done || !("board" in state)) {
    throw new Error("Pebble Banks game already finished");
  }
  const { bank, take } = pickPebblesMove(state.board);
  const offsets = [0, 1, 3];
  return offsets[bank] + (take - 1);
}

export function pickEdgesMove(board: readonly number[]): 0 | 1 {
  const n = board.length;
  if (n === 0) throw new Error("Edge Market board is empty");
  if (n === 1) return 0;

  // dp[l * n + r] = max (current - opponent) score on subarray board[l..r].
  const dp = new Int32Array(n * n);
  for (let i = 0; i < n; i++) dp[i * n + i] = board[i];
  for (let len = 2; len <= n; len++) {
    for (let l = 0; l <= n - len; l++) {
      const r = l + len - 1;
      const takeLeft = board[l] - dp[(l + 1) * n + r];
      const takeRight = board[r] - dp[l * n + (r - 1)];
      dp[l * n + r] = takeLeft >= takeRight ? takeLeft : takeRight;
    }
  }
  const leftVal = board[0] - dp[1 * n + (n - 1)];
  const rightVal = board[n - 1] - dp[0 * n + (n - 2)];
  return leftVal >= rightVal ? 0 : 1;
}

export function pickEdgesAction(log: string): 0 | 1 {
  const state = play("edges", log);
  if (state.done || !("board" in state)) {
    throw new Error("Edge Market game already finished");
  }
  return pickEdgesMove(state.board);
}

const SACRIFICE_ORDER = [0, 1, 11, 10, 8, 9, 2, 7, 6, 3, 4, 5, 12];

function scoreCategoryUtility(
  cat: number,
  pts: number,
  upperTotal: number,
  openSet: Set<number>,
): number {
  if (pts === 0) {
    // Prefer zeroing low-upside slots before preserving high-upside ones.
    const idx = SACRIFICE_ORDER.indexOf(cat);
    return -100 + (SACRIFICE_ORDER.length - (idx === -1 ? 0 : idx));
  }
  let utility = pts;
  if (cat < 6) {
    const face = cat + 1;
    if (upperTotal < 63) {
      if (upperTotal + pts >= 63) {
        utility += 35;
      } else {
        const count = pts / face;
        if (count >= 3) utility += 5 + (count - 3) * 3;
        else if (count < 2) utility -= (3 - count) * 2.5;
      }
    }
  } else if (cat === 12) {
    // Slight preference to save Chance if another strong category exists.
    if (openSet.size > 3 && pts < 22) utility -= 4;
  }
  return utility;
}

export function pickDiceCategory(
  dice: readonly number[],
  openCategories: readonly number[],
  upperTotal = 0,
): number {
  if (openCategories.length === 0) {
    throw new Error("No open High Five categories");
  }
  const scores = classicPoints([...dice]);
  const openSet = new Set(openCategories);
  let bestCat = openCategories[0];
  let bestUtil = -Infinity;
  let bestPts = -1;

  for (const cat of openCategories) {
    const pts = scores[cat];
    const util = scoreCategoryUtility(cat, pts, upperTotal, openSet);
    if (util > bestUtil || (util === bestUtil && pts > bestPts)) {
      bestUtil = util;
      bestPts = pts;
      bestCat = cat;
    }
  }
  return bestCat;
}

function bestRollUtility(
  dice: readonly number[],
  openCategories: readonly number[],
  upperTotal: number,
  openSet: Set<number>,
): number {
  const scores = classicPoints([...dice]);
  let best = -Infinity;
  for (let i = 0; i < openCategories.length; i++) {
    const cat = openCategories[i];
    const util = scoreCategoryUtility(cat, scores[cat], upperTotal, openSet);
    if (util > best) best = util;
  }
  return best;
}

// Deterministic 64-sample sequence across 5 dice for fast full-reroll baseline.
const FULL_REROLL_SAMPLES: readonly number[][] = (() => {
  const out: number[][] = [];
  for (let i = 0; i < 64; i++) {
    const v = i * 121 + 17;
    out.push([
      (v % 6) + 1,
      (Math.floor(v / 6) % 6) + 1,
      (Math.floor(v / 36) % 6) + 1,
      (Math.floor(v / 216) % 6) + 1,
      (Math.floor(v / 1296) % 6) + 1,
    ]);
  }
  return out;
})();

export function evaluateDiceHold(
  dice: readonly number[],
  rollsLeft: number,
  openCategories: readonly number[],
  upperTotal = 0,
): { hold: boolean[]; category: number } {
  const category = pickDiceCategory(dice, openCategories, upperTotal);
  if (rollsLeft <= 0) {
    return { hold: [true, true, true, true, true], category };
  }

  const openSet = new Set(openCategories);
  const currentUtil = bestRollUtility(dice, openCategories, upperTotal, openSet);

  // Fast exit on natural Five alike or Large straight when open.
  const scores = classicPoints([...dice]);
  if (
    (openSet.has(11) && scores[11] === 50) ||
    (openSet.has(10) && scores[10] === 40)
  ) {
    return { hold: [true, true, true, true, true], category };
  }

  let bestMask = 31;
  let bestExpected = currentUtil;
  const work = [...dice];

  for (let mask = 0; mask < 31; mask++) {
    const rerollIdx: number[] = [];
    for (let i = 0; i < 5; i++) {
      if ((mask & (1 << i)) === 0) rerollIdx.push(i);
    }
    const k = rerollIdx.length;
    let sum = 0;
    let count = 0;

    if (k === 1) {
      for (let d0 = 1; d0 <= 6; d0++) {
        work[rerollIdx[0]] = d0;
        sum += bestRollUtility(work, openCategories, upperTotal, openSet);
        count++;
      }
    } else if (k === 2) {
      for (let d0 = 1; d0 <= 6; d0++) {
        work[rerollIdx[0]] = d0;
        for (let d1 = 1; d1 <= 6; d1++) {
          work[rerollIdx[1]] = d1;
          sum += bestRollUtility(work, openCategories, upperTotal, openSet);
          count++;
        }
      }
    } else if (k === 3) {
      for (let d0 = 1; d0 <= 6; d0++) {
        work[rerollIdx[0]] = d0;
        for (let d1 = 1; d1 <= 6; d1++) {
          work[rerollIdx[1]] = d1;
          for (let d2 = 1; d2 <= 6; d2++) {
            work[rerollIdx[2]] = d2;
            sum += bestRollUtility(work, openCategories, upperTotal, openSet);
            count++;
          }
        }
      }
    } else if (k === 4) {
      // Sample evenly over 6^4 = 1296 combinations (step 3 -> 432 samples).
      for (let idx = 0; idx < 1296; idx += 3) {
        work[rerollIdx[0]] = (idx % 6) + 1;
        work[rerollIdx[1]] = (Math.floor(idx / 6) % 6) + 1;
        work[rerollIdx[2]] = (Math.floor(idx / 36) % 6) + 1;
        work[rerollIdx[3]] = (Math.floor(idx / 216) % 6) + 1;
        sum += bestRollUtility(work, openCategories, upperTotal, openSet);
        count++;
      }
    } else {
      for (const sample of FULL_REROLL_SAMPLES) {
        sum += bestRollUtility(sample, openCategories, upperTotal, openSet);
        count++;
      }
    }

    for (const idx of rerollIdx) work[idx] = dice[idx];

    // Add slight multi-roll upside when 2 rolls remain.
    const expected = sum / count + (rollsLeft >= 2 ? 1.5 : 0);
    if (expected > bestExpected + 0.15) {
      bestExpected = expected;
      bestMask = mask;
    }
  }

  return {
    hold: Array.from({ length: 5 }, (_, i) => Boolean(bestMask & (1 << i))),
    category,
  };
}

export function pickRaceRoll(rng: () => number = Math.random): number {
  return Math.floor(rng() * 6) + 1;
}
