import {
  applyMove,
  computePositionKey,
  generateLegalMovesFromPosition,
  isInCheck,
  legalMoves,
  otherColor,
  type CastlingRights,
  type ChessMove,
  type ChessState,
  type Color,
  type Piece,
  type PieceType,
} from "./engine";

const PIECE_VALUE: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Piece-square tables from White's perspective (row 0 = rank 8, row 7 = rank 1)
const PAWN_PST = [
  0, 0, 0, 0, 0, 0, 0, 0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
  5, 5, 10, 25, 25, 10, 5, 5,
  0, 0, 0, 20, 20, 0, 0, 0,
  5, -5, -10, 0, 0, -10, -5, 5,
  5, 10, 10, -20, -20, 10, 10, 5,
  0, 0, 0, 0, 0, 0, 0, 0,
];

const KNIGHT_PST = [
  -50, -40, -30, -30, -30, -30, -40, -50,
  -40, -20, 0, 0, 0, 0, -20, -40,
  -30, 0, 10, 15, 15, 10, 0, -30,
  -30, 5, 15, 20, 20, 15, 5, -30,
  -30, 0, 15, 20, 20, 15, 0, -30,
  -30, 5, 10, 15, 15, 10, 5, -30,
  -40, -20, 0, 5, 5, 0, -20, -40,
  -50, -40, -30, -30, -30, -30, -40, -50,
];

const BISHOP_PST = [
  -20, -10, -10, -10, -10, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 10, 10, 5, 0, -10,
  -10, 5, 5, 10, 10, 5, 5, -10,
  -10, 0, 10, 10, 10, 10, 0, -10,
  -10, 10, 10, 10, 10, 10, 10, -10,
  -10, 5, 0, 0, 0, 0, 5, -10,
  -20, -10, -10, -10, -10, -10, -10, -20,
];

const ROOK_PST = [
  0, 0, 0, 0, 0, 0, 0, 0,
  5, 10, 10, 10, 10, 10, 10, 5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  0, 0, 0, 5, 5, 0, 0, 0,
];

const QUEEN_PST = [
  -20, -10, -10, -5, -5, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 5, 5, 5, 0, -10,
  -5, 0, 5, 5, 5, 5, 0, -5,
  0, 0, 5, 5, 5, 5, 0, -5,
  -10, 5, 5, 5, 5, 5, 0, -10,
  -10, 0, 5, 0, 0, 0, 0, -10,
  -20, -10, -10, -5, -5, -10, -10, -20,
];

const KING_MID_PST = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 30, 10, 0, 0, 10, 30, 20,
];

const PST: Record<PieceType, readonly number[]> = {
  p: PAWN_PST,
  n: KNIGHT_PST,
  b: BISHOP_PST,
  r: ROOK_PST,
  q: QUEEN_PST,
  k: KING_MID_PST,
};

const MATE_SCORE = 100000;
const INF = 1000000;

export function evaluateBoard(board: (Piece | null)[], turn: Color): number {
  let score = 0;
  let whiteBishops = 0;
  let blackBishops = 0;

  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (!p) continue;
    const pstSq = p.color === "w" ? sq : ((7 - (sq >> 3)) << 3) | (sq & 7);
    const val = PIECE_VALUE[p.type] + PST[p.type][pstSq];
    if (p.color === "w") {
      score += val;
      if (p.type === "b") whiteBishops++;
    } else {
      score -= val;
      if (p.type === "b") blackBishops++;
    }
  }

  if (whiteBishops >= 2) score += 25;
  if (blackBishops >= 2) score -= 25;

  return turn === "w" ? score : -score;
}

function mvvLvaScore(move: ChessMove, pvUci?: string): number {
  if (pvUci && move.uci === pvUci) return 2_000_000;
  let s = 0;
  if (move.captured) {
    s += 100_000 + PIECE_VALUE[move.captured] * 10 - PIECE_VALUE[move.piece];
  }
  if (move.promotion) {
    s += 50_000 + PIECE_VALUE[move.promotion];
  }
  if (move.isCastle) s += 300;
  // Slight center preference for quiet moves
  const toRow = move.to >> 3;
  const toCol = move.to & 7;
  const centerDist = Math.abs(3.5 - toRow) + Math.abs(3.5 - toCol);
  s += Math.round((7 - centerDist) * 4);
  return s;
}

function orderMoves(moves: ChessMove[], pvUci?: string): ChessMove[] {
  return [...moves].sort((a, b) => mvvLvaScore(b, pvUci) - mvvLvaScore(a, pvUci));
}

function makeSimplePosition(
  board: (Piece | null)[],
  turn: Color,
  castling: CastlingRights,
  move: ChessMove,
): {
  board: (Piece | null)[];
  turn: Color;
  castling: CastlingRights;
  epSquare: number | null;
} {
  const nextBoard = board.slice();
  const moving = nextBoard[move.from]!;
  nextBoard[move.from] = null;

  if (move.isEnPassant) {
    nextBoard[((move.from >> 3) << 3) | (move.to & 7)] = null;
  }

  nextBoard[move.to] = move.promotion
    ? { color: moving.color, type: move.promotion }
    : moving;

  if (move.isCastle) {
    const rankRow = moving.color === "w" ? 7 : 0;
    if (move.isCastle === "k") {
      nextBoard[(rankRow << 3) | 5] = nextBoard[(rankRow << 3) | 7];
      nextBoard[(rankRow << 3) | 7] = null;
    } else {
      nextBoard[(rankRow << 3) | 3] = nextBoard[(rankRow << 3) | 0];
      nextBoard[(rankRow << 3) | 0] = null;
    }
  }

  const nextCastling: CastlingRights = { ...castling };
  if (move.piece === "k") {
    if (turn === "w") {
      nextCastling.wK = false;
      nextCastling.wQ = false;
    } else {
      nextCastling.bK = false;
      nextCastling.bQ = false;
    }
  }
  if (move.from === 63 || move.to === 63) nextCastling.wK = false;
  if (move.from === 56 || move.to === 56) nextCastling.wQ = false;
  if (move.from === 7 || move.to === 7) nextCastling.bK = false;
  if (move.from === 0 || move.to === 0) nextCastling.bQ = false;

  const epSquare =
    move.piece === "p" && Math.abs((move.from >> 3) - (move.to >> 3)) === 2
      ? (move.from + move.to) >> 1
      : null;

  return {
    board: nextBoard,
    turn: otherColor(turn),
    castling: nextCastling,
    epSquare,
  };
}

class SearchTimeout extends Error {}

type SearchCtx = {
  deadline: number;
  nodes: number;
  canTimeout: boolean;
};

function checkTime(ctx: SearchCtx) {
  ctx.nodes++;
  if (ctx.canTimeout && (ctx.nodes & 31) === 0 && performance.now() >= ctx.deadline) {
    throw new SearchTimeout();
  }
}

function quiesce(
  board: (Piece | null)[],
  turn: Color,
  castling: CastlingRights,
  epSquare: number | null,
  alpha: number,
  beta: number,
  qDepth: number,
  ctx: SearchCtx,
): number {
  checkTime(ctx);

  const standPat = evaluateBoard(board, turn);
  if (standPat >= beta) return beta;
  if (alpha < standPat) alpha = standPat;
  if (qDepth <= 0) return alpha;

  const moves = generateLegalMovesFromPosition(board, turn, castling, epSquare);
  const tactical = orderMoves(
    moves.filter((m) => m.captured !== undefined || m.promotion !== undefined),
  );

  for (const m of tactical) {
    // Delta pruning for non-promotion captures far below alpha
    if (!m.promotion && m.captured && standPat + PIECE_VALUE[m.captured] + 200 < alpha) {
      continue;
    }
    const next = makeSimplePosition(board, turn, castling, m);
    const score = -quiesce(
      next.board,
      next.turn,
      next.castling,
      next.epSquare,
      -beta,
      -alpha,
      qDepth - 1,
      ctx,
    );
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }

  return alpha;
}

function negamax(
  board: (Piece | null)[],
  turn: Color,
  castling: CastlingRights,
  epSquare: number | null,
  depth: number,
  ply: number,
  alpha: number,
  beta: number,
  ctx: SearchCtx,
  pvUci?: string,
): number {
  checkTime(ctx);

  const moves = generateLegalMovesFromPosition(board, turn, castling, epSquare);
  if (moves.length === 0) {
    return isInCheck(board, turn) ? -MATE_SCORE + ply : 0;
  }

  if (depth <= 0) {
    return quiesce(board, turn, castling, epSquare, alpha, beta, 4, ctx);
  }

  const ordered = orderMoves(moves, pvUci);
  let best = -INF;

  for (const m of ordered) {
    const next = makeSimplePosition(board, turn, castling, m);
    const score = -negamax(
      next.board,
      next.turn,
      next.castling,
      next.epSquare,
      depth - 1,
      ply + 1,
      -beta,
      -alpha,
      ctx,
    );
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }

  return best;
}

export function chooseChessMove(
  state: ChessState,
  timeBudgetMs = 40,
): string | null {
  const legal = legalMoves(state);
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0].uci;

  const ctx: SearchCtx = {
    deadline: performance.now() + timeBudgetMs,
    nodes: 0,
    canTimeout: false,
  };

  const initialOrdered = orderMoves(legal);
  let bestMove = initialOrdered[0].uci;

  // Iterative deepening 1..3 (always complete depth 1 so hanging captures/mates are never skipped)
  for (let depth = 1; depth <= 3; depth++) {
    ctx.canTimeout = depth > 1;
    let iterBestMove = bestMove;
    let iterBestScore = -INF;
    let alpha = -INF;
    const beta = INF;
    const ordered = depth === 1 ? initialOrdered : orderMoves(legal, bestMove);

    try {
      for (const m of ordered) {
        if (ctx.canTimeout && performance.now() >= ctx.deadline) {
          throw new SearchTimeout();
        }
        const next = makeSimplePosition(
          state.board,
          state.turn,
          state.castling,
          m,
        );
        const nextLegal = generateLegalMovesFromPosition(
          next.board,
          next.turn,
          next.castling,
          next.epSquare,
        );
        if (nextLegal.length === 0) {
          // Immediate checkmate or stalemate
          const score = isInCheck(next.board, next.turn) ? MATE_SCORE - 1 : 0;
          if (score >= MATE_SCORE - 20) {
            return m.uci;
          }
          if (score > iterBestScore) {
            iterBestScore = score;
            iterBestMove = m.uci;
          }
          if (score > alpha) alpha = score;
          continue;
        }
        const key = computePositionKey(
          next.board,
          next.turn,
          next.castling,
          next.epSquare,
          nextLegal,
        );
        let score: number;
        if ((state.positionCounts[key] ?? 0) >= 2) {
          score = 0;
        } else {
          score = -negamax(
            next.board,
            next.turn,
            next.castling,
            next.epSquare,
            depth - 1,
            1,
            -beta,
            -alpha,
            ctx,
          );
        }

        if (score > iterBestScore) {
          iterBestScore = score;
          iterBestMove = m.uci;
        }
        if (score > alpha) alpha = score;
      }
      bestMove = iterBestMove;
      if (iterBestScore >= MATE_SCORE - 20) break;
    } catch (err) {
      if (err instanceof SearchTimeout) break;
      throw err;
    }
  }

  return bestMove;
}

export function playChessBot(state: ChessState, timeBudgetMs = 40): ChessState {
  const uci = chooseChessMove(state, timeBudgetMs);
  if (!uci) return state;
  return applyMove(state, uci);
}
