import { describe, expect, it } from "vitest";
import {
  NUMMATCH_COLS,
  NUMMATCH_MAX_ADDS,
  addRow,
  clearPair,
  countRemainingDigits,
  findHint,
  generateNumMatch,
  getPrintableNumMatch,
  hasValidMoves,
  isCleared,
  isStuck,
  isValidPair,
  restoreNumMatch,
  serializeNumMatch,
  undoNumMatch,
  type NumMatchState,
} from "./engine";

function makeState(
  rows: number[][],
  addsLeft = NUMMATCH_MAX_ADDS,
  score = 0,
): NumMatchState {
  return {
    seed: 1,
    rows: rows.map((r) => r.slice()),
    addsLeft,
    score,
    history: [],
  };
}

describe("Number Match engine", () => {
  it("generates deterministic 3-4 row grids for seeds 1..256 with an initial valid move", () => {
    for (let seed = 1; seed <= 256; seed++) {
      const state = generateNumMatch(seed);
      expect(state.seed).toBe(seed);
      expect(state.addsLeft).toBe(5);
      expect(state.rows.length).toBeGreaterThanOrEqual(3);
      expect(state.rows.length).toBeLessThanOrEqual(4);
      for (const row of state.rows) {
        expect(row.length).toBe(NUMMATCH_COLS);
        for (const d of row) {
          expect(d).toBeGreaterThanOrEqual(1);
          expect(d).toBeLessThanOrEqual(9);
        }
      }
      expect(hasValidMoves(state)).toBe(true);
    }

    expect(generateNumMatch(42).rows).toEqual(generateNumMatch(42).rows);
    expect(getPrintableNumMatch(42).rows).toEqual(generateNumMatch(42).rows);
  });

  it("matches same-digit and sum-to-10 pairs and rejects non-matching digits", () => {
    const state = makeState([
      [4, 4, 3, 7, 2, 5, 1, 9, 8],
    ]);

    expect(isValidPair(state, { r: 0, c: 0 }, { r: 0, c: 1 })).toBe(true); // 4 == 4
    expect(isValidPair(state, { r: 0, c: 2 }, { r: 0, c: 3 })).toBe(true); // 3 + 7 == 10
    expect(isValidPair(state, { r: 0, c: 1 }, { r: 0, c: 2 })).toBe(false); // 4 and 3
    expect(isValidPair(state, { r: 0, c: 0 }, { r: 0, c: 0 })).toBe(false); // same cell
  });

  it("matches along row, column, and diagonals only when no active cells sit between", () => {
    const state = makeState([
      [5, 0, 5, 1, 2, 3, 4, 6, 8],
      [2, 0, 9, 0, 4, 7, 1, 3, 2],
      [5, 1, 3, 6, 0, 8, 9, 4, 8],
    ]);

    // Row across cleared cell (0,1)
    expect(isValidPair(state, { r: 0, c: 0 }, { r: 0, c: 2 })).toBe(true);
    // Row blocked by (0,2)
    expect(isValidPair(state, { r: 0, c: 0 }, { r: 0, c: 5 })).toBe(false);

    // Column across cleared cell (1,1) -> wait (0,1) is 0, test col 0: (0,0)=5, (1,0)=2, (2,0)=5 -> blocked
    expect(isValidPair(state, { r: 0, c: 0 }, { r: 2, c: 0 })).toBe(false);
    // Clear (1,0) by setting 0 and test column across cleared cell
    const colOpen = makeState([
      [5, 1, 2, 3, 4, 5, 6, 7, 8],
      [0, 9, 8, 7, 6, 5, 4, 3, 2],
      [5, 2, 3, 4, 5, 6, 7, 8, 9],
    ]);
    expect(isValidPair(colOpen, { r: 0, c: 0 }, { r: 2, c: 0 })).toBe(true);

    // Diagonal down-right across cleared (1,1): (0,0)=5 to (2,2)=5
    const diagOpen = makeState([
      [5, 1, 2, 3, 4, 5, 6, 7, 8],
      [9, 0, 8, 7, 6, 5, 4, 3, 2],
      [1, 2, 5, 4, 5, 6, 7, 8, 9],
    ]);
    expect(isValidPair(diagOpen, { r: 0, c: 0 }, { r: 2, c: 2 })).toBe(true);
    // Diagonal down-left from (0,2)=2 to (2,0)=8 (sum 10) across cleared (1,1)
    const diagAnti = makeState([
      [1, 9, 2, 3, 4, 5, 6, 7, 8],
      [9, 0, 8, 7, 6, 5, 4, 3, 2],
      [8, 2, 5, 4, 5, 6, 7, 8, 9],
    ]);
    expect(isValidPair(diagAnti, { r: 0, c: 2 }, { r: 2, c: 0 })).toBe(true);
  });

  it("does not allow diagonal wraparound across grid edges", () => {
    // (0,8)=5 and (1,0)=3 (blocker for reading-order wrap) and (1,1)=5 (would wrap diagonally if allowed)
    // Also (0,7)=4 and (1,8)=1, (2,0)=6 -> (0,7) to (2,0) should NOT wrap diagonally!
    const state = makeState([
      [1, 2, 3, 4, 9, 8, 7, 4, 5],
      [3, 5, 9, 2, 1, 6, 8, 2, 1],
      [6, 7, 8, 9, 1, 2, 3, 4, 9],
    ]);

    expect(isValidPair(state, { r: 0, c: 8 }, { r: 1, c: 1 })).toBe(false);
    expect(isValidPair(state, { r: 0, c: 7 }, { r: 2, c: 0 })).toBe(false);
  });

  it("matches in reading-order wrap across end of row r to start of row r+1 skipping cleared cells", () => {
    const state = makeState([
      [1, 2, 3, 4, 5, 6, 7, 8, 0],
      [0, 0, 2, 9, 1, 3, 4, 5, 6],
    ]);
    // Last active in row 0 is (0,7)=8, first active in row 1 is (1,2)=2 -> 8 + 2 = 10
    expect(isValidPair(state, { r: 0, c: 7 }, { r: 1, c: 2 })).toBe(true);
    // (0,7)=8 and (1,3)=9 are separated by (1,2)=2
    expect(isValidPair(state, { r: 0, c: 7 }, { r: 1, c: 3 })).toBe(false);
  });

  it("collapses empty rows immediately before subsequent adjacency checks", () => {
    // Row 1 only has (1,0)=4 and (1,1)=6; clearing them collapses row 1 immediately,
    // bringing row 0 (0,0)=7 and row 2 (now row 1) (1,0)=3 directly adjacent in col 0!
    const initial = makeState([
      [7, 1, 2, 3, 4, 5, 6, 8, 9],
      [4, 6, 0, 0, 0, 0, 0, 0, 0],
      [3, 8, 9, 1, 2, 4, 5, 6, 7],
    ]);

    // Before clearing row 1, (0,0)=7 and (2,0)=3 are blocked by (1,0)=4
    expect(isValidPair(initial, { r: 0, c: 0 }, { r: 2, c: 0 })).toBe(false);

    const res = clearPair(initial, { r: 1, c: 0 }, { r: 1, c: 1 });
    expect(res.cleared).toBe(true);
    expect(res.collapsedRows).toBe(1);
    expect(res.state.rows.length).toBe(2);
    // Now (0,0)=7 and (1,0)=3 are adjacent!
    expect(isValidPair(res.state, { r: 0, c: 0 }, { r: 1, c: 0 })).toBe(true);
  });

  it("enforces addRow max 5 uses and appends active digits in reading order", () => {
    let state = makeState([
      [1, 0, 2, 0, 3, 0, 4, 0, 9],
    ]);
    for (let i = 0; i < 5; i++) {
      const prevRemaining = countRemainingDigits(state);
      const res = addRow(state);
      expect(res.added).toBe(true);
      state = res.state;
      expect(state.addsLeft).toBe(4 - i);
      expect(countRemainingDigits(state)).toBe(prevRemaining * 2);
    }

    // 6th call must be rejected
    const sixth = addRow(state);
    expect(sixth.added).toBe(false);
    expect(sixth.state.addsLeft).toBe(0);
  });

  it("supports undo and detects win and stuck states", () => {
    const almostWon = makeState([
      [5, 5, 0, 0, 0, 0, 0, 0, 0],
    ]);
    expect(isCleared(almostWon)).toBe(false);
    const wonRes = clearPair(almostWon, { r: 0, c: 0 }, { r: 0, c: 1 });
    expect(wonRes.cleared).toBe(true);
    expect(isCleared(wonRes.state)).toBe(true);
    expect(isStuck(wonRes.state)).toBe(false);
    expect(findHint(wonRes.state)).toBeNull();

    const undone = undoNumMatch(wonRes.state);
    expect(undone.undone).toBe(true);
    expect(isCleared(undone.state)).toBe(false);
    expect(undone.state.rows).toEqual(almostWon.rows);

    // Stuck board: no valid pairs and 0 adds left
    const stuckBoard = makeState(
      [
        [1, 2, 4, 7, 1, 2, 4, 7, 1],
      ],
      0,
    );
    expect(hasValidMoves(stuckBoard)).toBe(false);
    expect(isStuck(stuckBoard)).toBe(true);
  });

  it("serializes and restores saved state cleanly", () => {
    const original = generateNumMatch(17);
    const hint = findHint(original)!;
    const afterPair = clearPair(original, hint[0], hint[1]).state;
    const saved = serializeNumMatch(afterPair);
    const restored = restoreNumMatch(saved);
    expect(restored.seed).toBe(17);
    expect(restored.rows).toEqual(afterPair.rows);
    expect(restored.score).toBe(afterPair.score);
    expect(restored.addsLeft).toBe(afterPair.addsLeft);
  });
});
