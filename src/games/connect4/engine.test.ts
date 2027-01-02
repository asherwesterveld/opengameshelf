import { describe, expect, it } from "vitest";
import { CELLS, COLS, applyLog, chooseBestColumn } from "./engine";

describe("connect4 engine", () => {
  it("applies gravity drops from bottom row upward", () => {
    const s1 = applyLog("3");
    expect(s1.board[5 * COLS + 3]).toBe(1);
    expect(s1.turn).toBe(2);
    expect(s1.lastMove).toEqual({
      row: 5,
      col: 3,
      index: 5 * COLS + 3,
      player: 1,
    });

    const s2 = applyLog("33");
    expect(s2.board[4 * COLS + 3]).toBe(2);
    expect(s2.turn).toBe(1);
    expect(s2.legalCols).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("rejects full columns and invalid logs", () => {
    // 6 moves in col 0 fills it completely (alternating P1/P2)
    const fullColLog = "000000";
    const state = applyLog(fullColLog);
    expect(state.legalCols).toEqual([1, 2, 3, 4, 5, 6]);
    expect(() => applyLog("0000000")).toThrow(/full/i);
    expect(() => applyLog("7")).toThrow();
    expect(() => applyLog("abc")).toThrow();
  });

  it("detects horizontal, vertical, and diagonal wins", () => {
    // Horizontal bottom row for P1: cols 0,1,2,3 (P2 plays in row 5 cols 4,5,6? No, 0,4,1,4,2,4,3)
    const horiz = applyLog("0414243");
    expect(horiz.winner).toBe(1);
    expect(horiz.done).toBe(true);
    expect(horiz.legalCols).toEqual([]);
    expect(horiz.winLine).toEqual([
      5 * COLS + 0,
      5 * COLS + 1,
      5 * COLS + 2,
      5 * COLS + 3,
    ]);

    // Vertical in col 2 for P1
    const vert = applyLog("2323232");
    expect(vert.winner).toBe(1);
    expect(vert.winLine).toEqual([
      2 * COLS + 2,
      3 * COLS + 2,
      4 * COLS + 2,
      5 * COLS + 2,
    ]);

    // Diagonal down-right (bottom-left to top-right: (5,0), (4,1), (3,2), (2,3))
    // P1: (5,0)=col0, (4,1)=col1 (after P2 at 1), (3,2)=col2 (needs 2 below), (2,3)=col3 (needs 3 below)
    // Moves:
    // 1:0(P1->5,0) 2:1(P2->5,1) 3:1(P1->4,1) 4:2(P2->5,2) 5:2(P1->4,2) 6:3(P2->5,3)
    // 7:2(P1->3,2) 8:3(P2->4,3) 9:3(P1->3,3) 10:6(P2->5,6) 11:3(P1->2,3) -> P1 wins!
    const diag1 = applyLog("01122323363");
    expect(diag1.winner).toBe(1);
    expect(diag1.winLine).toEqual([
      2 * COLS + 3,
      3 * COLS + 2,
      4 * COLS + 1,
      5 * COLS + 0,
    ]);

    // Diagonal down-left (top-left (2,0) to bottom-right (5,3)) for P2
    // P1 plays filler in col 6/5, P2 gets (5,3),(4,2),(3,1),(2,0)
    // 1:0(P1->5,0) 2:3(P2->5,3) 3:1(P1->5,1) 4:2(P2->5,2)? No, (4,2) needs 1 below:
    // 1:2(P1->5,2) 2:3(P2->5,3) 3:1(P1->5,1) 4:2(P2->4,2) 5:1(P1->4,1) 6:6(P2->5,6) 7:0(P1->5,0) 8:1(P2->3,1)
    // 9:0(P1->4,0) 10:6(P2->4,6) 11:0(P1->3,0) 12:0(P2->2,0) -> P2 wins!
    const diag2 = applyLog("231216010600");
    expect(diag2.winner).toBe(2);
    expect(diag2.winLine).toEqual([
      2 * COLS + 0,
      3 * COLS + 1,
      4 * COLS + 2,
      5 * COLS + 3,
    ]);
  });

  it("detects a draw at 42 moves with no winner", () => {
    // Classic draw pattern on 7x6 (columns filled cleanly without 4-in-a-row):
    // Pattern per column (bottom->top):
    // Pair of identical cols then flipped to break horizontal 4s:
    // Let's construct an explicit 42-move sequence verified draw:
    // Cols 0,1: 1,2,1,2,1,2 (wait: 2 cols same + col 2 flipped: 2,1,2,1,2,1)
    // Repeat for cols 3,4: 1,2,1,2,1,2; col 5: 2,1,2,1,2,1; col 6: 1,2,1,2,1,2
    // Wait: let's make sure move alternation (21 P1, 21 P2) builds it:
    // If col 0,1,3,4,6 have [1,2,1,2,1,2] and col 2,5 have [2,1,2,1,2,1]:
    // Row 5 (bottom): 1,1,2,1,1,2,1 (Wait: 5 ones and 2 twos -> odd!)
    // Better: col 0,1,2=[1,2,1,2,1,2]? No that's 3 in row.
    // Standard Connect 4 draw:
    // Row 5..0:
    // col 0: 1,2,1,2,1,2
    // col 1: 1,2,1,2,1,2
    // col 2: 2,1,2,1,2,1
    // col 3: 2,1,2,1,2,1
    // col 4: 1,2,1,2,1,2
    // col 5: 1,2,1,2,1,2
    // col 6: 2,1,2,1,2,1 -> wait: row 5 has 1,1,2,2,1,1,2 (4 ones, 3 twos).
    // If we pair each row: play cols [0,2,1,3,4,6,5] or pair cols (0,2), (1,3), (4,6), (5,?)
    // Actually on each row r (from 5 down to 0):
    // Even rows (5,3,1): P1 at 0,1,4,5? No, we need equal P1 & P2 across all 42!
    // Total 42 = 21 P1 + 21 P2.
    // Pair cols (0,1,4,5) vs (2,3,6): wait 4 vs 3 means 4*3=12 vs 3*3=9 -> 12+9=21! Wait:
    // If cols 0,1,4,5 have [1,2,1,2,1,2] (3 P1, 3 P2 each -> 12 P1, 12 P2) and cols 2,3,6 have [2,1,2,1,2,1] (3 P2, 3 P1 each -> 9 P1, 9 P2):
    // Total = 21 P1, 21 P2!
    // Check diagonals on that grid:
    // Row 5: 1 1 2 2 1 1 2
    // Row 4: 2 2 1 1 2 2 1
    // Row 3: 1 1 2 2 1 1 2
    // Row 2: 2 2 1 1 2 2 1
    // Row 1: 1 1 2 2 1 1 2
    // Row 0: 2 2 1 1 2 2 1
    // Check diag down-right from (2,0)=2: (2,0)=2, (3,1)=1 (diff!). From (2,1)=2: (2,1)=2,(3,2)=2,(4,3)=1 (broken!).
    // From (2,2)=1: (2,2)=1,(3,3)=2.
    // Wait: (3,1)=1, (4,2)=1, (5,3)=2. What about (1,1)=1, (2,2)=1, (3,3)=2?
    // Every diagonal alternates or breaks at col 2/3 or 4/5! Zero 4-in-a-rows!
    // To produce this strictly alternating P1, P2:
    // For each level r=0..5:
    // On even r (bottom r=0,2,4): P1 plays [0,1,4,5], P2 plays [2,3,6] -> wait that's 4 P1 and 3 P2!
    // So on level 0: P1 plays 0, P2 plays 2, P1 plays 1, P2 plays 3, P1 plays 4, P2 plays 6, P1 plays 5! (last is P1!)
    // Next on level 1: P2 starts! P2 plays 0, P1 plays 2, P2 plays 1, P1 plays 3, P2 plays 4, P1 plays 6, P2 plays 5!
    const evenLevel = "0213465";
    const oddLevel = "0213465";
    const drawLog =
      evenLevel + oddLevel + evenLevel + oddLevel + evenLevel + oddLevel;
    expect(drawLog).toHaveLength(CELLS);
    const drawState = applyLog(drawLog);
    expect(drawState.moves).toBe(42);
    expect(drawState.winner).toBeNull();
    expect(drawState.draw).toBe(true);
    expect(drawState.done).toBe(true);
    expect(drawState.legalCols).toEqual([]);
  });

  it("AI takes immediate winning move and blocks immediate threats reliably", () => {
    // Warm up JIT once before timing assertions
    chooseBestColumn("3");

    // P1 has 0, 1, 2 on bottom row (P2 played 6, 6, 5) -> P1 turn to win at col 3
    const t0 = performance.now();
    const winCol = chooseBestColumn("061625");
    const winMs = performance.now() - t0;
    expect(winCol).toBe(3);
    expect(winMs).toBeLessThan(60);

    // P1 has 0, 1, 2 on bottom row (P2 played 6, 5 -> now P2's 3rd move?):
    // Moves: P1:0, P2:6, P1:1, P2:5, P1:2 -> P2 must block at col 3!
    const t1 = performance.now();
    const blockCol = chooseBestColumn("06152");
    const blockMs = performance.now() - t1;
    expect(blockCol).toBe(3);
    expect(blockMs).toBeLessThan(60);

    // Vertical threat block: P1 has 3 in col 4
    const t2 = performance.now();
    const vBlock = chooseBestColumn("40414");
    const vMs = performance.now() - t2;
    expect(vBlock).toBe(4);
    expect(vMs).toBeLessThan(60);

    // Center preference on empty board
    const t3 = performance.now();
    const openCol = chooseBestColumn("");
    const openMs = performance.now() - t3;
    expect(openCol).toBe(3);
    expect(openMs).toBeLessThan(60);

    // Midgame depth-5 search timing
    const t4 = performance.now();
    const midCol = chooseBestColumn("33342241");
    const midMs = performance.now() - t4;
    expect(midCol).toBeGreaterThanOrEqual(0);
    expect(midCol).toBeLessThan(7);
    expect(midMs).toBeLessThan(60);
  });
});
