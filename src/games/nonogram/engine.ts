export type NonogramSize = 5 | 8 | 10;

export type NonogramCell = 0 | 1 | "x";

export type NonogramGrid = NonogramCell[][];

export type NonogramSave = {
  seed: number;
  size: NonogramSize;
  grid: string;
};

export type NonogramPuzzle = {
  seed: number;
  size: NonogramSize;
  solution: (0 | 1)[][];
  rowClues: number[][];
  colClues: number[][];
};

function createRng(seed: number): () => number {
  let state = (seed | 0) ^ 0x9e3779b9;
  if (state === 0) state = 0x6d2b79f5;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function normalizeSeed(seed: number): number {
  const n = Math.floor(Number.isFinite(seed) ? seed : 1);
  if (n < 1) return 1;
  if (n > 256) return ((n - 1) % 256) + 1;
  return n;
}

export function getRunClues(line: readonly (0 | 1 | NonogramCell)[]): number[] {
  const clues: number[] = [];
  let run = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === 1) {
      run++;
    } else if (run > 0) {
      clues.push(run);
      run = 0;
    }
  }
  if (run > 0) clues.push(run);
  return clues.length > 0 ? clues : [0];
}

export function cluesEqual(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function getColumn<T>(grid: readonly (readonly T[])[], col: number): T[] {
  const out: T[] = [];
  for (let r = 0; r < grid.length; r++) {
    out.push(grid[r][col]);
  }
  return out;
}

export function isLineSatisfied(
  line: readonly NonogramCell[],
  clues: readonly number[],
): boolean {
  return cluesEqual(getRunClues(line), clues);
}

export function isNonogramSolved(
  grid: readonly (readonly NonogramCell[])[],
  rowClues: readonly (readonly number[])[],
  colClues: readonly (readonly number[])[],
): boolean {
  const size = rowClues.length;
  if (grid.length !== size) return false;
  for (let r = 0; r < size; r++) {
    if (grid[r].length !== size) return false;
    if (!isLineSatisfied(grid[r], rowClues[r])) return false;
  }
  for (let c = 0; c < size; c++) {
    if (!isLineSatisfied(getColumn(grid, c), colClues[c])) return false;
  }
  return true;
}

/**
 * Exact bitmask constraint propagation for a single line of length <= 10.
 * Returns { ok, forcedOne, forcedZero }.
 */
function deduceLine(
  clues: readonly number[],
  len: number,
  knownOne: number,
  knownZero: number,
): { ok: boolean; forcedOne: number; forcedZero: number } {
  const fullMask = (1 << len) - 1;
  if (clues.length === 1 && clues[0] === 0) {
    if (knownOne !== 0) return { ok: false, forcedOne: 0, forcedZero: 0 };
    return { ok: true, forcedOne: 0, forcedZero: fullMask };
  }

  const k = clues.length;
  const suffixMin = new Array<number>(k + 1).fill(0);
  for (let i = k - 1; i >= 0; i--) {
    suffixMin[i] = clues[i] + (i === k - 1 ? 0 : 1 + suffixMin[i + 1]);
  }

  let andMask = fullMask;
  let orMask = 0;
  let validCount = 0;

  function place(idx: number, pos: number, curMask: number) {
    if (idx === k) {
      // Any remaining cells after pos must be 0 -> cannot conflict with knownOne
      const tailMask = fullMask ^ ((1 << pos) - 1);
      if ((tailMask & knownOne) !== 0) return;
      validCount++;
      andMask &= curMask;
      orMask |= curMask;
      return;
    }

    const blockLen = clues[idx];
    const maxStart = len - suffixMin[idx];
    const blockBits = (1 << blockLen) - 1;

    for (let start = pos; start <= maxStart; start++) {
      // Gap cells [pos .. start - 1] must all be 0
      if (start > pos) {
        const gapMask = ((1 << start) - 1) ^ ((1 << pos) - 1);
        if ((gapMask & knownOne) !== 0) {
          // Once a gap includes a knownOne, no later start can skip that knownOne!
          break;
        }
      }

      const shiftedBlock = blockBits << start;
      if ((shiftedBlock & knownZero) !== 0) continue;

      const afterBlock = start + blockLen;
      if (idx < k - 1) {
        // Mandatory separator zero at afterBlock
        if ((knownOne & (1 << afterBlock)) !== 0) continue;
        place(idx + 1, afterBlock + 1, curMask | shiftedBlock);
      } else {
        place(idx + 1, afterBlock, curMask | shiftedBlock);
      }
    }
  }

  place(0, 0, 0);
  if (validCount === 0) return { ok: false, forcedOne: 0, forcedZero: 0 };
  return {
    ok: true,
    forcedOne: andMask,
    forcedZero: (~orMask) & fullMask,
  };
}

/**
 * Checks whether a puzzle defined by rowClues & colClues can be uniquely
 * solved using pure line-by-line logical deduction.
 */
export function isLineSolvable(
  rowClues: readonly (readonly number[])[],
  colClues: readonly (readonly number[])[],
): boolean {
  const size = rowClues.length;
  const rowOne = new Uint16Array(size);
  const rowZero = new Uint16Array(size);
  const colOne = new Uint16Array(size);
  const colZero = new Uint16Array(size);

  let changed = true;
  while (changed) {
    changed = false;
    for (let r = 0; r < size; r++) {
      const res = deduceLine(rowClues[r], size, rowOne[r], rowZero[r]);
      if (!res.ok) return false;
      const newOnes = res.forcedOne & ~rowOne[r];
      const newZeros = res.forcedZero & ~rowZero[r];
      if (newOnes !== 0 || newZeros !== 0) {
        changed = true;
        rowOne[r] |= res.forcedOne;
        rowZero[r] |= res.forcedZero;
        for (let c = 0; c < size; c++) {
          const bit = 1 << c;
          if (newOnes & bit) colOne[c] |= 1 << r;
          if (newZeros & bit) colZero[c] |= 1 << r;
        }
      }
    }
    for (let c = 0; c < size; c++) {
      const res = deduceLine(colClues[c], size, colOne[c], colZero[c]);
      if (!res.ok) return false;
      const newOnes = res.forcedOne & ~colOne[c];
      const newZeros = res.forcedZero & ~colZero[c];
      if (newOnes !== 0 || newZeros !== 0) {
        changed = true;
        colOne[c] |= res.forcedOne;
        colZero[c] |= res.forcedZero;
        for (let r = 0; r < size; r++) {
          const bit = 1 << r;
          if (newOnes & bit) rowOne[r] |= 1 << c;
          if (newZeros & bit) rowZero[r] |= 1 << c;
        }
      }
    }
  }

  const fullMask = (1 << size) - 1;
  for (let r = 0; r < size; r++) {
    if ((rowOne[r] | rowZero[r]) !== fullMask) return false;
  }
  return true;
}

function buildClues(solution: readonly (readonly (0 | 1)[])[]) {
  const size = solution.length;
  const rowClues: number[][] = [];
  const colClues: number[][] = [];
  for (let r = 0; r < size; r++) {
    rowClues.push(getRunClues(solution[r]));
  }
  for (let c = 0; c < size; c++) {
    colClues.push(getRunClues(getColumn(solution, c)));
  }
  return { rowClues, colClues };
}

function hasNonEmptyLines(
  rowClues: readonly (readonly number[])[],
  colClues: readonly (readonly number[])[],
): boolean {
  for (let i = 0; i < rowClues.length; i++) {
    if (rowClues[i].length === 1 && rowClues[i][0] === 0) return false;
    if (colClues[i].length === 1 && colClues[i][0] === 0) return false;
  }
  return true;
}

function sampleCandidate(
  size: NonogramSize,
  rng: () => number,
): (0 | 1)[][] {
  const grid: (0 | 1)[][] = Array.from({ length: size }, () =>
    new Array<0 | 1>(size).fill(0),
  );
  // Slight run cohesion avoids 2x2 checkerboards and makes puzzles readable & line-solvable
  const baseDensity = size === 5 ? 0.58 : size === 8 ? 0.6 : 0.62;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      let p = baseDensity;
      if (c > 0 && grid[r][c - 1] === 1) p += 0.14;
      if (r > 0 && grid[r - 1][c] === 1) p += 0.1;
      // Strongly discourage creating an alternating 2x2 switch square
      if (r > 0 && c > 0) {
        const tl = grid[r - 1][c - 1];
        const tr = grid[r - 1][c];
        const bl = grid[r][c - 1];
        if (tl === 1 && tr === 0 && bl === 0) p = 0.08;
        if (tl === 0 && tr === 1 && bl === 1) p = 0.92;
      }
      grid[r][c] = rng() < p ? 1 : 0;
    }
  }
  return grid;
}

function fallbackCandidate(
  size: NonogramSize,
  rng: () => number,
): (0 | 1)[][] {
  // Deterministic sculpted fallback guaranteed line-solvable (anchor border + interior motif)
  const grid: (0 | 1)[][] = Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (__, c) => {
      if (r === 0 || c === 0) return r + c < size ? 1 : 0;
      return r <= c && (r + c) % 3 !== 0 ? 1 : 0;
    }),
  );
  // Permute rows/cols deterministically (row/col swaps preserve line-solvability!)
  for (let i = size - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = grid[i];
    grid[i] = grid[j];
    grid[j] = tmp;
  }
  for (let i = size - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    for (let r = 0; r < size; r++) {
      const tmp = grid[r][i];
      grid[r][i] = grid[r][j];
      grid[r][j] = tmp;
    }
  }
  return grid;
}

export function generateNonogram(
  seed: number,
  size: NonogramSize = 8,
): NonogramPuzzle {
  const s = normalizeSeed(seed);
  const rng = createRng((s * 7919) ^ (size * 104729));

  for (let attempt = 0; attempt < 48; attempt++) {
    const solution = sampleCandidate(size, rng);
    const { rowClues, colClues } = buildClues(solution);
    if (!hasNonEmptyLines(rowClues, colClues)) continue;
    if (isLineSolvable(rowClues, colClues)) {
      return { seed: s, size, solution, rowClues, colClues };
    }
  }

  const solution = fallbackCandidate(size, rng);
  const { rowClues, colClues } = buildClues(solution);
  return { seed: s, size, solution, rowClues, colClues };
}

export function createEmptyGrid(size: NonogramSize): NonogramGrid {
  return Array.from({ length: size }, () => new Array<NonogramCell>(size).fill(0));
}

export function cloneNonogramGrid(grid: readonly (readonly NonogramCell[])[]): NonogramGrid {
  return grid.map((row) => [...row]);
}

export function serializeNonogramGrid(grid: readonly (readonly NonogramCell[])[]): string {
  return grid.map((row) => row.join("")).join("");
}

export function deserializeNonogramGrid(
  raw: string,
  size: NonogramSize,
): NonogramGrid | null {
  if (typeof raw !== "string" || raw.length !== size * size) return null;
  if (!/^[01x]+$/.test(raw)) return null;
  const grid: NonogramGrid = [];
  for (let r = 0; r < size; r++) {
    const row: NonogramCell[] = [];
    for (let c = 0; c < size; c++) {
      const ch = raw[r * size + c];
      row.push(ch === "1" ? 1 : ch === "x" ? "x" : 0);
    }
    grid.push(row);
  }
  return grid;
}

export function countFilledCells(grid: readonly (readonly NonogramCell[])[]): number {
  let count = 0;
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      if (grid[r][c] === 1) count++;
    }
  }
  return count;
}

export function countCluesTotal(clues: readonly (readonly number[])[]): number {
  let total = 0;
  for (let i = 0; i < clues.length; i++) {
    for (let j = 0; j < clues[i].length; j++) {
      total += clues[i][j];
    }
  }
  return total;
}

export function gridsEqual(
  a: readonly (readonly NonogramCell[])[],
  b: readonly (readonly NonogramCell[])[],
): boolean {
  if (a.length !== b.length) return false;
  for (let r = 0; r < a.length; r++) {
    if (a[r].length !== b[r].length) return false;
    for (let c = 0; c < a[r].length; c++) {
      if (a[r][c] !== b[r][c]) return false;
    }
  }
  return true;
}
