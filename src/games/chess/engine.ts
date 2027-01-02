export type Color = "w" | "b";
export type PieceType = "p" | "n" | "b" | "r" | "q" | "k";
export type PromoType = "q" | "r" | "b" | "n";

export type Piece = {
  color: Color;
  type: PieceType;
};

export type CastlingRights = {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
};

export type ChessMove = {
  from: number;
  to: number;
  uci: string;
  piece: PieceType;
  captured?: PieceType;
  promotion?: PromoType;
  isCastle?: "k" | "q";
  isEnPassant?: boolean;
};

export type ChessStatus =
  | "active"
  | "checkmate"
  | "stalemate"
  | "draw_50"
  | "draw_repetition"
  | "draw_material";

export type ChessState = {
  board: (Piece | null)[];
  turn: Color;
  castling: CastlingRights;
  epSquare: number | null;
  halfmove: number;
  fullmove: number;
  moves: string[];
  lastMove: { from: number; to: number } | null;
  capturedByWhite: PieceType[];
  capturedByBlack: PieceType[];
  positionCounts: Record<string, number>;
  status: ChessStatus;
  winner: Color | null;
  inCheck: boolean;
};

const FILES = "abcdefgh";
const RANKS = "87654321";

export function sqToRowCol(sq: number): [number, number] {
  return [sq >> 3, sq & 7];
}

export function rowColToSq(row: number, col: number): number {
  return (row << 3) | col;
}

export function sqToAlgebraic(sq: number): string {
  return FILES[sq & 7] + RANKS[sq >> 3];
}

export function algebraicToSq(alg: string): number {
  if (alg.length !== 2) return -1;
  const col = FILES.indexOf(alg[0]);
  const row = RANKS.indexOf(alg[1]);
  if (col < 0 || row < 0) return -1;
  return (row << 3) | col;
}

export function otherColor(c: Color): Color {
  return c === "w" ? "b" : "w";
}

function cloneBoard(board: (Piece | null)[]): (Piece | null)[] {
  return board.map((p) => (p ? { ...p } : null));
}

export function parseFen(fen: string): {
  board: (Piece | null)[];
  turn: Color;
  castling: CastlingRights;
  epSquare: number | null;
  halfmove: number;
  fullmove: number;
} {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 4) throw new Error("Invalid FEN");
  const [placement, turnPart, castlePart, epPart, halfPart, fullPart] = parts;
  const ranks = placement.split("/");
  if (ranks.length !== 8) throw new Error("Invalid FEN ranks");

  const board: (Piece | null)[] = Array(64).fill(null);
  for (let r = 0; r < 8; r++) {
    let c = 0;
    for (const ch of ranks[r]) {
      if (ch >= "1" && ch <= "8") {
        c += Number(ch);
      } else {
        const lower = ch.toLowerCase();
        if (!"pnbrqk".includes(lower) || c >= 8) throw new Error("Invalid FEN piece");
        board[(r << 3) | c] = {
          color: ch === lower ? "b" : "w",
          type: lower as PieceType,
        };
        c++;
      }
    }
    if (c !== 8) throw new Error("Invalid FEN rank width");
  }

  const turn: Color = turnPart === "w" ? "w" : turnPart === "b" ? "b" : (() => {
    throw new Error("Invalid FEN turn");
  })();

  const castling: CastlingRights = {
    wK: castlePart.includes("K"),
    wQ: castlePart.includes("Q"),
    bK: castlePart.includes("k"),
    bQ: castlePart.includes("q"),
  };

  let epSquare: number | null = null;
  if (epPart !== "-") {
    epSquare = algebraicToSq(epPart);
    if (epSquare < 0) throw new Error("Invalid FEN epSquare");
  }

  const halfmove = halfPart ? Number.parseInt(halfPart, 10) : 0;
  const fullmove = fullPart ? Number.parseInt(fullPart, 10) : 1;

  return { board, turn, castling, epSquare, halfmove, fullmove };
}

export const INITIAL_FEN =
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export function findKing(board: (Piece | null)[], color: Color): number {
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (p && p.color === color && p.type === "k") return i;
  }
  return -1;
}

const KNIGHT_OFFSETS: readonly [number, number][] = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];

const KING_OFFSETS: readonly [number, number][] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];

const DIAG_DIRS: readonly [number, number][] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

const ORTHO_DIRS: readonly [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

export function isSquareAttacked(
  board: (Piece | null)[],
  sq: number,
  byColor: Color,
): boolean {
  const r = sq >> 3;
  const c = sq & 7;

  // Pawn attacks (byColor pawns attack toward target)
  const pawnRow = byColor === "w" ? r + 1 : r - 1;
  if (pawnRow >= 0 && pawnRow < 8) {
    for (const dc of [-1, 1]) {
      const pc = c + dc;
      if (pc >= 0 && pc < 8) {
        const p = board[(pawnRow << 3) | pc];
        if (p && p.color === byColor && p.type === "p") return true;
      }
    }
  }

  // Knight attacks
  for (const [dr, dc] of KNIGHT_OFFSETS) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[(nr << 3) | nc];
      if (p && p.color === byColor && p.type === "n") return true;
    }
  }

  // King attacks
  for (const [dr, dc] of KING_OFFSETS) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[(nr << 3) | nc];
      if (p && p.color === byColor && p.type === "k") return true;
    }
  }

  // Diagonal rays (bishop / queen)
  for (const [dr, dc] of DIAG_DIRS) {
    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[(nr << 3) | nc];
      if (p) {
        if (p.color === byColor && (p.type === "b" || p.type === "q")) {
          return true;
        }
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  // Orthogonal rays (rook / queen)
  for (const [dr, dc] of ORTHO_DIRS) {
    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[(nr << 3) | nc];
      if (p) {
        if (p.color === byColor && (p.type === "r" || p.type === "q")) {
          return true;
        }
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  return false;
}

export function isInCheck(board: (Piece | null)[], color: Color): boolean {
  const kSq = findKing(board, color);
  if (kSq < 0) return false;
  return isSquareAttacked(board, kSq, otherColor(color));
}

function applyRawMove(
  board: (Piece | null)[],
  move: ChessMove,
): (Piece | null)[] {
  const next = cloneBoard(board);
  const moving = next[move.from];
  if (!moving) return next;

  next[move.from] = null;
  if (move.isEnPassant) {
    const capRow = move.from >> 3;
    const capCol = move.to & 7;
    next[(capRow << 3) | capCol] = null;
  }

  if (move.promotion) {
    next[move.to] = { color: moving.color, type: move.promotion };
  } else {
    next[move.to] = moving;
  }

  if (move.isCastle) {
    const rankRow = moving.color === "w" ? 7 : 0;
    if (move.isCastle === "k") {
      next[(rankRow << 3) | 5] = next[(rankRow << 3) | 7];
      next[(rankRow << 3) | 7] = null;
    } else {
      next[(rankRow << 3) | 3] = next[(rankRow << 3) | 0];
      next[(rankRow << 3) | 0] = null;
    }
  }
  return next;
}

function generatePseudoLegalMoves(
  board: (Piece | null)[],
  turn: Color,
  castling: CastlingRights,
  epSquare: number | null,
): ChessMove[] {
  const moves: ChessMove[] = [];
  const enemy = otherColor(turn);

  for (let sq = 0; sq < 64; sq++) {
    const piece = board[sq];
    if (!piece || piece.color !== turn) continue;
    const r = sq >> 3;
    const c = sq & 7;
    const fromAlg = sqToAlgebraic(sq);

    if (piece.type === "p") {
      const dir = turn === "w" ? -1 : 1;
      const startRow = turn === "w" ? 6 : 1;
      const promoRow = turn === "w" ? 0 : 7;

      // Single push
      const nr1 = r + dir;
      if (nr1 >= 0 && nr1 < 8) {
        const to1 = (nr1 << 3) | c;
        if (!board[to1]) {
          if (nr1 === promoRow) {
            for (const promo of ["q", "r", "b", "n"] as const) {
              moves.push({
                from: sq,
                to: to1,
                uci: fromAlg + sqToAlgebraic(to1) + promo,
                piece: "p",
                promotion: promo,
              });
            }
          } else {
            moves.push({
              from: sq,
              to: to1,
              uci: fromAlg + sqToAlgebraic(to1),
              piece: "p",
            });
            // Double push
            if (r === startRow) {
              const nr2 = r + 2 * dir;
              const to2 = (nr2 << 3) | c;
              if (!board[to2]) {
                moves.push({
                  from: sq,
                  to: to2,
                  uci: fromAlg + sqToAlgebraic(to2),
                  piece: "p",
                });
              }
            }
          }
        }

        // Captures + En Passant
        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (nc < 0 || nc >= 8) continue;
          const capSq = (nr1 << 3) | nc;
          const target = board[capSq];
          if (target && target.color === enemy) {
            if (nr1 === promoRow) {
              for (const promo of ["q", "r", "b", "n"] as const) {
                moves.push({
                  from: sq,
                  to: capSq,
                  uci: fromAlg + sqToAlgebraic(capSq) + promo,
                  piece: "p",
                  captured: target.type,
                  promotion: promo,
                });
              }
            } else {
              moves.push({
                from: sq,
                to: capSq,
                uci: fromAlg + sqToAlgebraic(capSq),
                piece: "p",
                captured: target.type,
              });
            }
          } else if (epSquare === capSq) {
            const epCapturedSq = (r << 3) | nc;
            const epVictim = board[epCapturedSq];
            if (epVictim && epVictim.color === enemy && epVictim.type === "p") {
              moves.push({
                from: sq,
                to: capSq,
                uci: fromAlg + sqToAlgebraic(capSq),
                piece: "p",
                captured: "p",
                isEnPassant: true,
              });
            }
          }
        }
      }
    } else if (piece.type === "n") {
      for (const [dr, dc] of KNIGHT_OFFSETS) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) continue;
        const to = (nr << 3) | nc;
        const target = board[to];
        if (!target || target.color === enemy) {
          moves.push({
            from: sq,
            to,
            uci: fromAlg + sqToAlgebraic(to),
            piece: "n",
            captured: target?.type,
          });
        }
      }
    } else if (piece.type === "b" || piece.type === "r" || piece.type === "q") {
      const dirs =
        piece.type === "b"
          ? DIAG_DIRS
          : piece.type === "r"
            ? ORTHO_DIRS
            : [...DIAG_DIRS, ...ORTHO_DIRS];
      for (const [dr, dc] of dirs) {
        let nr = r + dr;
        let nc = c + dc;
        while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const to = (nr << 3) | nc;
          const target = board[to];
          if (!target) {
            moves.push({
              from: sq,
              to,
              uci: fromAlg + sqToAlgebraic(to),
              piece: piece.type,
            });
          } else {
            if (target.color === enemy) {
              moves.push({
                from: sq,
                to,
                uci: fromAlg + sqToAlgebraic(to),
                piece: piece.type,
                captured: target.type,
              });
            }
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
    } else if (piece.type === "k") {
      for (const [dr, dc] of KING_OFFSETS) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) continue;
        const to = (nr << 3) | nc;
        const target = board[to];
        if (!target || target.color === enemy) {
          moves.push({
            from: sq,
            to,
            uci: fromAlg + sqToAlgebraic(to),
            piece: "k",
            captured: target?.type,
          });
        }
      }

      // Castling
      const homeRow = turn === "w" ? 7 : 0;
      const kingHomeSq = (homeRow << 3) | 4;
      if (sq === kingHomeSq && !isSquareAttacked(board, kingHomeSq, enemy)) {
        const canK = turn === "w" ? castling.wK : castling.bK;
        const canQ = turn === "w" ? castling.wQ : castling.bQ;

        if (canK) {
          const fSq = (homeRow << 3) | 5;
          const gSq = (homeRow << 3) | 6;
          const rookSq = (homeRow << 3) | 7;
          const rook = board[rookSq];
          if (
            rook?.color === turn &&
            rook.type === "r" &&
            !board[fSq] &&
            !board[gSq] &&
            !isSquareAttacked(board, fSq, enemy) &&
            !isSquareAttacked(board, gSq, enemy)
          ) {
            moves.push({
              from: sq,
              to: gSq,
              uci: fromAlg + sqToAlgebraic(gSq),
              piece: "k",
              isCastle: "k",
            });
          }
        }

        if (canQ) {
          const dSq = (homeRow << 3) | 3;
          const cSq = (homeRow << 3) | 2;
          const bSq = (homeRow << 3) | 1;
          const rookSq = (homeRow << 3) | 0;
          const rook = board[rookSq];
          if (
            rook?.color === turn &&
            rook.type === "r" &&
            !board[dSq] &&
            !board[cSq] &&
            !board[bSq] &&
            !isSquareAttacked(board, dSq, enemy) &&
            !isSquareAttacked(board, cSq, enemy)
          ) {
            moves.push({
              from: sq,
              to: cSq,
              uci: fromAlg + sqToAlgebraic(cSq),
              piece: "k",
              isCastle: "q",
            });
          }
        }
      }
    }
  }

  return moves;
}

export function generateLegalMovesFromPosition(
  board: (Piece | null)[],
  turn: Color,
  castling: CastlingRights,
  epSquare: number | null,
): ChessMove[] {
  const pseudo = generatePseudoLegalMoves(board, turn, castling, epSquare);
  const legal: ChessMove[] = [];
  for (const m of pseudo) {
    const nextBoard = applyRawMove(board, m);
    if (!isInCheck(nextBoard, turn)) {
      legal.push(m);
    }
  }
  return legal;
}

export function computePositionKey(
  board: (Piece | null)[],
  turn: Color,
  castling: CastlingRights,
  epSquare: number | null,
  legalMovesList?: ChessMove[],
): string {
  let placement = "";
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (!p) {
      placement += ".";
    } else {
      placement += p.color === "w" ? p.type.toUpperCase() : p.type;
    }
  }
  const cStr =
    (castling.wK ? "K" : "") +
    (castling.wQ ? "Q" : "") +
    (castling.bK ? "k" : "") +
    (castling.bQ ? "q" : "");

  // FIDE Article 9.2: EP square only distinguishes position if a legal EP capture exists
  let epStr = "-";
  if (epSquare !== null) {
    const moves =
      legalMovesList ??
      generateLegalMovesFromPosition(board, turn, castling, epSquare);
    if (moves.some((m) => m.isEnPassant)) {
      epStr = sqToAlgebraic(epSquare);
    }
  }
  return `${placement}|${turn}|${cStr || "-"}|${epStr}`;
}

export function isInsufficientMaterial(board: (Piece | null)[]): boolean {
  const whiteMinors: { type: PieceType; sq: number }[] = [];
  const blackMinors: { type: PieceType; sq: number }[] = [];

  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (!p || p.type === "k") continue;
    if (p.type === "p" || p.type === "r" || p.type === "q") return false;
    if (p.color === "w") whiteMinors.push({ type: p.type, sq });
    else blackMinors.push({ type: p.type, sq });
  }

  const wLen = whiteMinors.length;
  const bLen = blackMinors.length;

  if (wLen === 0 && bLen === 0) return true; // K vs K
  if ((wLen === 1 && bLen === 0) || (wLen === 0 && bLen === 1)) {
    return true; // K+B vs K or K+N vs K
  }
  if (
    wLen === 1 &&
    bLen === 1 &&
    whiteMinors[0].type === "b" &&
    blackMinors[0].type === "b"
  ) {
    const wColor = ((whiteMinors[0].sq >> 3) + (whiteMinors[0].sq & 7)) & 1;
    const bColor = ((blackMinors[0].sq >> 3) + (blackMinors[0].sq & 7)) & 1;
    return wColor === bColor; // K+B vs K+B same square color
  }
  return false;
}

function evaluateBoardStatus(
  board: (Piece | null)[],
  turn: Color,
  castling: CastlingRights,
  epSquare: number | null,
  halfmove: number,
  positionCounts: Record<string, number>,
  posKey: string,
): { status: ChessStatus; winner: Color | null; inCheck: boolean } {
  const moves = generateLegalMovesFromPosition(board, turn, castling, epSquare);
  const checked = isInCheck(board, turn);

  if (moves.length === 0) {
    if (checked) {
      return {
        status: "checkmate",
        winner: otherColor(turn),
        inCheck: true,
      };
    }
    return { status: "stalemate", winner: null, inCheck: false };
  }
  if (halfmove >= 100) {
    return { status: "draw_50", winner: null, inCheck: checked };
  }
  if ((positionCounts[posKey] ?? 0) >= 3) {
    return { status: "draw_repetition", winner: null, inCheck: checked };
  }
  if (isInsufficientMaterial(board)) {
    return { status: "draw_material", winner: null, inCheck: checked };
  }
  return { status: "active", winner: null, inCheck: checked };
}

export function createChessGame(fen = INITIAL_FEN): ChessState {
  const parsed = parseFen(fen);
  const moves = generateLegalMovesFromPosition(
    parsed.board,
    parsed.turn,
    parsed.castling,
    parsed.epSquare,
  );
  const key = computePositionKey(
    parsed.board,
    parsed.turn,
    parsed.castling,
    parsed.epSquare,
    moves,
  );
  const positionCounts: Record<string, number> = { [key]: 1 };
  const evalResult = evaluateBoardStatus(
    parsed.board,
    parsed.turn,
    parsed.castling,
    parsed.epSquare,
    parsed.halfmove,
    positionCounts,
    key,
  );

  return {
    board: parsed.board,
    turn: parsed.turn,
    castling: parsed.castling,
    epSquare: parsed.epSquare,
    halfmove: parsed.halfmove,
    fullmove: parsed.fullmove,
    moves: [],
    lastMove: null,
    capturedByWhite: [],
    capturedByBlack: [],
    positionCounts,
    ...evalResult,
  };
}

export function legalMoves(state: ChessState): ChessMove[] {
  if (state.status !== "active") return [];
  return generateLegalMovesFromPosition(
    state.board,
    state.turn,
    state.castling,
    state.epSquare,
  );
}

export function legalMovesFrom(state: ChessState, sq: number): ChessMove[] {
  if (state.status !== "active") return [];
  const p = state.board[sq];
  if (!p || p.color !== state.turn) return [];
  return legalMoves(state).filter((m) => m.from === sq);
}

export function applyMove(state: ChessState, uci: string): ChessState {
  if (state.status !== "active") {
    throw new Error("Game is already over");
  }
  const normalized = uci.trim().toLowerCase();
  const legal = legalMoves(state);
  const move = legal.find((m) => m.uci === normalized);
  if (!move) {
    throw new Error(`Illegal chess move: ${uci}`);
  }

  const nextBoard = applyRawMove(state.board, move);
  const nextTurn = otherColor(state.turn);

  const nextCastling: CastlingRights = { ...state.castling };
  if (move.piece === "k") {
    if (state.turn === "w") {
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

  let nextEpSquare: number | null = null;
  if (move.piece === "p" && Math.abs((move.from >> 3) - (move.to >> 3)) === 2) {
    nextEpSquare = (move.from + move.to) >> 1;
  }

  const nextHalfmove =
    move.piece === "p" || move.captured ? 0 : state.halfmove + 1;
  const nextFullmove =
    state.turn === "b" ? state.fullmove + 1 : state.fullmove;

  const capturedByWhite = [...state.capturedByWhite];
  const capturedByBlack = [...state.capturedByBlack];
  if (move.captured) {
    if (state.turn === "w") capturedByWhite.push(move.captured);
    else capturedByBlack.push(move.captured);
  }

  const nextLegal = generateLegalMovesFromPosition(
    nextBoard,
    nextTurn,
    nextCastling,
    nextEpSquare,
  );
  const posKey = computePositionKey(
    nextBoard,
    nextTurn,
    nextCastling,
    nextEpSquare,
    nextLegal,
  );
  const nextCounts = { ...state.positionCounts };
  nextCounts[posKey] = (nextCounts[posKey] ?? 0) + 1;

  const evalResult = evaluateBoardStatus(
    nextBoard,
    nextTurn,
    nextCastling,
    nextEpSquare,
    nextHalfmove,
    nextCounts,
    posKey,
  );

  return {
    board: nextBoard,
    turn: nextTurn,
    castling: nextCastling,
    epSquare: nextEpSquare,
    halfmove: nextHalfmove,
    fullmove: nextFullmove,
    moves: [...state.moves, move.uci],
    lastMove: { from: move.from, to: move.to },
    capturedByWhite,
    capturedByBlack,
    positionCounts: nextCounts,
    ...evalResult,
  };
}

export function replayChess(moves: readonly string[]): ChessState {
  let state = createChessGame();
  for (const uci of moves) {
    state = applyMove(state, uci);
  }
  return state;
}

export function validChessMoves(moves: unknown): moves is string[] {
  if (!Array.isArray(moves)) return false;
  let state = createChessGame();
  for (const m of moves) {
    if (typeof m !== "string" || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)) {
      return false;
    }
    try {
      state = applyMove(state, m);
    } catch {
      return false;
    }
  }
  return true;
}

export function isChessDraw(status: ChessStatus): boolean {
  return (
    status === "stalemate" ||
    status === "draw_50" ||
    status === "draw_repetition" ||
    status === "draw_material"
  );
}

export function statusDescription(state: ChessState): string {
  const side = state.turn === "w" ? "White" : "Black";
  switch (state.status) {
    case "checkmate":
      return `Checkmate · ${state.winner === "w" ? "White" : "Black"} wins`;
    case "stalemate":
      return "Draw · Stalemate";
    case "draw_50":
      return "Draw · 50-move rule";
    case "draw_repetition":
      return "Draw · Threefold repetition";
    case "draw_material":
      return "Draw · Insufficient material";
    default:
      return state.inCheck ? `${side} in check` : `${side} to move`;
  }
}
