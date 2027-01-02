export type FlowSize = 5 | 6 | 7;

export type FlowPair = {
  id: number;
  label: string;
  color: string;
  start: number;
  end: number;
};

export type FlowState = {
  seed: number;
  size: FlowSize;
  pairs: FlowPair[];
  solution: Record<string, number[]>;
  paths: Record<string, number[]>;
  activePairId: number | null;
  history: Record<string, number[]>[];
};

export type FlowSave = {
  seed: number;
  size: FlowSize;
  paths: Record<string, number[]>;
};

export const FLOW_LABELS = ["A", "B", "C", "D", "E", "F", "G"] as const;

export const FLOW_COLORS = [
  "#f08c55", // rust-orange
  "#f2c45a", // accent-gold
  "#56c2b0", // teal
  "#b39ef5", // lavender
  "#eb6b75", // crimson
  "#a3cf62", // olive
  "#68b5f2", // sky
] as const;

function createRng(seed: number): () => number {
  let state = (Math.floor(seed) || 1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampSeed(seed: number): number {
  if (!Number.isFinite(seed)) return 1;
  const s = Math.floor(seed);
  if (s < 1) return 1;
  if (s > 256) return ((s - 1) % 256) + 1;
  return s;
}

export function clonePaths(
  paths: Record<string, number[]>,
): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [k, v] of Object.entries(paths)) {
    if (v.length > 0) out[k] = v.slice();
  }
  return out;
}

export function pathsEqual(
  a: Record<string, number[]>,
  b: Record<string, number[]>,
): boolean {
  const keysA = Object.keys(a).filter((k) => a[k]?.length > 0);
  const keysB = Object.keys(b).filter((k) => b[k]?.length > 0);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    const va = a[k];
    const vb = b[k];
    if (!vb || va.length !== vb.length) return false;
    for (let i = 0; i < va.length; i++) {
      if (va[i] !== vb[i]) return false;
    }
  }
  return true;
}

export function isOrthogonal(a: number, b: number, size: number): boolean {
  if (a < 0 || b < 0 || a >= size * size || b >= size * size) return false;
  const ra = Math.floor(a / size);
  const ca = a % size;
  const rb = Math.floor(b / size);
  const cb = b % size;
  return Math.abs(ra - rb) + Math.abs(ca - cb) === 1;
}

function manhattan(a: number, b: number, size: number): number {
  const ra = Math.floor(a / size);
  const ca = a % size;
  const rb = Math.floor(b / size);
  const cb = b % size;
  return Math.abs(ra - rb) + Math.abs(ca - cb);
}

function reverseSlice(arr: number[], start: number, end: number): void {
  let l = start;
  let r = end;
  while (l < r) {
    const tmp = arr[l];
    arr[l] = arr[r];
    arr[r] = tmp;
    l++;
    r--;
  }
}

function buildHamiltonianPath(size: FlowSize, rand: () => number): number[] {
  const total = size * size;
  const path: number[] = [];
  const transpose = rand() < 0.5;
  for (let r = 0; r < size; r++) {
    for (let cStep = 0; cStep < size; cStep++) {
      const c = r % 2 === 0 ? cStep : size - 1 - cStep;
      const cell = transpose ? c * size + r : r * size + c;
      path.push(cell);
    }
  }
  if (rand() < 0.5) path.reverse();

  // Apply backbite mutations to create organic, winding Hamiltonian paths
  const pos = new Int32Array(total);
  for (let i = 0; i < total; i++) pos[path[i]] = i;

  const cands = new Int32Array(4);
  const steps = total * 3;
  for (let step = 0; step < steps; step++) {
    const fromStart = rand() < 0.5;
    const endCell = fromStart ? path[0] : path[total - 1];
    const r = Math.floor(endCell / size);
    const c = endCell % size;
    let candCount = 0;

    if (r > 0) {
      const idx = pos[(r - 1) * size + c];
      if (fromStart ? idx > 1 : idx < total - 2) cands[candCount++] = idx;
    }
    if (r + 1 < size) {
      const idx = pos[(r + 1) * size + c];
      if (fromStart ? idx > 1 : idx < total - 2) cands[candCount++] = idx;
    }
    if (c > 0) {
      const idx = pos[r * size + (c - 1)];
      if (fromStart ? idx > 1 : idx < total - 2) cands[candCount++] = idx;
    }
    if (c + 1 < size) {
      const idx = pos[r * size + (c + 1)];
      if (fromStart ? idx > 1 : idx < total - 2) cands[candCount++] = idx;
    }
    if (candCount === 0) continue;

    const k = cands[Math.floor(rand() * candCount)];
    if (fromStart) {
      reverseSlice(path, 0, k - 1);
      for (let i = 0; i < k; i++) pos[path[i]] = i;
    } else {
      reverseSlice(path, k + 1, total - 1);
      for (let i = k + 1; i < total; i++) pos[path[i]] = i;
    }
  }

  return path;
}

function pairCountForSize(size: FlowSize): number {
  if (size === 5) return 5;
  if (size === 6) return 6;
  return 7;
}

function countBendsRange(
  path: number[],
  start: number,
  len: number,
  size: number,
): number {
  if (len < 3) return 0;
  let bends = 0;
  const end = start + len - 1;
  for (let i = start + 1; i < end; i++) {
    const r0 = Math.floor(path[i - 1] / size);
    const c0 = path[i - 1] % size;
    const r1 = Math.floor(path[i] / size);
    const c1 = path[i] % size;
    const r2 = Math.floor(path[i + 1] / size);
    const c2 = path[i + 1] % size;
    if (r1 - r0 !== r2 - r1 || c1 - c0 !== c2 - c1) bends++;
  }
  return bends;
}

function partitionHamiltonianPath(
  path: number[],
  size: FlowSize,
  pairCount: number,
  rand: () => number,
): number[][] {
  const total = path.length;
  const minLen = 3;
  const spare = total - pairCount * minLen;

  let bestLengths: number[] | null = null;
  let bestScore = -Infinity;
  const lengths = new Array<number>(pairCount);

  for (let trial = 0; trial < 20; trial++) {
    lengths.fill(minLen);
    for (let s = 0; s < spare; s++) {
      let idx = Math.floor(rand() * pairCount);
      if (lengths[idx] > minLen + 5 && rand() < 0.6) {
        idx = Math.floor(rand() * pairCount);
      }
      lengths[idx]++;
    }

    let cursor = 0;
    let adjacentEndpoints = 0;
    let bendsTotal = 0;
    let maxLen = 0;
    for (let i = 0; i < pairCount; i++) {
      const len = lengths[i];
      if (manhattan(path[cursor], path[cursor + len - 1], size) <= 1) {
        adjacentEndpoints++;
      }
      bendsTotal += countBendsRange(path, cursor, len, size);
      if (len > maxLen) maxLen = len;
      cursor += len;
    }

    const score =
      (adjacentEndpoints === 0 ? 1000 : -adjacentEndpoints * 200) +
      bendsTotal * 6 -
      maxLen * 4;
    if (score > bestScore) {
      bestScore = score;
      bestLengths = lengths.slice();
    }
  }

  const segments: number[][] = [];
  let cursor = 0;
  for (let i = 0; i < pairCount; i++) {
    const len = bestLengths![i];
    segments.push(path.slice(cursor, cursor + len));
    cursor += len;
  }
  return segments;
}

export function generateFlow(seed: number, size: FlowSize = 5): FlowState {
  const safeSeed = clampSeed(seed);
  const pairCount = pairCountForSize(size);
  const rand = createRng(safeSeed * 104729 + size * 997 + 31);

  let bestSegments: number[][] | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const hamiltonian = buildHamiltonianPath(size, rand);
    const segments = partitionHamiltonianPath(hamiltonian, size, pairCount, rand);
    const hasAdj = segments.some(
      (seg) => manhattan(seg[0], seg[seg.length - 1], size) <= 1,
    );
    bestSegments = segments;
    if (!hasAdj) break;
  }

  const segments = bestSegments!;
  const pairs: FlowPair[] = [];
  const solution: Record<string, number[]> = {};

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    pairs.push({
      id: i,
      label: FLOW_LABELS[i],
      color: FLOW_COLORS[i],
      start: seg[0],
      end: seg[seg.length - 1],
    });
    solution[String(i)] = seg.slice();
  }

  return {
    seed: safeSeed,
    size,
    pairs,
    solution,
    paths: {},
    activePairId: null,
    history: [],
  };
}

export function getPrintableFlow(
  seed: number,
  size: FlowSize = 5,
): { seed: number; size: FlowSize; pairs: FlowPair[] } {
  const state = generateFlow(seed, size);
  return {
    seed: state.seed,
    size: state.size,
    pairs: state.pairs,
  };
}

export function restoreFlow(save: FlowSave): FlowState {
  const base = generateFlow(save.seed, save.size);
  const cleanPaths: Record<string, number[]> = {};
  const occupied = new Set<number>();
  const endpointOwner = new Map<number, number>();
  for (const p of base.pairs) {
    endpointOwner.set(p.start, p.id);
    endpointOwner.set(p.end, p.id);
  }

  for (const p of base.pairs) {
    const key = String(p.id);
    const raw = save.paths[key];
    if (!Array.isArray(raw) || raw.length === 0) continue;
    if (raw[0] !== p.start && raw[0] !== p.end) continue;

    let valid = true;
    const seenLocal = new Set<number>();
    for (let i = 0; i < raw.length; i++) {
      const cell = raw[i];
      if (!Number.isInteger(cell) || cell < 0 || cell >= base.size * base.size) {
        valid = false;
        break;
      }
      if (seenLocal.has(cell) || occupied.has(cell)) {
        valid = false;
        break;
      }
      const owner = endpointOwner.get(cell);
      if (owner !== undefined && owner !== p.id) {
        valid = false;
        break;
      }
      if (i > 0 && !isOrthogonal(raw[i - 1], cell, base.size)) {
        valid = false;
        break;
      }
      seenLocal.add(cell);
    }

    if (valid) {
      cleanPaths[key] = raw.slice();
      for (const c of raw) occupied.add(c);
    }
  }

  return {
    ...base,
    paths: cleanPaths,
  };
}

export function serializeFlow(state: FlowState): FlowSave {
  return {
    seed: state.seed,
    size: state.size,
    paths: clonePaths(state.paths),
  };
}

export function findEndpointPair(
  state: Pick<FlowState, "pairs">,
  cell: number,
): FlowPair | undefined {
  return state.pairs.find((p) => p.start === cell || p.end === cell);
}

export function findPathAtCell(
  state: Pick<FlowState, "paths">,
  cell: number,
): { pairId: number; index: number } | null {
  for (const [key, path] of Object.entries(state.paths)) {
    const idx = path.indexOf(cell);
    if (idx !== -1) {
      return { pairId: Number(key), index: idx };
    }
  }
  return null;
}

export function isPairConnected(
  pair: FlowPair,
  path: number[] | undefined,
): boolean {
  if (!path || path.length < 2) return false;
  const first = path[0];
  const last = path[path.length - 1];
  return (
    (first === pair.start && last === pair.end) ||
    (first === pair.end && last === pair.start)
  );
}

export function countConnectedPairs(state: Pick<FlowState, "pairs" | "paths">): number {
  let count = 0;
  for (const pair of state.pairs) {
    if (isPairConnected(pair, state.paths[String(pair.id)])) {
      count++;
    }
  }
  return count;
}

export function countCoveredCells(
  state: Pick<FlowState, "size" | "paths">,
): number {
  const covered = new Set<number>();
  for (const path of Object.values(state.paths)) {
    for (const cell of path) {
      if (cell >= 0 && cell < state.size * state.size) {
        covered.add(cell);
      }
    }
  }
  return covered.size;
}

export function isFlowWon(
  state: Pick<FlowState, "size" | "pairs" | "paths">,
): boolean {
  return (
    countConnectedPairs(state) === state.pairs.length &&
    countCoveredCells(state) === state.size * state.size
  );
}

export function startAtCell(
  state: FlowState,
  cell: number,
  recordHistory = true,
): FlowState {
  const endpointPair = findEndpointPair(state, cell);
  if (endpointPair) {
    const nextPaths = clonePaths(state.paths);
    nextPaths[String(endpointPair.id)] = [cell];
    const changed = !pathsEqual(state.paths, nextPaths);
    return {
      ...state,
      paths: nextPaths,
      activePairId: endpointPair.id,
      history:
        recordHistory && changed
          ? [...state.history, clonePaths(state.paths)]
          : state.history,
    };
  }

  const occupant = findPathAtCell(state, cell);
  if (occupant) {
    const nextPaths = clonePaths(state.paths);
    const key = String(occupant.pairId);
    const truncated = nextPaths[key].slice(0, occupant.index + 1);
    nextPaths[key] = truncated;
    const changed = !pathsEqual(state.paths, nextPaths);
    return {
      ...state,
      paths: nextPaths,
      activePairId: occupant.pairId,
      history:
        recordHistory && changed
          ? [...state.history, clonePaths(state.paths)]
          : state.history,
    };
  }

  return {
    ...state,
    activePairId: null,
  };
}

export function stepPipeToCell(
  state: FlowState,
  targetCell: number,
  recordHistory = true,
): { state: FlowState; stepped: boolean } {
  if (state.activePairId === null) {
    return { state, stepped: false };
  }
  const pair = state.pairs.find((p) => p.id === state.activePairId);
  if (!pair) return { state, stepped: false };

  const key = String(pair.id);
  const currentPath = state.paths[key] ?? [];
  if (currentPath.length === 0) return { state, stepped: false };

  const tip = currentPath[currentPath.length - 1];
  if (targetCell === tip) return { state, stepped: false };

  if (!isOrthogonal(tip, targetCell, state.size)) {
    return { state, stepped: false };
  }

  // Backtracking onto own path
  const ownIdx = currentPath.indexOf(targetCell);
  if (ownIdx !== -1) {
    const nextPaths = clonePaths(state.paths);
    nextPaths[key] = currentPath.slice(0, ownIdx + 1);
    return {
      state: {
        ...state,
        paths: nextPaths,
        history: recordHistory
          ? [...state.history, clonePaths(state.paths)]
          : state.history,
      },
      stepped: true,
    };
  }

  // Cannot extend beyond a completed pair
  if (isPairConnected(pair, currentPath)) {
    return { state, stepped: false };
  }

  // Cannot step onto another pair's endpoint
  const endpointOwner = findEndpointPair(state, targetCell);
  if (endpointOwner && endpointOwner.id !== pair.id) {
    return { state, stepped: false };
  }

  const nextPaths = clonePaths(state.paths);

  // Truncate any opponent pipe crossed at targetCell cleanly
  const occupant = findPathAtCell({ paths: nextPaths }, targetCell);
  if (occupant && occupant.pairId !== pair.id) {
    const oppKey = String(occupant.pairId);
    const truncated = nextPaths[oppKey].slice(0, occupant.index);
    if (truncated.length === 0) {
      delete nextPaths[oppKey];
    } else {
      nextPaths[oppKey] = truncated;
    }
  }

  nextPaths[key] = [...currentPath, targetCell];
  return {
    state: {
      ...state,
      paths: nextPaths,
      history: recordHistory
        ? [...state.history, clonePaths(state.paths)]
        : state.history,
    },
    stepped: true,
  };
}

export function tapCell(state: FlowState, cell: number): FlowState {
  // If an active pipe can orthogonally step (or backtrack / complete) to `cell`, do that!
  if (state.activePairId !== null) {
    const activePair = state.pairs.find((p) => p.id === state.activePairId);
    const activePath = state.paths[String(state.activePairId)] ?? [];
    if (activePair && activePath.length > 0) {
      const tip = activePath[activePath.length - 1];
      if (isOrthogonal(tip, cell, state.size)) {
        const res = stepPipeToCell(state, cell, true);
        if (res.stepped) {
          const updatedPath = res.state.paths[String(activePair.id)];
          return {
            ...res.state,
            activePairId: isPairConnected(activePair, updatedPath)
              ? null
              : activePair.id,
          };
        }
      }
      // Also allow tapping an earlier non-adjacent cell on the same path to backtrack there
      const ownIdx = activePath.indexOf(cell);
      if (ownIdx !== -1 && ownIdx < activePath.length - 1) {
        const nextPaths = clonePaths(state.paths);
        nextPaths[String(activePair.id)] = activePath.slice(0, ownIdx + 1);
        return {
          ...state,
          paths: nextPaths,
          history: [...state.history, clonePaths(state.paths)],
        };
      }
    }
  }

  // Otherwise start or select at `cell`
  return startAtCell(state, cell, true);
}

export function undoFlow(state: FlowState): { state: FlowState; undone: boolean } {
  if (state.history.length === 0) {
    return { state, undone: false };
  }
  const prevPaths = state.history[state.history.length - 1];
  return {
    state: {
      ...state,
      paths: clonePaths(prevPaths),
      activePairId: null,
      history: state.history.slice(0, -1),
    },
    undone: true,
  };
}

export function clearFlow(state: FlowState): FlowState {
  if (Object.keys(state.paths).length === 0) {
    return { ...state, activePairId: null };
  }
  return {
    ...state,
    paths: {},
    activePairId: null,
    history: [...state.history, clonePaths(state.paths)],
  };
}
