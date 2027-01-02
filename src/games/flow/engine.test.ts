import { describe, expect, it } from "vitest";
import {
  clearFlow,
  countConnectedPairs,
  countCoveredCells,
  generateFlow,
  getPrintableFlow,
  isFlowWon,
  isOrthogonal,
  isPairConnected,
  restoreFlow,
  serializeFlow,
  startAtCell,
  stepPipeToCell,
  tapCell,
  undoFlow,
  type FlowSize,
  type FlowState,
} from "./engine";

describe("Pipe Connect engine", () => {
  it("generates 100% full-coverage solvable boards across all 256 seeds and sizes 5, 6, 7", () => {
    const sizes: FlowSize[] = [5, 6, 7];
    const failures: string[] = [];

    for (const size of sizes) {
      for (let seed = 1; seed <= 256; seed++) {
        const puzzle = generateFlow(seed, size);
        if (puzzle.seed !== seed || puzzle.size !== size) {
          failures.push(`${size}x${size} seed ${seed}: metadata mismatch`);
          continue;
        }
        if (puzzle.pairs.length < 5 || puzzle.pairs.length > 7) {
          failures.push(`${size}x${size} seed ${seed}: pair count ${puzzle.pairs.length}`);
          continue;
        }

        const covered = new Set<number>();
        for (const pair of puzzle.pairs) {
          const solPath = puzzle.solution[String(pair.id)];
          if (
            !solPath ||
            solPath.length < 3 ||
            solPath[0] !== pair.start ||
            solPath[solPath.length - 1] !== pair.end ||
            !isPairConnected(pair, solPath)
          ) {
            failures.push(`${size}x${size} seed ${seed} pair ${pair.id}: invalid endpoints/path`);
            break;
          }

          for (let i = 0; i < solPath.length; i++) {
            const cell = solPath[i];
            if (cell < 0 || cell >= size * size || covered.has(cell)) {
              failures.push(`${size}x${size} seed ${seed}: invalid or duplicate cell ${cell}`);
              break;
            }
            covered.add(cell);
            if (i > 0 && !isOrthogonal(solPath[i - 1], cell, size)) {
              failures.push(`${size}x${size} seed ${seed}: non-orthogonal step`);
              break;
            }
          }
        }

        if (covered.size !== size * size) {
          failures.push(`${size}x${size} seed ${seed}: covered ${covered.size}/${size * size}`);
          continue;
        }

        const solvedState: FlowState = {
          ...puzzle,
          paths: puzzle.solution,
        };
        if (!isFlowWon(solvedState)) {
          failures.push(`${size}x${size} seed ${seed}: embedded solution did not win`);
        }
      }
    }

    expect(failures).toEqual([]);
    expect(generateFlow(19, 6).pairs).toEqual(generateFlow(19, 6).pairs);
    expect(getPrintableFlow(19, 6).pairs).toEqual(generateFlow(19, 6).pairs);
  });

  it("supports path drawing, backtracking onto own path, and truncating crossed opponent pipes", () => {
    const custom: FlowState = {
      seed: 1,
      size: 5,
      pairs: [
        { id: 0, label: "A", color: "#f08c55", start: 0, end: 4 },
        { id: 1, label: "B", color: "#f2c45a", start: 6, end: 16 },
      ],
      solution: {},
      paths: {},
      activePairId: null,
      history: [],
    };

    // Draw A from 0 -> 1 -> 2 -> 3
    let s = startAtCell(custom, 0);
    expect(s.activePairId).toBe(0);
    s = stepPipeToCell(s, 1).state;
    s = stepPipeToCell(s, 2).state;
    s = stepPipeToCell(s, 3).state;
    // Orthogonal backtrack step onto cell 2, then tap-backtrack onto cell 1
    const backStep = stepPipeToCell(s, 2);
    expect(backStep.stepped).toBe(true);
    expect(backStep.state.paths["0"]).toEqual([0, 1, 2]);
    const backTap = tapCell(backStep.state, 1);
    expect(backTap.paths["0"]).toEqual([0, 1]);

    // Re-extend A: 0 -> 1 -> 2 -> 3 -> 4
    s = stepPipeToCell(backTap, 2).state;
    s = stepPipeToCell(s, 3).state;
    s = stepPipeToCell(s, 4).state;
    expect(isPairConnected(custom.pairs[0], s.paths["0"])).toBe(true);

    // Cannot extend past completed pair
    const beyond = stepPipeToCell(s, 9);
    expect(beyond.stepped).toBe(false);

    // Draw B from 6 -> 1 (crosses A at cell 1, truncating A to [0])
    s = startAtCell(s, 6);
    const cross = stepPipeToCell(s, 1);
    expect(cross.stepped).toBe(true);
    expect(cross.state.paths["1"]).toEqual([6, 1]);
    expect(cross.state.paths["0"]).toEqual([0]);

    // Cannot step B onto A's endpoint (cell 0)
    const hitEndpoint = stepPipeToCell(cross.state, 0);
    expect(hitEndpoint.stepped).toBe(false);
  });

  it("supports tap-by-tap stepping and undo/clear", () => {
    const custom: FlowState = {
      seed: 1,
      size: 5,
      pairs: [
        { id: 0, label: "A", color: "#f08c55", start: 0, end: 2 },
      ],
      solution: {},
      paths: {},
      activePairId: null,
      history: [],
    };

    let s = tapCell(custom, 0); // select A at 0
    s = tapCell(s, 1); // step to 1
    s = tapCell(s, 2); // step to 2 (completes pair)
    expect(isPairConnected(custom.pairs[0], s.paths["0"])).toBe(true);
    expect(s.activePairId).toBeNull();

    const undone = undoFlow(s);
    expect(undone.undone).toBe(true);
    expect(undone.state.paths["0"]).toEqual([0, 1]);

    const cleared = clearFlow(undone.state);
    expect(Object.keys(cleared.paths).length).toBe(0);
    expect(undoFlow(cleared).state.paths["0"]).toEqual([0, 1]);
  });

  it("requires 100% cell coverage in addition to all pairs connected to win", () => {
    const puzzle = generateFlow(7, 5);
    // Construct a state where all pairs are connected only if coverage < 100%
    // Test with a custom 5x5 board where A connects directly 0->1->2 leaving 22 cells empty
    const partialWin: FlowState = {
      ...puzzle,
      pairs: [{ id: 0, label: "A", color: "#f08c55", start: 0, end: 2 }],
      paths: { "0": [0, 1, 2] },
    };
    expect(countConnectedPairs(partialWin)).toBe(1);
    expect(countCoveredCells(partialWin)).toBe(3);
    expect(isFlowWon(partialWin)).toBe(false);

    // Solving using the full embedded solution covers 100% of cells and wins
    const fullWin: FlowState = {
      ...puzzle,
      paths: puzzle.solution,
    };
    expect(countConnectedPairs(fullWin)).toBe(puzzle.pairs.length);
    expect(countCoveredCells(fullWin)).toBe(25);
    expect(isFlowWon(fullWin)).toBe(true);
  });

  it("serializes and restores saved flow state safely", () => {
    const puzzle = generateFlow(12, 6);
    const pair0 = puzzle.pairs[0];
    const sol0 = puzzle.solution[String(pair0.id)];
    let s = startAtCell(puzzle, sol0[0]);
    for (let i = 1; i < sol0.length; i++) {
      s = stepPipeToCell(s, sol0[i]).state;
    }

    const saved = serializeFlow(s);
    const restored = restoreFlow(saved);
    expect(restored.seed).toBe(12);
    expect(restored.size).toBe(6);
    expect(restored.paths[String(pair0.id)]).toEqual(sol0);
  });
});
