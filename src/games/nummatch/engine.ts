export const NUMMATCH_COLS = 9;
export const NUMMATCH_MAX_ADDS = 5;

export type NumMatchCoord = {
  r: number;
  c: number;
};

export type NumMatchSnapshot = {
  rows: number[][];
  addsLeft: number;
  score: number;
};

export type NumMatchState = {
  seed: number;
  rows: number[][];
  addsLeft: number;
  score: number;
  history: NumMatchSnapshot[];
};

export type NumMatchSave = {
  seed: number;
  rows: number[][];
  addsLeft: number;
  score: number;
};

export type NumMatchPair = [NumMatchCoord, NumMatchCoord];

function createRng(seed: number): () => number {
  let state = (Math.floor(seed) || 1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cloneRows(rows: number[][]): number[][] {
  return rows.map((row) => row.slice());
}

function clampSeed(seed: number): number {
  if (!Number.isFinite(seed)) return 1;
  const s = Math.floor(seed);
  if (s < 1) return 1;
  if (s > 256) return ((s - 1) % 256) + 1;
  return s;
}

export function collapseEmptyRows(rows: number[][]): {
  rows: number[][];
  collapsedCount: number;
} {
  const kept = rows
    .filter((row) => row.some((cell) => cell >= 1 && cell <= 9))
    .map((row) => row.slice());
  return {
    rows: kept,
    collapsedCount: rows.length - kept.length,
  };
}

export function generateStarterRows(seed: number): number[][] {
  const safeSeed = clampSeed(seed);
  const rand = createRng(safeSeed * 7919 + 17);
  // 3 or 4 rows of 9 digits (1..9), deterministic per seed
  const rowCount = safeSeed % 2 === 0 ? 4 : 3;
  const rows: number[][] = [];
  for (let r = 0; r < rowCount; r++) {
    const row: number[] = [];
    for (let c = 0; c < NUMMATCH_COLS; c++) {
      row.push(1 + Math.floor(rand() * 9));
    }
    rows.push(row);
  }
  // Ensure at least one immediate valid move exists on the starter board
  const tempState: NumMatchState = {
    seed: safeSeed,
    rows,
    addsLeft: NUMMATCH_MAX_ADDS,
    score: 0,
    history: [],
  };
  if (!findHint(tempState)) {
    const target = rows[0][0];
    rows[0][1] = rand() < 0.5 ? target : 10 - target;
  }
  return rows;
}

export function getPrintableNumMatch(seed: number): {
  seed: number;
  rows: number[][];
} {
  const safeSeed = clampSeed(seed);
  return {
    seed: safeSeed,
    rows: generateStarterRows(safeSeed),
  };
}

export function generateNumMatch(seed: number): NumMatchState {
  const safeSeed = clampSeed(seed);
  return {
    seed: safeSeed,
    rows: generateStarterRows(safeSeed),
    addsLeft: NUMMATCH_MAX_ADDS,
    score: 0,
    history: [],
  };
}

export function restoreNumMatch(save: NumMatchSave): NumMatchState {
  const safeSeed = clampSeed(save.seed);
  const sanitized = collapseEmptyRows(
    save.rows.map((row) =>
      row
        .slice(0, NUMMATCH_COLS)
        .map((n) => (Number.isInteger(n) && n >= 1 && n <= 9 ? n : 0)),
    ),
  ).rows;
  return {
    seed: safeSeed,
    rows: sanitized,
    addsLeft: Math.max(0, Math.min(NUMMATCH_MAX_ADDS, Math.floor(save.addsLeft))),
    score: Math.max(0, Math.floor(save.score)),
    history: [],
  };
}

export function serializeNumMatch(state: NumMatchState): NumMatchSave {
  return {
    seed: state.seed,
    rows: cloneRows(state.rows),
    addsLeft: state.addsLeft,
    score: state.score,
  };
}

export function countRemainingDigits(state: Pick<NumMatchState, "rows">): number {
  let count = 0;
  for (const row of state.rows) {
    for (const val of row) {
      if (val >= 1 && val <= 9) count++;
    }
  }
  return count;
}

export function isCleared(state: Pick<NumMatchState, "rows">): boolean {
  return countRemainingDigits(state) === 0;
}

function getDigit(rows: number[][], coord: NumMatchCoord): number {
  if (coord.r < 0 || coord.r >= rows.length) return 0;
  const row = rows[coord.r];
  if (coord.c < 0 || coord.c >= row.length) return 0;
  const val = row[coord.c];
  return val >= 1 && val <= 9 ? val : 0;
}

export function digitsMatch(a: number, b: number): boolean {
  if (a < 1 || a > 9 || b < 1 || b > 9) return false;
  return a === b || a + b === 10;
}

function isLineClear(
  rows: number[][],
  a: NumMatchCoord,
  b: NumMatchCoord,
  dr: number,
  dc: number,
): boolean {
  let r = a.r + dr;
  let c = a.c + dc;
  while (r !== b.r || c !== b.c) {
    if (r < 0 || r >= rows.length || c < 0 || c >= NUMMATCH_COLS) {
      return false;
    }
    if (c < rows[r].length && rows[r][c] >= 1 && rows[r][c] <= 9) {
      return false;
    }
    r += dr;
    c += dc;
  }
  return true;
}

function isReadingOrderAdjacent(
  rows: number[][],
  a: NumMatchCoord,
  b: NumMatchCoord,
): boolean {
  const idxA = a.r * NUMMATCH_COLS + a.c;
  const idxB = b.r * NUMMATCH_COLS + b.c;
  const start = Math.min(idxA, idxB);
  const end = Math.max(idxA, idxB);
  for (let idx = start + 1; idx < end; idx++) {
    const r = Math.floor(idx / NUMMATCH_COLS);
    const c = idx % NUMMATCH_COLS;
    if (r < rows.length && c < rows[r].length && rows[r][c] >= 1 && rows[r][c] <= 9) {
      return false;
    }
  }
  return true;
}

export function isValidPair(
  state: Pick<NumMatchState, "rows">,
  a: NumMatchCoord,
  b: NumMatchCoord,
): boolean {
  if (a.r === b.r && a.c === b.c) return false;
  const va = getDigit(state.rows, a);
  const vb = getDigit(state.rows, b);
  if (!digitsMatch(va, vb)) return false;

  const { rows } = state;

  // (a) Same row
  if (a.r === b.r) {
    const dc = b.c > a.c ? 1 : -1;
    if (isLineClear(rows, a, b, 0, dc)) return true;
  }

  // (b) Same column
  if (a.c === b.c) {
    const dr = b.r > a.r ? 1 : -1;
    if (isLineClear(rows, a, b, dr, 0)) return true;
  }

  // (c) Same diagonal (strictly within grid bounds, NO wraparound)
  const rowDiff = b.r - a.r;
  const colDiff = b.c - a.c;
  if (Math.abs(rowDiff) === Math.abs(colDiff) && rowDiff !== 0) {
    const dr = rowDiff > 0 ? 1 : -1;
    const dc = colDiff > 0 ? 1 : -1;
    if (isLineClear(rows, a, b, dr, dc)) return true;
  }

  // (d) Reading-order wrap (end of row r to start of row r+1, skipping cleared cells)
  if (isReadingOrderAdjacent(rows, a, b)) {
    return true;
  }

  return false;
}

function pairDistance(a: NumMatchCoord, b: NumMatchCoord): number {
  return Math.max(Math.abs(a.r - b.r), Math.abs(a.c - b.c));
}

export function clearPair(
  state: NumMatchState,
  a: NumMatchCoord,
  b: NumMatchCoord,
): { state: NumMatchState; cleared: boolean; collapsedRows: number } {
  if (!isValidPair(state, a, b)) {
    return { state, cleared: false, collapsedRows: 0 };
  }

  const snapshot: NumMatchSnapshot = {
    rows: cloneRows(state.rows),
    addsLeft: state.addsLeft,
    score: state.score,
  };

  const nextRows = cloneRows(state.rows);
  nextRows[a.r][a.c] = 0;
  nextRows[b.r][b.c] = 0;

  const { rows: collapsed, collapsedCount } = collapseEmptyRows(nextRows);
  const gapBonus = pairDistance(a, b) > 1 ? 4 : 1;
  const rowBonus = collapsedCount * 10;
  const clearBonus = collapsed.length === 0 ? 100 : 0;

  return {
    state: {
      ...state,
      rows: collapsed,
      score: state.score + gapBonus + rowBonus + clearBonus,
      history: [...state.history, snapshot],
    },
    cleared: true,
    collapsedRows: collapsedCount,
  };
}

export function addRow(state: NumMatchState): {
  state: NumMatchState;
  added: boolean;
} {
  if (state.addsLeft <= 0 || isCleared(state)) {
    return { state, added: false };
  }

  const active: number[] = [];
  for (const row of state.rows) {
    for (const val of row) {
      if (val >= 1 && val <= 9) active.push(val);
    }
  }
  if (active.length === 0) {
    return { state, added: false };
  }

  const snapshot: NumMatchSnapshot = {
    rows: cloneRows(state.rows),
    addsLeft: state.addsLeft,
    score: state.score,
  };

  const nextRows = cloneRows(state.rows);
  let cursor = 0;

  // If the last row is partial (< 9 columns), fill its remaining slots first
  if (nextRows.length > 0 && nextRows[nextRows.length - 1].length < NUMMATCH_COLS) {
    const last = nextRows[nextRows.length - 1];
    while (last.length < NUMMATCH_COLS && cursor < active.length) {
      last.push(active[cursor++]);
    }
  }

  while (cursor < active.length) {
    nextRows.push(active.slice(cursor, cursor + NUMMATCH_COLS));
    cursor += NUMMATCH_COLS;
  }

  return {
    state: {
      ...state,
      rows: nextRows,
      addsLeft: state.addsLeft - 1,
      history: [...state.history, snapshot],
    },
    added: true,
  };
}

export function undoNumMatch(state: NumMatchState): {
  state: NumMatchState;
  undone: boolean;
} {
  if (state.history.length === 0) {
    return { state, undone: false };
  }
  const prev = state.history[state.history.length - 1];
  return {
    state: {
      ...state,
      rows: cloneRows(prev.rows),
      addsLeft: prev.addsLeft,
      score: prev.score,
      history: state.history.slice(0, -1),
    },
    undone: true,
  };
}

export function findHint(state: Pick<NumMatchState, "rows">): NumMatchPair | null {
  const { rows } = state;
  const active: NumMatchCoord[] = [];
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r].length; c++) {
      const val = rows[r][c];
      if (val >= 1 && val <= 9) {
        active.push({ r, c });
      }
    }
  }

  for (let i = 0; i < active.length; i++) {
    const a = active[i];
    // Check reading-order successor
    if (i + 1 < active.length) {
      const next = active[i + 1];
      if (isValidPair(state, a, next)) return [a, next];
    }
    // Check orthogonal / diagonal neighbors from remaining active cells
    for (let j = i + 1; j < active.length; j++) {
      const b = active[j];
      const dr = Math.abs(a.r - b.r);
      const dc = Math.abs(a.c - b.c);
      if (a.r === b.r || a.c === b.c || dr === dc) {
        if (isValidPair(state, a, b)) return [a, b];
      }
    }
  }

  return null;
}

export function hasValidMoves(state: Pick<NumMatchState, "rows">): boolean {
  return findHint(state) !== null;
}

export function isStuck(state: Pick<NumMatchState, "rows" | "addsLeft">): boolean {
  return !isCleared(state) && state.addsLeft === 0 && !hasValidMoves(state);
}
