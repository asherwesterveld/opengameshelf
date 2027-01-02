import { describe, expect, it } from "vitest";
import { sortGames } from "./sort";

const SAMPLE = [
  { id: "c", title: "Chess", category: "Strategy", seats: [2] },
  { id: "a", title: "Alpha", category: "Puzzle", seats: [1] },
  { id: "d", title: "Dice", category: "Dice", seats: [2, 3, 4] },
  { id: "b", title: "Beta", category: "Puzzle", seats: [2] },
];

describe("sortGames", () => {
  it("preserves original order for featured", () => {
    expect(sortGames(SAMPLE, "featured", new Set()).map((g) => g.id)).toEqual([
      "c",
      "a",
      "d",
      "b",
    ]);
  });

  it("sorts A–Z and Z–A", () => {
    expect(sortGames(SAMPLE, "az", new Set()).map((g) => g.title)).toEqual([
      "Alpha",
      "Beta",
      "Chess",
      "Dice",
    ]);
    expect(sortGames(SAMPLE, "za", new Set()).map((g) => g.title)).toEqual([
      "Dice",
      "Chess",
      "Beta",
      "Alpha",
    ]);
  });

  it("sorts favorites first while preserving original order within groups", () => {
    expect(
      sortGames(SAMPLE, "favorites", new Set(["b", "d"])).map((g) => g.id),
    ).toEqual(["d", "b", "c", "a"]);
  });

  it("sorts by most played descending with stable tie-breaking", () => {
    expect(
      sortGames(SAMPLE, "played", new Set(), { a: 5, b: 5, c: 1 }).map(
        (g) => g.id,
      ),
    ).toEqual(["a", "b", "c", "d"]);
  });

  it("sorts by category then title", () => {
    expect(
      sortGames(SAMPLE, "category", new Set()).map((g) => g.title),
    ).toEqual(["Dice", "Alpha", "Beta", "Chess"]);
  });

  it("sorts by max player count then title", () => {
    expect(
      sortGames(SAMPLE, "players", new Set()).map((g) => g.title),
    ).toEqual(["Alpha", "Beta", "Chess", "Dice"]);
  });
});
