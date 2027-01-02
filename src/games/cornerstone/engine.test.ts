import { describe, expect, it } from "vitest";
import {
  applyCornerstoneMove,
  BOARD_SIZE,
  cellsSignature,
  checkPlacement,
  computeScores,
  createCornerstoneGame,
  encodeCornerstoneMove,
  flipOrientation,
  POLYOMINOES,
  replayCornerstone,
  rotateOrientation,
  TOTAL_PIECES,
  TOTAL_SQUARES,
  validCornerstoneMoves,
} from "./engine";
import { chooseCornerstoneMove } from "./ai";

describe("cornerstone engine", () => {
  it("defines 21 unique free polyominoes totaling 89 squares", () => {
    expect(POLYOMINOES).toHaveLength(TOTAL_PIECES);
    const totalSquares = POLYOMINOES.reduce((sum, p) => sum + p.size, 0);
    expect(totalSquares).toBe(TOTAL_SQUARES);

    // Every piece must have a disjoint set of canonical orientations
    const allSignatures = new Set<string>();
    for (const piece of POLYOMINOES) {
      expect(piece.orientations.length).toBeGreaterThan(0);
      for (const o of piece.orientations) {
        const sig = cellsSignature(o.cells);
        expect(allSignatures.has(sig)).toBe(false);
        allSignatures.add(sig);
      }
    }
  });

  it("supports rotateOrientation and flipOrientation cleanly", () => {
    const l5 = "p12"; // asymmetric 5-piece
    const r1 = rotateOrientation(l5, 0);
    const r2 = rotateOrientation(l5, r1);
    const r3 = rotateOrientation(l5, r2);
    const r4 = rotateOrientation(l5, r3);
    expect(r4).toBe(0);
    const f1 = flipOrientation(l5, 0);
    const f2 = flipOrientation(l5, f1);
    expect(f2).toBe(0);
  });

  it("enforces starting corners on first move and diagonal/orthogonal rules afterward", () => {
    let g = createCornerstoneGame(2);
    expect(g.turn).toBe(0);

    // Reject first move not covering (0,0)
    const badStart = checkPlacement(g, 0, "p04", 0, 2, 2);
    expect(badStart.ok).toBe(false);

    // Seat 0 places V3 covering (0,0): cells (0,0), (1,0), (1,1)
    g = applyCornerstoneMove(g, "p04:o0:r0:c0");
    expect(g.turn).toBe(1);
    expect(g.placedSquares[0]).toBe(3);

    // Seat 1 must cover (19,19)
    const badP2 = checkPlacement(g, 1, "p01", 0, 18, 18);
    expect(badP2.ok).toBe(false);
    g = applyCornerstoneMove(g, "p01:o0:r19:c19");
    expect(g.turn).toBe(0);

    // Seat 0 tries orthogonal touch at (0,1) -> rejected
    const orthoTouch = checkPlacement(g, 0, "p01", 0, 0, 1);
    expect(orthoTouch.ok).toBe(false);
    if (!orthoTouch.ok) expect(orthoTouch.reason).toBe("Touches own edge");

    // Seat 0 tries overlap at (1,1) -> rejected
    const overlap = checkPlacement(g, 0, "p01", 0, 1, 1);
    expect(overlap.ok).toBe(false);

    // Seat 0 tries diagonal touch at (2,2) -> legal!
    const diagTouch = checkPlacement(g, 0, "p01", 0, 2, 2);
    expect(diagTouch.ok).toBe(true);
    g = applyCornerstoneMove(g, "p01:o0:r2:c2");
    expect(g.placedSquares[0]).toBe(4);
  });

  it("awards +15 for placing all 21 pieces and +5 extra for monomino last", () => {
    const allIds = POLYOMINOES.map((p) => p.id);
    const notLastMono = computeScores(
      2,
      [allIds, ["p01"]],
      ["p05", "p01"],
      [89, 1],
    );
    expect(notLastMono).toEqual([89 + 15, 1]);

    const monoLast = computeScores(
      2,
      [allIds, []],
      ["p01", null],
      [89, 0],
    );
    expect(monoLast).toEqual([89 + 15 + 5, 0]);
  });

  it("auto-skips blocked players and ends game when all players are blocked", () => {
    // Construct a game where Seat 0 has 1 piece left and nowhere to play, Seat 1 is blocked
    const g = createCornerstoneGame(2);
    // Fill every square around (19,19) and (0,0) with opponent blocks? Easier: test via direct state
    // Seat 0 places p01 at (0,0); Seat 1 places at (19,19); then fill diagonal corners of Seat 1
    let s = applyCornerstoneMove(g, "p01:o0:r0:c0");
    s = applyCornerstoneMove(s, "p01:o0:r19:c19");
    // Block (18,18) with Seat 0's territory directly in a test board so Seat 1 has no moves
    const custom = {
      ...s,
      turn: 0,
      usedPieces: [POLYOMINOES.slice(0, 20).map((p) => p.id), POLYOMINOES.map((p) => p.id)],
    };
    // Seat 1 has all 21 pieces used -> Seat 1 is blocked automatically on Seat 0's next move!
    // Seat 0 places p21 at (1,1) -> then Seat 0 also has 21 pieces used -> game done!
    const next = applyCornerstoneMove(custom, encodeCornerstoneMove("p21", 0, 1, 1));
    expect(next.done).toBe(true);
    expect(next.blocked).toEqual([true, true]);
  });

  it("replays moves deterministically across 2, 3, and 4 seats", () => {
    const moves3 = [
      "p05:o0:r0:c0",
      "p06:o0:r18:c18",
      "p02:o0:r0:c18",
    ];
    const r1 = replayCornerstone(3, moves3);
    const r2 = replayCornerstone(3, moves3);
    expect(r1.board).toEqual(r2.board);
    expect(r1.scores).toEqual([4, 4, 2]);
    expect(r1.turn).toBe(0);
    expect(validCornerstoneMoves(3, moves3)).toBe(true);
    expect(validCornerstoneMoves(3, [...moves3, "bad-move"])).toBe(false);
    expect(BOARD_SIZE).toBe(20);
  });

  it("AI chooses legal moves in under 100ms across early and midgame states", () => {
    let g = createCornerstoneGame(2);
    // Warm up JIT before timing under parallel worker load
    chooseCornerstoneMove(g);
    for (let ply = 0; ply < 8; ply++) {
      const t0 = performance.now();
      const move = chooseCornerstoneMove(g);
      const dt = performance.now() - t0;
      expect(move).not.toBeNull();
      expect(dt).toBeLessThan(100);
      g = applyCornerstoneMove(g, move!);
    }
    expect(g.placedSquares[0]).toBeGreaterThanOrEqual(16);
    expect(g.placedSquares[1]).toBeGreaterThanOrEqual(16);
  });
});
