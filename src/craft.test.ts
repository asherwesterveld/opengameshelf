import { expect, it } from "vitest";
import { journey, center } from "./engine/race";
import { jumps, move } from "./engine/games";
import { restore } from "./carjam/parking";
import type { Board } from "./carjam/engine/types";
it("maps each space to a single adjacent stop and replays every roll", () => {
  const spots = Array.from({ length: 36 }, (_, i) => center(i + 1));
  expect(new Set(spots.map(String)).size).toBe(36);
  for (let i = 1; i < 36; i++) {
    const [x, y] = spots[i];
    expect(Math.hypot(x - spots[i - 1][0], y - spots[i - 1][1])).toBe(100);
  }
  for (let i = 0; i < 36; i++)
    for (let d = 1; d <= 6; d++) expect(journey(i, d).end).toBe(move(i, d));
  for (const [n, end] of Object.entries(jumps))
    expect(journey(+n - 1, 1)).toMatchObject({ land: +n, end });
  expect(journey(34, 3).steps).toEqual([35, 36, 35]);
  expect(journey(34, 3).end).toBe(23);
});
it("only resumes legal slides and preserves assistance", () => {
  const board: Board = {
    vehicles: [
      { id: "X", orientation: "H", length: 2, row: 2, col: 0 },
      { id: "A", orientation: "V", length: 2, row: 1, col: 2 },
    ],
  };
  const saved = { code: "TEST", log: "A3X1", hints: 1, peek: true };
  expect(restore(board, "TEST", saved)?.board.vehicles[0].col).toBe(1);
  for (const log of ["X3", "X1", "A1", "A5", "A3X4", "B2", "A3X9", "X"])
    expect(restore(board, "TEST", { ...saved, log })).toBeNull();
  expect(restore(board, "OTHER", saved)).toBeNull();
  expect(restore(board, "TEST", { ...saved, hints: 4 })).toBeNull();
});
