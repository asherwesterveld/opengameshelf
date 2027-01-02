export type SudokuDifficulty = "easy" | "medium" | "hard";

export type SudokuPuzzle = {
  seed: number;
  diff: SudokuDifficulty;
  puzzle: number[];
  solution: number[];
};

export type SudokuSave = {
  seed: number;
  diff: SudokuDifficulty;
  values: string;
  notes: Record<string, number[]>;
};

export const SUDOKU_SIZE = 9;
export const SUDOKU_CELLS = 81;

const ALL_MASK = 0x1ff;

const TARGET_CLUES: Record<SudokuDifficulty, number> = {
  easy: 40,
  medium: 32,
  hard: 25,
};

// Popcount lookup for 9-bit candidate masks (0..511)
const POPCOUNT = new Uint8Array(512);
for (let m = 1; m < 512; m++) {
  POPCOUNT[m] = POPCOUNT[m >> 1] + (m & 1);
}

// Precomputed row, column, box indices and peers for all 81 cells
const CELL_ROW = new Uint8Array(SUDOKU_CELLS);
const CELL_COL = new Uint8Array(SUDOKU_CELLS);
const CELL_BOX = new Uint8Array(SUDOKU_CELLS);
const PEERS: number[][] = Array.from({ length: SUDOKU_CELLS }, () => []);

for (let i = 0; i < SUDOKU_CELLS; i++) {
  const r = Math.floor(i / 9);
  const c = i % 9;
  CELL_ROW[i] = r;
  CELL_COL[i] = c;
  CELL_BOX[i] = Math.floor(r / 3) * 3 + Math.floor(c / 3);
}

for (let i = 0; i < SUDOKU_CELLS; i++) {
  const list: number[] = [];
  for (let j = 0; j < SUDOKU_CELLS; j++) {
    if (
      i !== j &&
      (CELL_ROW[i] === CELL_ROW[j] ||
        CELL_COL[i] === CELL_COL[j] ||
        CELL_BOX[i] === CELL_BOX[j])
    ) {
      list.push(j);
    }
  }
  PEERS[i] = list;
}

export function normalizeSeed(seed: number): number {
  if (!Number.isFinite(seed)) return 1;
  const n = Math.trunc(seed);
  return ((((n - 1) % 256) + 256) % 256) + 1;
}

function createRng(seed: number, salt: number) {
  let state = (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) + salt * 0x27d4eb2d) >>> 0;
  if (state === 0) state = 0x6d2b79f5;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function generateSolvedGrid(seed: number, diff: SudokuDifficulty): number[] {
  const diffSalt = diff === "easy" ? 11 : diff === "medium" ? 29 : 53;
  const rand = createRng(seed, diffSalt);

  const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rand);
  const bands = shuffle([0, 1, 2], rand);
  const stacks = shuffle([0, 1, 2], rand);

  const rows: number[] = [];
  for (const b of bands) {
    const inner = shuffle([0, 1, 2], rand);
    for (const r of inner) rows.push(b * 3 + r);
  }

  const cols: number[] = [];
  for (const s of stacks) {
    const inner = shuffle([0, 1, 2], rand);
    for (const c of inner) cols.push(s * 3 + c);
  }

  const transpose = rand() < 0.5;
  const grid = new Array<number>(SUDOKU_CELLS);
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const sr = transpose ? cols[c] : rows[r];
      const sc = transpose ? rows[r] : cols[c];
      const baseVal = (Math.floor(sr / 3) + (sr % 3) * 3 + sc) % 9;
      grid[r * 9 + c] = digits[baseVal];
    }
  }
  return grid;
}

export function countSolutions(
  board: readonly number[],
  limit = 2,
  maxNodes = 4500,
): { count: number; exhausted: boolean } {
  const rowMask = new Uint16Array(9);
  const colMask = new Uint16Array(9);
  const boxMask = new Uint16Array(9);
  const empty: number[] = [];

  for (let i = 0; i < SUDOKU_CELLS; i++) {
    const v = board[i];
    if (v >= 1 && v <= 9) {
      const bit = 1 << (v - 1);
      const r = CELL_ROW[i];
      const c = CELL_COL[i];
      const b = CELL_BOX[i];
      if ((rowMask[r] & bit) || (colMask[c] & bit) || (boxMask[b] & bit)) {
        return { count: 0, exhausted: false };
      }
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
    } else {
      empty.push(i);
    }
  }

  let count = 0;
  let nodes = 0;
  let exhausted = false;

  function dfs(pos: number): void {
    if (count >= limit || exhausted) return;
    if (pos >= empty.length) {
      count++;
      return;
    }
    if (++nodes > maxNodes) {
      exhausted = true;
      return;
    }

    // Minimum Remaining Values (MRV): pick unfilled cell with fewest candidates
    let bestIdx = pos;
    let bestMask = 0;
    let bestCount = 10;

    for (let k = pos; k < empty.length; k++) {
      const cell = empty[k];
      const mask =
        ALL_MASK &
        ~(rowMask[CELL_ROW[cell]] | colMask[CELL_COL[cell]] | boxMask[CELL_BOX[cell]]);
      const n = POPCOUNT[mask];
      if (n === 0) return;
      if (n < bestCount) {
        bestCount = n;
        bestIdx = k;
        bestMask = mask;
        if (n === 1) break;
      }
    }

    const cell = empty[bestIdx];
    empty[bestIdx] = empty[pos];
    empty[pos] = cell;

    const r = CELL_ROW[cell];
    const c = CELL_COL[cell];
    const b = CELL_BOX[cell];

    let mask = bestMask;
    while (mask !== 0 && count < limit && !exhausted) {
      const bit = mask & -mask;
      mask ^= bit;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
      dfs(pos + 1);
      rowMask[r] ^= bit;
      colMask[c] ^= bit;
      boxMask[b] ^= bit;
    }

    // Restore swap
    empty[pos] = empty[bestIdx];
    empty[bestIdx] = cell;
  }

  dfs(0);
  return { count, exhausted };
}

export function solveSudoku(board: readonly number[]): number[] | null {
  const work = board.slice(0, SUDOKU_CELLS);
  const rowMask = new Uint16Array(9);
  const colMask = new Uint16Array(9);
  const boxMask = new Uint16Array(9);
  const empty: number[] = [];

  for (let i = 0; i < SUDOKU_CELLS; i++) {
    const v = work[i];
    if (v >= 1 && v <= 9) {
      const bit = 1 << (v - 1);
      const r = CELL_ROW[i];
      const c = CELL_COL[i];
      const b = CELL_BOX[i];
      if ((rowMask[r] & bit) || (colMask[c] & bit) || (boxMask[b] & bit)) {
        return null;
      }
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
    } else {
      work[i] = 0;
      empty.push(i);
    }
  }

  function dfs(pos: number): boolean {
    if (pos >= empty.length) return true;
    let bestIdx = pos;
    let bestMask = 0;
    let bestCount = 10;

    for (let k = pos; k < empty.length; k++) {
      const cell = empty[k];
      const mask =
        ALL_MASK &
        ~(rowMask[CELL_ROW[cell]] | colMask[CELL_COL[cell]] | boxMask[CELL_BOX[cell]]);
      const n = POPCOUNT[mask];
      if (n === 0) return false;
      if (n < bestCount) {
        bestCount = n;
        bestIdx = k;
        bestMask = mask;
        if (n === 1) break;
      }
    }

    const cell = empty[bestIdx];
    empty[bestIdx] = empty[pos];
    empty[pos] = cell;

    const r = CELL_ROW[cell];
    const c = CELL_COL[cell];
    const b = CELL_BOX[cell];

    let mask = bestMask;
    while (mask !== 0) {
      const bit = mask & -mask;
      mask ^= bit;
      const digit = Math.clz32(bit) ^ 31;
      work[cell] = digit + 1;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
      if (dfs(pos + 1)) return true;
      rowMask[r] ^= bit;
      colMask[c] ^= bit;
      boxMask[b] ^= bit;
      work[cell] = 0;
    }

    empty[pos] = empty[bestIdx];
    empty[bestIdx] = cell;
    return false;
  }

  return dfs(0) ? work : null;
}

export function generateSudoku(
  seed: number,
  diff: SudokuDifficulty = "medium",
): SudokuPuzzle {
  const normSeed = normalizeSeed(seed);
  const solution = generateSolvedGrid(normSeed, diff);
  const puzzle = solution.slice();
  const targetClues = TARGET_CLUES[diff];
  const diffSalt = diff === "easy" ? 101 : diff === "medium" ? 211 : 307;
  const rand = createRng(normSeed, diffSalt);

  const order = shuffle(
    Array.from({ length: SUDOKU_CELLS }, (_, i) => i),
    rand,
  );

  let clues = SUDOKU_CELLS;
  for (let k = 0; k < order.length && clues > targetClues; k++) {
    const idx = order[k];
    const saved = puzzle[idx];
    puzzle[idx] = 0;

    // Fast check: if removing idx leaves only 1 valid candidate at idx (naked single),
    // uniqueness is guaranteed without running backtracking!
    let usedMask = 0;
    const peers = PEERS[idx];
    for (let p = 0; p < peers.length; p++) {
      const pv = puzzle[peers[p]];
      if (pv !== 0) usedMask |= 1 << (pv - 1);
    }
    const candCount = POPCOUNT[ALL_MASK & ~usedMask];
    if (candCount === 1) {
      clues--;
      continue;
    }

    const res = countSolutions(puzzle, 2, 4500);
    if (!res.exhausted && res.count === 1) {
      clues--;
    } else {
      puzzle[idx] = saved;
    }
  }

  return {
    seed: normSeed,
    diff,
    puzzle,
    solution,
  };
}

export function getPeers(index: number): readonly number[] {
  return PEERS[index] ?? [];
}

export function getConflicts(board: readonly number[]): Set<number> {
  const conflicts = new Set<number>();
  for (let i = 0; i < SUDOKU_CELLS; i++) {
    const v = board[i];
    if (v < 1 || v > 9) continue;
    const peers = PEERS[i];
    for (let p = 0; p < peers.length; p++) {
      if (board[peers[p]] === v) {
        conflicts.add(i);
        conflicts.add(peers[p]);
      }
    }
  }
  return conflicts;
}

export function isSolved(
  board: readonly number[],
  solution?: readonly number[],
): boolean {
  if (board.length !== SUDOKU_CELLS) return false;
  for (let i = 0; i < SUDOKU_CELLS; i++) {
    const v = board[i];
    if (v < 1 || v > 9) return false;
    if (solution && solution[i] !== v) return false;
  }
  return getConflicts(board).size === 0;
}

export function getHint(
  board: readonly number[],
  solution: readonly number[],
): { index: number; value: number } | null {
  let bestIndex = -1;
  let bestCandidates = 10;

  for (let i = 0; i < SUDOKU_CELLS; i++) {
    if (board[i] === solution[i]) continue;
    if (board[i] !== 0) {
      return { index: i, value: solution[i] };
    }
    let usedMask = 0;
    const peers = PEERS[i];
    for (let p = 0; p < peers.length; p++) {
      const pv = board[peers[p]];
      if (pv !== 0) usedMask |= 1 << (pv - 1);
    }
    const cand = POPCOUNT[ALL_MASK & ~usedMask];
    if (cand < bestCandidates) {
      bestCandidates = cand;
      bestIndex = i;
      if (cand <= 1) break;
    }
  }

  return bestIndex >= 0 ? { index: bestIndex, value: solution[bestIndex] } : null;
}

export function encodeValues(board: readonly number[]): string {
  return Array.from({ length: SUDOKU_CELLS }, (_, i) => {
    const v = board[i];
    return v >= 1 && v <= 9 ? String(v) : "0";
  }).join("");
}

export function decodeValues(
  values: string,
  givens: readonly number[],
): number[] {
  const out = givens.slice(0, SUDOKU_CELLS);
  if (typeof values !== "string" || values.length !== SUDOKU_CELLS) return out;
  for (let i = 0; i < SUDOKU_CELLS; i++) {
    if (givens[i] !== 0) continue;
    const ch = values.charCodeAt(i) - 48;
    out[i] = ch >= 1 && ch <= 9 ? ch : 0;
  }
  return out;
}

export function prunePeerNotes(
  notes: Record<string, number[]>,
  index: number,
  digit: number,
): Record<string, number[]> {
  const next: Record<string, number[]> = {};
  const peerSet = new Set(getPeers(index));
  peerSet.add(index);
  for (const [k, list] of Object.entries(notes)) {
    const cellIdx = Number(k);
    if (!Number.isInteger(cellIdx) || list.length === 0) continue;
    if (cellIdx === index) continue;
    if (peerSet.has(cellIdx)) {
      const filtered = list.filter((d) => d !== digit);
      if (filtered.length > 0) next[k] = filtered;
    } else {
      next[k] = list;
    }
  }
  return next;
}
