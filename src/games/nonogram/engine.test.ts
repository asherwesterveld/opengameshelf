import { describe, expect, it } from "vitest";
import {
  cloneNonogramGrid,
  countCluesTotal,
  countFilledCells,
  createEmptyGrid,
  deserializeNonogramGrid,
  generateNonogram,
  getRunClues,
  isLineSatisfied,
  isLineSolvable,
  isNonogramSolved,
  serializeNonogramGrid,
  type NonogramCell,
  type NonogramSize,
} from "./engine";

describe("Nonogram engine", () => {
  it("computes run-length clues accurately including empty lines", () => {
    expect(getRunClues([0, 0, 0, 0, 0])).toEqual([0]);
    expect(getRunClues(["x", 0, "x"])).toEqual([0]);
    expect(getRunClues([1, 1, 1, 1, 1])).toEqual([5]);
    expect(getRunClues([1, 0, 1, 1, 0, 1, 1, 1])).toEqual([1, 2, 3]);
    expect(getRunClues(["x", 1, 1, "x", 1])).toEqual([2, 1]);
  });

  it("generates deterministic, line-solvable puzzles for seeds 1..256 across 5x5, 8x8, 10x10 within budget", () => {
    const sizes: NonogramSize[] = [5, 8, 10];
    for (const size of sizes) {
      const a = generateNonogram(42, size);
      const b = generateNonogram(42, size);
      expect(a).toEqual(b);
      expect(a.rowClues).toHaveLength(size);
      expect(a.colClues).toHaveLength(size);
      expect(isNonogramSolved(a.solution, a.rowClues, a.colClues)).toBe(true);
      expect(isLineSolvable(a.rowClues, a.colClues)).toBe(true);
    }

    // Spot-check all 256 seeds on 10x10 (and 5x5, 8x8 sample) for speed and line-solvability
    const start = performance.now();
    for (let seed = 1; seed <= 256; seed++) {
      const p10 = generateNonogram(seed, 10);
      expect(p10.seed).toBe(seed);
      expect(isLineSolvable(p10.rowClues, p10.colClues)).toBe(true);
      expect(isNonogramSolved(p10.solution, p10.rowClues, p10.colClues)).toBe(true);
    }
    const elapsed = performance.now() - start;
    // Average per puzzle well under 15ms
    expect(elapsed / 256).toBeLessThan(15);

    for (const size of [5, 8] as const) {
      for (let seed = 1; seed <= 64; seed++) {
        const p = generateNonogram(seed, size);
        expect(isLineSolvable(p.rowClues, p.colClues)).toBe(true);
      }
    }
  });

  it("verifies solution by clue-satisfaction even when a board has multiple valid solutions", () => {
    // Classic 2x2-embedded 5x5 ambiguous clues: rows [1, 1, 0, 0, 0] / cols [1, 1, 0, 0, 0]
    const rowClues = [[1], [1], [0], [0], [0]];
    const colClues = [[1], [1], [0], [0], [0]];

    const solA: NonogramCell[][] = [
      [1, 0, 0, 0, 0],
      [0, 1, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
    ];
    const solB: NonogramCell[][] = [
      [0, 1, "x", 0, 0],
      [1, 0, 0, "x", 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
    ];

    expect(isNonogramSolved(solA, rowClues, colClues)).toBe(true);
    expect(isNonogramSolved(solB, rowClues, colClues)).toBe(true);

    // Unsatisfied if a cell is missing
    const incomplete = cloneNonogramGrid(solB);
    incomplete[1][0] = 0;
    expect(isNonogramSolved(incomplete, rowClues, colClues)).toBe(false);
  });

  it("tracks per-line clue satisfaction for clue dimming", () => {
    expect(isLineSatisfied([1, 0, 1, 1, "x"], [1, 2])).toBe(true);
    expect(isLineSatisfied([1, 1, 0, 1, 0], [1, 2])).toBe(false);
    expect(isLineSatisfied(["x", "x", 0, 0, 0], [0])).toBe(true);
  });

  it("serializes and deserializes grid state cleanly and counts filled cells", () => {
    const empty = createEmptyGrid(5);
    expect(countFilledCells(empty)).toBe(0);
    empty[0][1] = 1;
    empty[2][3] = "x";
    empty[4][4] = 1;
    expect(countFilledCells(empty)).toBe(2);

    const encoded = serializeNonogramGrid(empty);
    expect(encoded).toHaveLength(25);
    expect(/^[01x]+$/.test(encoded)).toBe(true);

    const decoded = deserializeNonogramGrid(encoded, 5);
    expect(decoded).toEqual(empty);
    expect(deserializeNonogramGrid("invalid", 5)).toBeNull();
    expect(deserializeNonogramGrid("0".repeat(24), 5)).toBeNull();

    const p = generateNonogram(7, 8);
    expect(countCluesTotal(p.rowClues)).toBe(countCluesTotal(p.colClues));
  });
});
