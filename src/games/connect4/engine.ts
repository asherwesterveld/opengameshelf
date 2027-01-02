export const COLS = 7;
export const ROWS = 6;
export const CELLS = COLS * ROWS;

export type CellValue = 0 | 1 | 2;

export type Connect4State = {
  board: CellValue[];
  turn: 1 | 2;
  moves: number;
  winner: 1 | 2 | null;
  winLine: number[] | null;
  draw: boolean;
  done: boolean;
  legalCols: number[];
  lastMove: { row: number; col: number; index: number; player: 1 | 2 } | null;
};

export type Connect4Save = {
  log: string;
  vsAi?: boolean;
};

const CENTER_ORDER = [3, 2, 4, 1, 5, 0, 6] as const;

type WinQuad = readonly [number, number, number, number];

// Precompute all 69 winning 4-cell lines on the 7x6 board (row-major, row 0 top .. row 5 bottom)
const WIN_LINES: WinQuad[] = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c <= COLS - 4; c++) {
    const i = r * COLS + c;
    WIN_LINES.push([i, i + 1, i + 2, i + 3]);
  }
}
for (let r = 0; r <= ROWS - 4; r++) {
  for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c;
    WIN_LINES.push([i, i + COLS, i + 2 * COLS, i + 3 * COLS]);
  }
}
for (let r = 0; r <= ROWS - 4; r++) {
  for (let c = 0; c <= COLS - 4; c++) {
    const i = r * COLS + c;
    WIN_LINES.push([
      i,
      i + COLS + 1,
      i + 2 * (COLS + 1),
      i + 3 * (COLS + 1),
    ]);
  }
}
for (let r = 0; r <= ROWS - 4; r++) {
  for (let c = 3; c < COLS; c++) {
    const i = r * COLS + c;
    WIN_LINES.push([
      i,
      i + COLS - 1,
      i + 2 * (COLS - 1),
      i + 3 * (COLS - 1),
    ]);
  }
}

const WIN_COUNT = WIN_LINES.length;
const WIN_A = new Uint8Array(WIN_COUNT);
const WIN_B = new Uint8Array(WIN_COUNT);
const WIN_C = new Uint8Array(WIN_COUNT);
const WIN_D = new Uint8Array(WIN_COUNT);
const CELL_ROW = new Uint8Array(CELLS);
const CELL_COL = new Uint8Array(CELLS);

for (let i = 0; i < CELLS; i++) {
  CELL_ROW[i] = Math.floor(i / COLS);
  CELL_COL[i] = i % COLS;
}

const CELL_LINES: number[][] = Array.from({ length: CELLS }, () => []);
WIN_LINES.forEach((quad, lineIdx) => {
  WIN_A[lineIdx] = quad[0];
  WIN_B[lineIdx] = quad[1];
  WIN_C[lineIdx] = quad[2];
  WIN_D[lineIdx] = quad[3];
  for (const cell of quad) CELL_LINES[cell].push(lineIdx);
});

// Deterministic 64-bit Zobrist keys (split into hi/lo 32-bit ints) for fast transposition lookup
const ZOBRIST_LO = new Uint32Array(CELLS * 2);
const ZOBRIST_HI = new Uint32Array(CELLS * 2);
{
  let s1 = 0x243f6a88;
  let s2 = 0x85a308d3;
  for (let i = 0; i < CELLS * 2; i++) {
    s1 = (Math.imul(s1 ^ (s1 >>> 15), 0x85ebca6b) + 0x9e3779b9) >>> 0;
    s2 = (Math.imul(s2 ^ (s2 >>> 13), 0xc2b2ae35) + 0x7f4a7c15) >>> 0;
    ZOBRIST_LO[i] = s1;
    ZOBRIST_HI[i] = s2;
  }
}

const TT_SIZE = 1 << 14;
const TT_MASK = TT_SIZE - 1;
const TT_EXACT = 0;
const TT_LOWER = 1;
const TT_UPPER = 2;
const ttLo = new Uint32Array(TT_SIZE);
const ttHi = new Uint32Array(TT_SIZE);
const ttDepth = new Int8Array(TT_SIZE);
const ttFlag = new Uint8Array(TT_SIZE);
const ttVal = new Int32Array(TT_SIZE);
const ttMove = new Int8Array(TT_SIZE);

export function dropRow(board: readonly CellValue[], col: number): number {
  if (!Number.isInteger(col) || col < 0 || col >= COLS) return -1;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r * COLS + col] === 0) return r;
  }
  return -1;
}

function checkWinAt(
  board: readonly CellValue[],
  cell: number,
  player: 1 | 2,
): number[] | null {
  const lines = CELL_LINES[cell];
  for (let k = 0; k < lines.length; k++) {
    const idx = lines[k];
    const a = WIN_A[idx];
    const b = WIN_B[idx];
    const c = WIN_C[idx];
    const d = WIN_D[idx];
    if (
      board[a] === player &&
      board[b] === player &&
      board[c] === player &&
      board[d] === player
    ) {
      return [a, b, c, d];
    }
  }
  return null;
}

function hasWinAt(
  board: ArrayLike<number>,
  cell: number,
  player: 1 | 2,
): boolean {
  const lines = CELL_LINES[cell];
  for (let k = 0; k < lines.length; k++) {
    const idx = lines[k];
    if (
      board[WIN_A[idx]] === player &&
      board[WIN_B[idx]] === player &&
      board[WIN_C[idx]] === player &&
      board[WIN_D[idx]] === player
    ) {
      return true;
    }
  }
  return false;
}

export function applyLog(log: string): Connect4State {
  if (typeof log !== "string" || !/^[0-6]*$/.test(log) || log.length > CELLS) {
    throw new Error("Invalid Connect 4 move log.");
  }

  const board = new Array<CellValue>(CELLS).fill(0);
  let winner: 1 | 2 | null = null;
  let winLine: number[] | null = null;
  let lastMove: Connect4State["lastMove"] = null;

  for (let i = 0; i < log.length; i++) {
    if (winner !== null) {
      throw new Error("Move played after game already ended.");
    }
    const col = log.charCodeAt(i) - 48;
    const row = dropRow(board, col);
    if (row < 0) {
      throw new Error(`Column ${col} is full.`);
    }
    const player: 1 | 2 = i % 2 === 0 ? 1 : 2;
    const index = row * COLS + col;
    board[index] = player;
    lastMove = { row, col, index, player };

    const line = checkWinAt(board, index, player);
    if (line) {
      winner = player;
      winLine = line;
    }
  }

  const moves = log.length;
  const draw = winner === null && moves === CELLS;
  const done = winner !== null || draw;
  const turn: 1 | 2 = moves % 2 === 0 ? 1 : 2;
  const legalCols: number[] = [];
  if (!done) {
    for (let c = 0; c < COLS; c++) {
      if (board[c] === 0) legalCols.push(c);
    }
  }

  return {
    board,
    turn,
    moves,
    winner,
    winLine,
    draw,
    done,
    legalCols,
    lastMove,
  };
}

const COL_WEIGHTS = [1, 2, 3, 6, 3, 2, 1];
const LINE_SCORE = [0, 2, 10, 55, 0];

function evaluateBoard(
  board: Uint8Array,
  heights: Int8Array,
  ai: 1 | 2,
): number {
  let scoreP1 = 0;

  for (let c = 0; c < COLS; c++) {
    const w = COL_WEIGHTS[c];
    for (let r = heights[c] + 1; r < ROWS; r++) {
      const v = board[r * COLS + c];
      if (v === 1) scoreP1 += w;
      else if (v === 2) scoreP1 -= w;
    }
  }

  for (let i = 0; i < WIN_COUNT; i++) {
    const a = board[WIN_A[i]];
    const b = board[WIN_B[i]];
    const c = board[WIN_C[i]];
    const d = board[WIN_D[i]];
    if ((a | b | c | d) === 0) continue;

    const c1 = (a & 1) + (b & 1) + (c & 1) + (d & 1);
    const c2 = (a >> 1) + (b >> 1) + (c >> 1) + (d >> 1);
    if (c1 > 0 && c2 > 0) continue;

    if (c1 > 0) {
      let s = LINE_SCORE[c1];
      if (c1 === 3) {
        const empty =
          a === 0 ? WIN_A[i] : b === 0 ? WIN_B[i] : c === 0 ? WIN_C[i] : WIN_D[i];
        if (heights[CELL_COL[empty]] === CELL_ROW[empty]) s += 45;
      }
      scoreP1 += s;
    } else if (c2 > 0) {
      let s = LINE_SCORE[c2];
      if (c2 === 3) {
        const empty =
          a === 0 ? WIN_A[i] : b === 0 ? WIN_B[i] : c === 0 ? WIN_C[i] : WIN_D[i];
        if (heights[CELL_COL[empty]] === CELL_ROW[empty]) s += 45;
      }
      scoreP1 -= s;
    }
  }

  return ai === 1 ? scoreP1 : -scoreP1;
}

export function chooseBestColumn(log: string): number {
  const state = applyLog(log);
  if (state.done || state.legalCols.length === 0) return -1;
  if (state.legalCols.length === 1) return state.legalCols[0];

  const ai: 1 | 2 = state.turn;
  const opp: 1 | 2 = ai === 1 ? 2 : 1;

  const board = Uint8Array.from(state.board);
  const heights = new Int8Array(COLS);
  for (let c = 0; c < COLS; c++) {
    heights[c] = dropRow(state.board, c);
  }

  // 1. Instant winning move
  for (let k = 0; k < 7; k++) {
    const col = CENTER_ORDER[k];
    const row = heights[col];
    if (row < 0) continue;
    const cell = row * COLS + col;
    board[cell] = ai;
    const wins = hasWinAt(board, cell, ai);
    board[cell] = 0;
    if (wins) return col;
  }

  // 2. Immediate block of opponent winning move
  for (let k = 0; k < 7; k++) {
    const col = CENTER_ORDER[k];
    const row = heights[col];
    if (row < 0) continue;
    const cell = row * COLS + col;
    board[cell] = opp;
    const oppWins = hasWinAt(board, cell, opp);
    board[cell] = 0;
    if (oppWins) return col;
  }

  // 3. Depth-5 alpha-beta search with Zobrist transposition table & center-first ordering
  const MAX_DEPTH = 5;
  const WIN_SCORE = 100000;
  ttDepth.fill(-1);

  let hashLo = 0;
  let hashHi = 0;
  for (let i = 0; i < CELLS; i++) {
    const v = board[i];
    if (v !== 0) {
      const zIdx = i * 2 + (v - 1);
      hashLo ^= ZOBRIST_LO[zIdx];
      hashHi ^= ZOBRIST_HI[zIdx];
    }
  }

  function alphabeta(
    depth: number,
    ply: number,
    movesPlayed: number,
    alpha: number,
    beta: number,
    maximizing: boolean,
  ): number {
    if (movesPlayed >= CELLS) return 0;
    if (depth === 0) return evaluateBoard(board, heights, ai);

    const origAlpha = alpha;
    const origBeta = beta;
    const slot = (hashLo ^ (maximizing ? 0 : 0x55555555)) & TT_MASK;
    let ttBestCol = -1;

    if (
      ttDepth[slot] >= depth &&
      ttLo[slot] === (hashLo >>> 0) &&
      ttHi[slot] === (hashHi >>> 0)
    ) {
      const cachedVal = ttVal[slot];
      const flag = ttFlag[slot];
      if (flag === TT_EXACT) return cachedVal;
      if (flag === TT_LOWER && cachedVal > alpha) alpha = cachedVal;
      else if (flag === TT_UPPER && cachedVal < beta) beta = cachedVal;
      if (alpha >= beta) return cachedVal;
      ttBestCol = ttMove[slot];
    }

    let bestColForNode = -1;

    if (maximizing) {
      let best = -Infinity;
      let first = true;
      for (let step = -1; step < 7; step++) {
        const col = step === -1 ? ttBestCol : CENTER_ORDER[step];
        if (col < 0 || (step >= 0 && col === ttBestCol)) continue;
        const row = heights[col];
        if (row < 0) continue;
        const cell = row * COLS + col;
        board[cell] = ai;
        if (hasWinAt(board, cell, ai)) {
          board[cell] = 0;
          return WIN_SCORE - ply;
        }
        const zIdx = cell * 2 + (ai - 1);
        hashLo ^= ZOBRIST_LO[zIdx];
        hashHi ^= ZOBRIST_HI[zIdx];
        heights[col] = row - 1;

        let val: number;
        if (first) {
          val = alphabeta(depth - 1, ply + 1, movesPlayed + 1, alpha, beta, false);
          first = false;
        } else {
          val = alphabeta(depth - 1, ply + 1, movesPlayed + 1, alpha, alpha + 1, false);
          if (val > alpha && val < beta) {
            val = alphabeta(depth - 1, ply + 1, movesPlayed + 1, alpha, beta, false);
          }
        }

        heights[col] = row;
        hashLo ^= ZOBRIST_LO[zIdx];
        hashHi ^= ZOBRIST_HI[zIdx];
        board[cell] = 0;

        if (val > best) {
          best = val;
          bestColForNode = col;
        }
        if (best > alpha) alpha = best;
        if (alpha >= beta) break;
      }

      if (depth >= ttDepth[slot]) {
        ttLo[slot] = hashLo >>> 0;
        ttHi[slot] = hashHi >>> 0;
        ttDepth[slot] = depth;
        ttVal[slot] = best;
        ttMove[slot] = bestColForNode;
        ttFlag[slot] =
          best <= origAlpha ? TT_UPPER : best >= origBeta ? TT_LOWER : TT_EXACT;
      }
      return best;
    } else {
      let best = Infinity;
      let first = true;
      for (let step = -1; step < 7; step++) {
        const col = step === -1 ? ttBestCol : CENTER_ORDER[step];
        if (col < 0 || (step >= 0 && col === ttBestCol)) continue;
        const row = heights[col];
        if (row < 0) continue;
        const cell = row * COLS + col;
        board[cell] = opp;
        if (hasWinAt(board, cell, opp)) {
          board[cell] = 0;
          return -(WIN_SCORE - ply);
        }
        const zIdx = cell * 2 + (opp - 1);
        hashLo ^= ZOBRIST_LO[zIdx];
        hashHi ^= ZOBRIST_HI[zIdx];
        heights[col] = row - 1;

        let val: number;
        if (first) {
          val = alphabeta(depth - 1, ply + 1, movesPlayed + 1, alpha, beta, true);
          first = false;
        } else {
          val = alphabeta(depth - 1, ply + 1, movesPlayed + 1, beta - 1, beta, true);
          if (val < beta && val > alpha) {
            val = alphabeta(depth - 1, ply + 1, movesPlayed + 1, alpha, beta, true);
          }
        }

        heights[col] = row;
        hashLo ^= ZOBRIST_LO[zIdx];
        hashHi ^= ZOBRIST_HI[zIdx];
        board[cell] = 0;

        if (val < best) {
          best = val;
          bestColForNode = col;
        }
        if (best < beta) beta = best;
        if (alpha >= beta) break;
      }

      if (depth >= ttDepth[slot]) {
        ttLo[slot] = hashLo >>> 0;
        ttHi[slot] = hashHi >>> 0;
        ttDepth[slot] = depth;
        ttVal[slot] = best;
        ttMove[slot] = bestColForNode;
        ttFlag[slot] =
          best <= origAlpha ? TT_UPPER : best >= origBeta ? TT_LOWER : TT_EXACT;
      }
      return best;
    }
  }

  let bestCol = state.legalCols[0];
  let bestVal = -Infinity;
  let alpha = -Infinity;

  for (let k = 0; k < 7; k++) {
    const col = CENTER_ORDER[k];
    const row = heights[col];
    if (row < 0) continue;
    const cell = row * COLS + col;
    board[cell] = ai;
    const zIdx = cell * 2 + (ai - 1);
    hashLo ^= ZOBRIST_LO[zIdx];
    hashHi ^= ZOBRIST_HI[zIdx];
    heights[col] = row - 1;

    const val = alphabeta(
      MAX_DEPTH - 1,
      1,
      state.moves + 1,
      alpha,
      Infinity,
      false,
    );

    heights[col] = row;
    hashLo ^= ZOBRIST_LO[zIdx];
    hashHi ^= ZOBRIST_HI[zIdx];
    board[cell] = 0;

    if (val > bestVal) {
      bestVal = val;
      bestCol = col;
    }
    if (bestVal > alpha) alpha = bestVal;
  }

  return bestCol;
}
