import { describe, expect, it } from "vitest";
import {
  algebraicToSq,
  applyMove,
  createChessGame,
  legalMoves,
  legalMovesFrom,
  replayChess,
  validChessMoves,
} from "./engine";
import { chooseChessMove } from "./ai";

describe("chess engine", () => {
  it("starts with 20 legal moves for White", () => {
    const game = createChessGame();
    expect(legalMoves(game)).toHaveLength(20);
    expect(game.status).toBe("active");
    expect(game.inCheck).toBe(false);
  });

  it("handles Fool's Mate and Scholar's Mate checkmates", () => {
    const fools = replayChess(["f2f3", "e7e5", "g2g4", "d8h4"]);
    expect(fools.status).toBe("checkmate");
    expect(fools.winner).toBe("b");
    expect(fools.inCheck).toBe(true);

    const scholars = replayChess([
      "e2e4",
      "e7e5",
      "f1c4",
      "b8c6",
      "d1h5",
      "g8f6",
      "h5f7",
    ]);
    expect(scholars.status).toBe("checkmate");
    expect(scholars.winner).toBe("w");
  });

  it("handles stalemate cleanly", () => {
    // Classic stalemate: White K on f7, Q on g6, Black K on h8
    const s = createChessGame("7k/5K2/6Q1/8/8/8/8/8 b - - 0 1");
    expect(s.status).toBe("stalemate");
    expect(s.winner).toBeNull();
    expect(s.inCheck).toBe(false);
  });

  it("enforces castling rights and blocks castling out of, through, or into check", () => {
    // Both sides can castle
    const clear = createChessGame("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
    const wMoves = legalMovesFrom(clear, algebraicToSq("e1")).map((m) => m.uci);
    expect(wMoves).toContain("e1g1");
    expect(wMoves).toContain("e1c1");

    const afterCastle = applyMove(clear, "e1g1");
    expect(afterCastle.board[algebraicToSq("g1")]?.type).toBe("k");
    expect(afterCastle.board[algebraicToSq("f1")]?.type).toBe("r");
    expect(afterCastle.castling.wK).toBe(false);
    expect(afterCastle.castling.wQ).toBe(false);

    // Out of check: black rook on e8 checks e1
    const inCheck = createChessGame("4r3/8/8/8/8/8/8/R3K2R w KQ - 0 1");
    const inCheckMoves = legalMovesFrom(inCheck, algebraicToSq("e1")).map((m) => m.uci);
    expect(inCheckMoves).not.toContain("e1g1");
    expect(inCheckMoves).not.toContain("e1c1");

    // Through check: black rook on f8 attacks f1, blocking kingside castling
    const throughCheck = createChessGame("5r2/8/8/8/8/8/8/R3K2R w KQ - 0 1");
    const throughMoves = legalMovesFrom(throughCheck, algebraicToSq("e1")).map((m) => m.uci);
    expect(throughMoves).not.toContain("e1g1");
    expect(throughMoves).toContain("e1c1");

    // Capturing rook on h1 revokes wK right
    const rookCap = createChessGame("4k3/8/8/8/8/8/6b1/R3K2R b KQ - 0 1");
    const afterRookCap = applyMove(rookCap, "g2h1");
    expect(afterRookCap.castling.wK).toBe(false);
    expect(afterRookCap.castling.wQ).toBe(true);
  });

  it("handles en passant and blocks horizontal rank-pin en passant", () => {
    // Normal en passant
    const game = replayChess(["e2e4", "a7a6", "e4e5", "d7d5"]);
    const e5Moves = legalMovesFrom(game, algebraicToSq("e5")).map((m) => m.uci);
    expect(e5Moves).toContain("e5d6");

    const afterEp = applyMove(game, "e5d6");
    expect(afterEp.board[algebraicToSq("d6")]?.type).toBe("p");
    expect(afterEp.board[algebraicToSq("d5")]).toBeNull();

    // Horizontal rank-pin EP: White K on a5, White pawn on d5, Black rook on h5; Black plays e7e5.
    // Capturing d5xe6 would vacate both d5 and e5 on rank 5, exposing White King on a5 to h5 rook!
    const pinned = createChessGame("4k3/4p3/8/K2P3r/8/8/8/8 b - - 0 1");
    const afterBlackDouble = applyMove(pinned, "e7e5");
    expect(afterBlackDouble.epSquare).toBe(algebraicToSq("e6"));
    const d5Moves = legalMovesFrom(afterBlackDouble, algebraicToSq("d5")).map((m) => m.uci);
    expect(d5Moves).not.toContain("d5e6");
    expect(d5Moves).toContain("d5d6");
  });

  it("supports pawn promotion to q, r, b, n", () => {
    const pos = createChessGame("1n2k3/P7/8/8/8/8/8/4K3 w - - 0 1");
    const pMoves = legalMovesFrom(pos, algebraicToSq("a7")).map((m) => m.uci);
    expect(pMoves).toEqual(
      expect.arrayContaining(["a7a8q", "a7a8r", "a7a8b", "a7a8n", "a7b8q", "a7b8n"]),
    );

    const promoN = applyMove(pos, "a7b8n");
    expect(promoN.board[algebraicToSq("b8")]).toEqual({ color: "w", type: "n" });
  });

  it("detects threefold repetition and respects legal EP uniqueness", () => {
    // Repeat knight moves 3 times
    const rep = replayChess([
      "g1f3", "g8f6",
      "f3g1", "f6g8",
      "g1f3", "g8f6",
      "f3g1", "f6g8",
    ]);
    expect(rep.status).toBe("draw_repetition");

    // Position where first occurrence has legal EP, so 3rd occurrence of board isn't 3rd repetition yet
    const epDist = createChessGame("4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1");
    let g = applyMove(epDist, "d7d5"); // pos1: EP e5d6 IS legal!
    g = applyMove(g, "e1d1");
    g = applyMove(g, "e8d8");
    g = applyMove(g, "d1e1");
    g = applyMove(g, "d8e8"); // 1st time at (e1, e8) without EP
    expect(g.status).toBe("active");
    g = applyMove(g, "e1d1");
    g = applyMove(g, "e8d8");
    g = applyMove(g, "d1e1");
    g = applyMove(g, "d8e8"); // 2nd time at (e1, e8) without EP (3rd time visually, NOT a draw because 1st had EP!)
    expect(g.status).toBe("active");
    g = applyMove(g, "e1d1"); // 3rd time at (d1, e8) without EP -> draw!
    expect(g.status).toBe("draw_repetition");
  });

  it("detects 50-move rule draw", () => {
    const near50 = createChessGame("4k3/8/8/8/8/8/R7/4K3 w - - 99 50");
    const at50 = applyMove(near50, "a2a3");
    expect(at50.halfmove).toBe(100);
    expect(at50.status).toBe("draw_50");
  });

  it("detects insufficient material accurately", () => {
    expect(createChessGame("4k3/8/8/8/8/8/8/4K3 w - - 0 1").status).toBe("draw_material");
    expect(createChessGame("4k3/8/8/8/8/8/2B5/4K3 w - - 0 1").status).toBe("draw_material");
    expect(createChessGame("4k3/8/8/8/8/8/2N5/4K3 w - - 0 1").status).toBe("draw_material");
    // Same-color bishops: c1 (dark) and f8 (dark) -> draw_material
    expect(createChessGame("4kb2/8/8/8/8/8/8/2B1K3 w - - 0 1").status).toBe("draw_material");
    // Opposite-color bishops: c1 (dark) and c8 (light) -> active
    expect(createChessGame("2b1k3/8/8/8/8/8/8/2B1K3 w - - 0 1").status).toBe("active");
  });

  it("validates move lists with validChessMoves and replayChess", () => {
    expect(validChessMoves(["e2e4", "e7e5", "g1f3"])).toBe(true);
    expect(validChessMoves(["e2e5"])).toBe(false);
    expect(validChessMoves(["f2f3", "e7e5", "g2g4", "d8h4", "e1f2"])).toBe(false);
    expect(() => replayChess(["e2e4", "e2e5"])).toThrow();
  });

  it("AI finds mate-in-1 and captures hanging material under 80ms", () => {
    // Mate in 1: White Q on h5, B on c4 -> Qh5xf7#
    const matePos = createChessGame("r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 1");
    const t0 = performance.now();
    const mateMove = chooseChessMove(matePos);
    const dt = performance.now() - t0;
    expect(mateMove).toBe("h5f7");
    expect(dt).toBeLessThan(80);

    // Captures undefended queen
    const capPos = createChessGame("4k3/8/8/3q4/8/8/3R4/4K3 w - - 0 1");
    const t1 = performance.now();
    const capMove = chooseChessMove(capPos);
    const dt2 = performance.now() - t1;
    expect(capMove).toBe("d2d5");
    expect(dt2).toBeLessThan(80);
  });
});
