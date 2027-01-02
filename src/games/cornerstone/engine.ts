export const BOARD_SIZE = 20;
export const TOTAL_PIECES = 21;
export const TOTAL_SQUARES = 89;

export type SeatCount = 2 | 3 | 4;

export const STARTING_CORNERS: readonly [number, number][] = [
  [0, 0],
  [19, 19],
  [0, 19],
  [19, 0],
];

export type Coord = readonly [number, number];

export type PieceOrientation = {
  cells: Coord[];
  height: number;
  width: number;
};

export type PolyominoDef = {
  id: string; // "p01" .. "p21"
  name: string;
  size: number;
  baseCells: Coord[];
  orientations: PieceOrientation[];
};

const RAW_PIECES: { id: string; name: string; cells: Coord[] }[] = [
  // Size 1 (1)
  { id: "p01", name: "I1", cells: [[0, 0]] },
  // Size 2 (1)
  { id: "p02", name: "I2", cells: [[0, 0], [0, 1]] },
  // Size 3 (2)
  { id: "p03", name: "I3", cells: [[0, 0], [0, 1], [0, 2]] },
  { id: "p04", name: "V3", cells: [[0, 0], [1, 0], [1, 1]] },
  // Size 4 (5)
  { id: "p05", name: "I4", cells: [[0, 0], [0, 1], [0, 2], [0, 3]] },
  { id: "p06", name: "O4", cells: [[0, 0], [0, 1], [1, 0], [1, 1]] },
  { id: "p07", name: "T4", cells: [[0, 0], [0, 1], [0, 2], [1, 1]] },
  { id: "p08", name: "L4", cells: [[0, 0], [1, 0], [2, 0], [2, 1]] },
  { id: "p09", name: "Z4", cells: [[0, 0], [0, 1], [1, 1], [1, 2]] },
  // Size 5 (12)
  { id: "p10", name: "F5", cells: [[0, 1], [0, 2], [1, 0], [1, 1], [2, 1]] },
  { id: "p11", name: "I5", cells: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]] },
  { id: "p12", name: "L5", cells: [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1]] },
  { id: "p13", name: "N5", cells: [[0, 1], [1, 0], [1, 1], [2, 0], [3, 0]] },
  { id: "p14", name: "P5", cells: [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0]] },
  { id: "p15", name: "T5", cells: [[0, 0], [0, 1], [0, 2], [1, 1], [2, 1]] },
  { id: "p16", name: "U5", cells: [[0, 0], [0, 2], [1, 0], [1, 1], [1, 2]] },
  { id: "p17", name: "V5", cells: [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]] },
  { id: "p18", name: "W5", cells: [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2]] },
  { id: "p19", name: "X5", cells: [[0, 1], [1, 0], [1, 1], [1, 2], [2, 1]] },
  { id: "p20", name: "Y5", cells: [[0, 1], [1, 0], [1, 1], [2, 1], [3, 1]] },
  { id: "p21", name: "Z5", cells: [[0, 0], [0, 1], [1, 1], [2, 1], [2, 2]] },
];

export function normalizeCells(cells: readonly Coord[]): PieceOrientation {
  let minR = Infinity;
  let minC = Infinity;
  let maxR = -Infinity;
  let maxC = -Infinity;
  for (const [r, c] of cells) {
    if (r < minR) minR = r;
    if (c < minC) minC = c;
    if (r > maxR) maxR = r;
    if (c > maxC) maxC = c;
  }
  const shifted = cells
    .map(([r, c]): Coord => [r - minR, c - minC])
    .sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));
  return {
    cells: shifted,
    height: maxR - minR + 1,
    width: maxC - minC + 1,
  };
}

export function cellsSignature(cells: readonly Coord[]): string {
  return cells.map(([r, c]) => `${r},${c}`).join(";");
}

function rotateCellsCW(cells: readonly Coord[]): Coord[] {
  return cells.map(([r, c]) => [c, -r]);
}

function flipCellsH(cells: readonly Coord[]): Coord[] {
  return cells.map(([r, c]) => [r, -c]);
}

function buildOrientations(base: readonly Coord[]): PieceOrientation[] {
  const seen = new Set<string>();
  const out: PieceOrientation[] = [];

  for (const flipped of [false, true]) {
    let cur: Coord[] = flipped ? flipCellsH(base) : [...base];
    for (let rot = 0; rot < 4; rot++) {
      const norm = normalizeCells(cur);
      const sig = cellsSignature(norm.cells);
      if (!seen.has(sig)) {
        seen.add(sig);
        out.push(norm);
      }
      cur = rotateCellsCW(cur);
    }
  }
  return out;
}

export const POLYOMINOES: readonly PolyominoDef[] = RAW_PIECES.map((raw) => ({
  id: raw.id,
  name: raw.name,
  size: raw.cells.length,
  baseCells: raw.cells,
  orientations: buildOrientations(raw.cells),
}));

export const POLYOMINO_MAP: Readonly<Record<string, PolyominoDef>> =
  Object.fromEntries(POLYOMINOES.map((p) => [p.id, p]));

export function rotateOrientation(pieceId: string, oIdx: number): number {
  const def = POLYOMINO_MAP[pieceId];
  if (!def) return 0;
  const cur = def.orientations[oIdx] ?? def.orientations[0];
  const rotated = normalizeCells(rotateCellsCW(cur.cells));
  const sig = cellsSignature(rotated.cells);
  const found = def.orientations.findIndex((o) => cellsSignature(o.cells) === sig);
  return found >= 0 ? found : (oIdx + 1) % def.orientations.length;
}

export function flipOrientation(pieceId: string, oIdx: number): number {
  const def = POLYOMINO_MAP[pieceId];
  if (!def) return 0;
  const cur = def.orientations[oIdx] ?? def.orientations[0];
  const flipped = normalizeCells(flipCellsH(cur.cells));
  const sig = cellsSignature(flipped.cells);
  const found = def.orientations.findIndex((o) => cellsSignature(o.cells) === sig);
  return found >= 0 ? found : oIdx;
}

export type CornerstoneState = {
  seats: SeatCount;
  board: number[]; // length 400; -1 = empty, 0..3 = seat index
  turn: number; // active seat 0..seats-1
  usedPieces: string[][]; // per seat, array of used piece IDs
  lastPiece: (string | null)[]; // per seat, last placed piece ID
  placedSquares: number[]; // per seat, count of squares placed
  blocked: boolean[]; // per seat, whether seat has no legal moves
  moves: string[];
  scores: number[];
  done: boolean;
  winners: number[];
};

export type PlacementCheck =
  | { ok: true; cells: [number, number][] }
  | { ok: false; reason: string };

export function parseCornerstoneMove(move: string):
  | { type: "pass" }
  | { type: "place"; pieceId: string; orientation: number; row: number; col: number }
  | null {
  if (move === "pass") return { type: "pass" };
  const m = /^(p(?:0[1-9]|1[0-9]|2[01])):o([0-7]):r(\d{1,2}):c(\d{1,2})$/.exec(
    move.trim(),
  );
  if (!m) return null;
  const pieceId = m[1];
  const orientation = Number(m[2]);
  const row = Number(m[3]);
  const col = Number(m[4]);
  const def = POLYOMINO_MAP[pieceId];
  if (!def || orientation >= def.orientations.length) return null;
  if (row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE) return null;
  return { type: "place", pieceId, orientation, row, col };
}

export function encodeCornerstoneMove(
  pieceId: string,
  orientation: number,
  row: number,
  col: number,
): string {
  return `${pieceId}:o${orientation}:r${row}:c${col}`;
}

export function checkPlacement(
  state: Pick<CornerstoneState, "board" | "usedPieces" | "placedSquares">,
  seat: number,
  pieceId: string,
  orientation: number,
  row: number,
  col: number,
): PlacementCheck {
  const def = POLYOMINO_MAP[pieceId];
  if (!def) return { ok: false, reason: "Unknown piece" };
  if (state.usedPieces[seat]?.includes(pieceId)) {
    return { ok: false, reason: "Piece already used" };
  }
  const orient = def.orientations[orientation];
  if (!orient) return { ok: false, reason: "Invalid orientation" };

  const absCells: [number, number][] = [];
  for (const [dr, dc] of orient.cells) {
    const r = row + dr;
    const c = col + dc;
    if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) {
      return { ok: false, reason: "Out of bounds" };
    }
    if (state.board[r * BOARD_SIZE + c] !== -1) {
      return { ok: false, reason: "Overlaps piece" };
    }
    absCells.push([r, c]);
  }

  const isFirstMove = state.placedSquares[seat] === 0;
  if (isFirstMove) {
    const [sr, sc] = STARTING_CORNERS[seat];
    const coversCorner = absCells.some(([r, c]) => r === sr && c === sc);
    if (!coversCorner) {
      return { ok: false, reason: `Cover corner (${sr + 1},${sc + 1})` };
    }
    return { ok: true, cells: absCells };
  }

  let touchesDiagonal = false;
  for (const [r, c] of absCells) {
    // Orthogonal check against own color
    const orthoDirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    for (const [dr, dc] of orthoDirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (
        nr >= 0 &&
        nr < BOARD_SIZE &&
        nc >= 0 &&
        nc < BOARD_SIZE &&
        state.board[nr * BOARD_SIZE + nc] === seat
      ) {
        return { ok: false, reason: "Touches own edge" };
      }
    }

    // Diagonal check against own color
    if (!touchesDiagonal) {
      const diagDirs = [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ];
      for (const [dr, dc] of diagDirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (
          nr >= 0 &&
          nr < BOARD_SIZE &&
          nc >= 0 &&
          nc < BOARD_SIZE &&
          state.board[nr * BOARD_SIZE + nc] === seat
        ) {
          touchesDiagonal = true;
          break;
        }
      }
    }
  }

  if (!touchesDiagonal) {
    return { ok: false, reason: "Touch own corner" };
  }

  return { ok: true, cells: absCells };
}

export function getCandidateAnchors(
  board: readonly number[],
  seat: number,
  placedSquares: number,
): [number, number][] {
  if (placedSquares === 0) {
    return [STARTING_CORNERS[seat]];
  }
  const candidates: [number, number][] = [];
  const seen = new Uint8Array(BOARD_SIZE * BOARD_SIZE);

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r * BOARD_SIZE + c] !== -1) continue;
      // Must be diagonally adjacent to own color and NOT orthogonally adjacent to own color
      let hasDiag = false;
      let hasOrtho = false;

      if (r > 0 && board[(r - 1) * BOARD_SIZE + c] === seat) hasOrtho = true;
      if (r < BOARD_SIZE - 1 && board[(r + 1) * BOARD_SIZE + c] === seat) hasOrtho = true;
      if (c > 0 && board[r * BOARD_SIZE + (c - 1)] === seat) hasOrtho = true;
      if (c < BOARD_SIZE - 1 && board[r * BOARD_SIZE + (c + 1)] === seat) hasOrtho = true;
      if (hasOrtho) continue;

      if (r > 0 && c > 0 && board[(r - 1) * BOARD_SIZE + (c - 1)] === seat) hasDiag = true;
      if (r > 0 && c < BOARD_SIZE - 1 && board[(r - 1) * BOARD_SIZE + (c + 1)] === seat) hasDiag = true;
      if (r < BOARD_SIZE - 1 && c > 0 && board[(r + 1) * BOARD_SIZE + (c - 1)] === seat) hasDiag = true;
      if (r < BOARD_SIZE - 1 && c < BOARD_SIZE - 1 && board[(r + 1) * BOARD_SIZE + (c + 1)] === seat) hasDiag = true;

      if (hasDiag && !seen[r * BOARD_SIZE + c]) {
        seen[r * BOARD_SIZE + c] = 1;
        candidates.push([r, c]);
      }
    }
  }
  return candidates;
}

export function seatHasLegalMove(
  state: Pick<CornerstoneState, "board" | "usedPieces" | "placedSquares">,
  seat: number,
): boolean {
  const used = new Set(state.usedPieces[seat]);
  if (used.size >= TOTAL_PIECES) return false;
  const anchors = getCandidateAnchors(
    state.board,
    seat,
    state.placedSquares[seat],
  );
  if (anchors.length === 0) return false;

  // Check smallest pieces first for fast early exit
  for (const def of POLYOMINOES) {
    if (used.has(def.id)) continue;
    for (let o = 0; o < def.orientations.length; o++) {
      const orient = def.orientations[o];
      for (const [ar, ac] of anchors) {
        for (const [dr, dc] of orient.cells) {
          const row = ar - dr;
          const col = ac - dc;
          if (
            row >= 0 &&
            col >= 0 &&
            row + orient.height <= BOARD_SIZE &&
            col + orient.width <= BOARD_SIZE
          ) {
            if (checkPlacement(state, seat, def.id, o, row, col).ok) {
              return true;
            }
          }
        }
      }
    }
  }
  return false;
}

export function computeScores(
  seats: SeatCount,
  usedPieces: readonly string[][],
  lastPiece: readonly (string | null)[],
  placedSquares: readonly number[],
): number[] {
  const scores: number[] = [];
  for (let s = 0; s < seats; s++) {
    let score = placedSquares[s];
    if (usedPieces[s].length === TOTAL_PIECES) {
      score += 15;
      if (lastPiece[s] === "p01") {
        score += 5;
      }
    }
    scores.push(score);
  }
  return scores;
}

export function createCornerstoneGame(seats: SeatCount = 2): CornerstoneState {
  if (seats !== 2 && seats !== 3 && seats !== 4) {
    throw new Error(`Invalid seat count: ${seats}`);
  }
  return {
    seats,
    board: Array(BOARD_SIZE * BOARD_SIZE).fill(-1),
    turn: 0,
    usedPieces: Array.from({ length: seats }, () => []),
    lastPiece: Array.from({ length: seats }, () => null),
    placedSquares: Array.from({ length: seats }, () => 0),
    blocked: Array.from({ length: seats }, () => false),
    moves: [],
    scores: Array.from({ length: seats }, () => 0),
    done: false,
    winners: [],
  };
}

export function applyCornerstoneMove(
  state: CornerstoneState,
  moveStr: string,
): CornerstoneState {
  if (state.done) {
    throw new Error("Game is already finished");
  }
  const parsed = parseCornerstoneMove(moveStr);
  if (!parsed) {
    throw new Error(`Invalid Cornerstone move: ${moveStr}`);
  }

  const seat = state.turn;
  const board = state.board.slice();
  const usedPieces = state.usedPieces.map((u) => [...u]);
  const lastPiece = [...state.lastPiece];
  const placedSquares = [...state.placedSquares];

  if (parsed.type === "pass") {
    if (seatHasLegalMove(state, seat)) {
      throw new Error("Cannot pass while legal moves remain");
    }
  } else {
    const check = checkPlacement(
      state,
      seat,
      parsed.pieceId,
      parsed.orientation,
      parsed.row,
      parsed.col,
    );
    if (!check.ok) {
      throw new Error(`Illegal Cornerstone placement: ${check.reason}`);
    }
    for (const [r, c] of check.cells) {
      board[r * BOARD_SIZE + c] = seat;
    }
    usedPieces[seat].push(parsed.pieceId);
    lastPiece[seat] = parsed.pieceId;
    placedSquares[seat] += check.cells.length;
  }

  const blocked = [...state.blocked];
  const nextBase = { board, usedPieces, placedSquares };

  // Update blocked status for all seats and find next active seat
  let nextTurn = seat;
  let foundActive = false;
  for (let offset = 1; offset <= state.seats; offset++) {
    const candidate = (seat + offset) % state.seats;
    if (blocked[candidate]) continue;
    if (seatHasLegalMove(nextBase, candidate)) {
      if (!foundActive) {
        nextTurn = candidate;
        foundActive = true;
      }
    } else {
      blocked[candidate] = true;
    }
  }

  const done = !foundActive;
  const scores = computeScores(state.seats, usedPieces, lastPiece, placedSquares);
  const winners: number[] = [];
  if (done) {
    const best = Math.max(...scores);
    for (let s = 0; s < state.seats; s++) {
      if (scores[s] === best) winners.push(s);
    }
  }

  return {
    seats: state.seats,
    board,
    turn: nextTurn,
    usedPieces,
    lastPiece,
    placedSquares,
    blocked,
    moves: [...state.moves, moveStr],
    scores,
    done,
    winners,
  };
}

export function replayCornerstone(
  seats: SeatCount,
  moves: readonly string[],
): CornerstoneState {
  let state = createCornerstoneGame(seats);
  for (const m of moves) {
    state = applyCornerstoneMove(state, m);
  }
  return state;
}

export function validCornerstoneMoves(
  seats: unknown,
  moves: unknown,
): moves is string[] {
  if (seats !== 2 && seats !== 3 && seats !== 4) return false;
  if (!Array.isArray(moves)) return false;
  try {
    replayCornerstone(seats, moves);
    return true;
  } catch {
    return false;
  }
}
