import {
  applyCornerstoneMove,
  BOARD_SIZE,
  checkPlacement,
  encodeCornerstoneMove,
  getCandidateAnchors,
  POLYOMINOES,
  type CornerstoneState,
} from "./engine";

// Reusable scratch buffers to eliminate per-candidate GC allocations
const cellStamp = new Int32Array(BOARD_SIZE * BOARD_SIZE);
const cornerStamp = new Int32Array(BOARD_SIZE * BOARD_SIZE);
const seenAnchor = new Int32Array(BOARD_SIZE * BOARD_SIZE);
let stampSeq = 1;
let seenSeq = 1;

function scorePlacement(
  state: CornerstoneState,
  seat: number,
  pieceSize: number,
  pieceId: string,
  cells: [number, number][],
): number {
  let score = pieceSize * 24;

  const remainingCount = 21 - state.usedPieces[seat].length;
  if (pieceId === "p01" && remainingCount > 1) {
    score -= 18;
  }

  const seq = stampSeq++;
  if (stampSeq >= 0x7fffffff) {
    cellStamp.fill(0);
    cornerStamp.fill(0);
    stampSeq = 1;
  }

  let centerBonus = 0;
  for (let i = 0; i < cells.length; i++) {
    const r = cells[i][0];
    const c = cells[i][1];
    cellStamp[r * BOARD_SIZE + c] = seq;
    const dist = Math.abs(r - 9.5) + Math.abs(c - 9.5);
    centerBonus += 19 - dist;
  }
  score += centerBonus * 1.4;

  let newCorners = 0;
  let oppDisrupt = 0;
  const board = state.board;

  for (let i = 0; i < cells.length; i++) {
    const r = cells[i][0];
    const c = cells[i][1];

    for (let d = 0; d < 4; d++) {
      const nr = r + (d < 2 ? -1 : 1);
      const nc = c + (d & 1 ? 1 : -1);
      if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;
      const idx = nr * BOARD_SIZE + nc;
      const owner = board[idx];

      if (owner !== -1) {
        if (owner !== seat) oppDisrupt += 3;
        continue;
      }
      if (cellStamp[idx] === seq || cornerStamp[idx] === seq) continue;

      if (
        (nr > 0 && (board[idx - BOARD_SIZE] === seat || cellStamp[idx - BOARD_SIZE] === seq)) ||
        (nr < BOARD_SIZE - 1 && (board[idx + BOARD_SIZE] === seat || cellStamp[idx + BOARD_SIZE] === seq)) ||
        (nc > 0 && (board[idx - 1] === seat || cellStamp[idx - 1] === seq)) ||
        (nc < BOARD_SIZE - 1 && (board[idx + 1] === seat || cellStamp[idx + 1] === seq))
      ) {
        continue;
      }
      cornerStamp[idx] = seq;
      newCorners++;
    }
  }

  score += newCorners * 7 + oppDisrupt;
  return score;
}

export function chooseCornerstoneMove(
  state: CornerstoneState,
  timeBudgetMs = 12,
): string | null {
  if (state.done) return null;
  const seat = state.turn;
  const used = new Set(state.usedPieces[seat]);
  const anchors = getCandidateAnchors(
    state.board,
    seat,
    state.placedSquares[seat],
  );
  if (anchors.length === 0) return null;

  const deadline = performance.now() + timeBudgetMs;
  let bestMove: string | null = null;
  let bestScore = -Infinity;

  for (let pIdx = POLYOMINOES.length - 1; pIdx >= 0; pIdx--) {
    const def = POLYOMINOES[pIdx];
    if (used.has(def.id)) continue;
    if (bestMove && performance.now() >= deadline) break;

    for (let o = 0; o < def.orientations.length; o++) {
      const orient = def.orientations[o];
      const sSeq = seenSeq++;
      if (seenSeq >= 0x7fffffff) {
        seenAnchor.fill(0);
        seenSeq = 1;
      }

      for (let aIdx = 0; aIdx < anchors.length; aIdx++) {
        if (bestMove && (aIdx & 3) === 0 && performance.now() >= deadline) break;
        const ar = anchors[aIdx][0];
        const ac = anchors[aIdx][1];

        for (let cIdx = 0; cIdx < orient.cells.length; cIdx++) {
          const row = ar - orient.cells[cIdx][0];
          const col = ac - orient.cells[cIdx][1];
          if (
            row < 0 ||
            col < 0 ||
            row + orient.height > BOARD_SIZE ||
            col + orient.width > BOARD_SIZE
          ) {
            continue;
          }
          const flat = row * BOARD_SIZE + col;
          if (seenAnchor[flat] === sSeq) continue;
          seenAnchor[flat] = sSeq;

          const check = checkPlacement(state, seat, def.id, o, row, col);
          if (!check.ok) continue;

          const s = scorePlacement(state, seat, def.size, def.id, check.cells);
          if (s > bestScore) {
            bestScore = s;
            bestMove = encodeCornerstoneMove(def.id, o, row, col);
          }
        }
      }
      if (bestMove && performance.now() >= deadline) break;
    }
  }

  return bestMove;
}

export function playCornerstoneBot(
  state: CornerstoneState,
  timeBudgetMs = 12,
): CornerstoneState {
  const move = chooseCornerstoneMove(state, timeBudgetMs);
  if (!move) return applyCornerstoneMove(state, "pass");
  return applyCornerstoneMove(state, move);
}
