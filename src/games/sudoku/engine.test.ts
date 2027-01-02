import { describe, expect, it } from "vitest";
import {
  countSolutions,
  decodeValues,
  encodeValues,
  generateSudoku,
  getConflicts,
  getHint,
  isSolved,
  prunePeerNotes,
  solveSudoku,
} from "./engine";

describe("sudoku engine", () => {
  it("is deterministic for a given seed and difficulty", () => {
    const a = generateSudoku(42, "medium");
    const b = generateSudoku(42, "medium");
    expect(a.puzzle).toEqual(b.puzzle);
    expect(a.solution).toEqual(b.solution);

    const c = generateSudoku(43, "medium");
    expect(c.puzzle).not.toEqual(a.puzzle);
  });

  it("generates uniquely solvable puzzles across seeds and difficulties in < 20ms", () => {
    const diffs = ["easy", "medium", "hard"] as const;
    const seeds = [1, 7, 19, 42, 88, 128, 199, 256];
    let maxMs = 0;

    for (const diff of diffs) {
      for (const seed of seeds) {
        const t0 = performance.now();
        const gen = generateSudoku(seed, diff);
        const dt = performance.now() - t0;
        if (dt > maxMs) maxMs = dt;

        expect(gen.puzzle).toHaveLength(81);
        expect(gen.solution).toHaveLength(81);
        expect(isSolved(gen.solution)).toBe(true);

        // Every given matches the solution
        for (let i = 0; i < 81; i++) {
          if (gen.puzzle[i] !== 0) {
            expect(gen.puzzle[i]).toBe(gen.solution[i]);
          }
        }

        // Uniquely solvable
        const check = countSolutions(gen.puzzle, 2, 20000);
        expect(check.exhausted).toBe(false);
        expect(check.count).toBe(1);

        const solved = solveSudoku(gen.puzzle);
        expect(solved).toEqual(gen.solution);

        const clues = gen.puzzle.filter((v) => v !== 0).length;
        if (diff === "easy") expect(clues).toBeGreaterThanOrEqual(38);
        if (diff === "medium") expect(clues).toBeLessThanOrEqual(36);
        if (diff === "hard") expect(clues).toBeLessThanOrEqual(30);
      }
    }

    expect(maxMs).toBeLessThan(20);
  });

  it("detects row, column, and box conflicts", () => {
    const gen = generateSudoku(12, "easy");
    const board = gen.solution.slice();
    expect(getConflicts(board).size).toBe(0);
    expect(isSolved(board, gen.solution)).toBe(true);

    // Introduce a duplicate in cell 0 matching cell 1
    board[0] = board[1];
    const conflicts = getConflicts(board);
    expect(conflicts.has(0)).toBe(true);
    expect(conflicts.has(1)).toBe(true);
    expect(isSolved(board, gen.solution)).toBe(false);
  });

  it("supports hints, save encoding/decoding, and peer note pruning", () => {
    const gen = generateSudoku(5, "medium");
    const emptyIdx = gen.puzzle.findIndex((v) => v === 0);
    expect(emptyIdx).toBeGreaterThanOrEqual(0);

    const hint = getHint(gen.puzzle, gen.solution);
    expect(hint).not.toBeNull();
    expect(hint!.value).toBe(gen.solution[hint!.index]);

    const work = gen.puzzle.slice();
    work[emptyIdx] = gen.solution[emptyIdx];
    const encoded = encodeValues(work);
    expect(encoded).toHaveLength(81);
    expect(decodeValues(encoded, gen.puzzle)).toEqual(work);

    const sameRowPeer = Math.floor(emptyIdx / 9) * 9 + ((emptyIdx + 1) % 9);
    const otherDigit = (gen.solution[emptyIdx] % 9) + 1;
    const notes = {
      [String(emptyIdx)]: [1, 2, 3],
      [String(sameRowPeer)]: [gen.solution[emptyIdx], otherDigit],
    };
    const pruned = prunePeerNotes(notes, emptyIdx, gen.solution[emptyIdx]);
    expect(pruned[String(emptyIdx)]).toBeUndefined();
    expect(pruned[String(sameRowPeer)]).toEqual([otherDigit]);
  });
});
