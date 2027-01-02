import { it, expect } from "vitest";
import { journal } from "./resume";
import { fresh, seal } from "./duel/game";
import { autoPlaceFleet } from "./duel/salvo";
import { newVeil, lockRoute } from "./expansion/veil";
import { generateSudoku, encodeValues } from "./games/sudoku/engine";
import { createEmptyGrid, serializeNonogramGrid } from "./games/nonogram/engine";
import { dealSpider, serializeSpider } from "./games/spider/engine";
import { generateNumMatch, serializeNumMatch } from "./games/nummatch/engine";
import { generateFlow } from "./games/flow/engine";

const mock = () => {
  const m = new Map();
  return {
    getItem: (k: string) => m.get(k),
    setItem: (k: string, v: string) => m.set(k, v),
    removeItem: (k: string) => m.delete(k),
  };
};
it("isolates slots, counts local finishes and remembers best", () => {
  const store = mock(),
    j = journal(store);
  j.save("solo", { level: 2, moves: 2, lights: "010101010" });
  j.save("race", { seats: 3, log: "432" });
  expect(journal(store).load("race")).toEqual({ seats: 3, log: "432" });
  j.finish("solo", 8);
  j.finish("solo", 11);
  expect(j.stats("solo")).toEqual({ count: 2, best: 8 });
  expect(j.load("solo")).toBeNull();
  expect(j.load("race")).toBeTruthy();
  j.remove("race");
  expect(j.load("race")).toBeNull();
});
it("rejects malformed and secret-bearing slots and handles denied storage", () => {
  const store = mock(),
    j = journal(store);
  for (const v of [
    { log: "0", seats: 3 },
    { seats: 3, log: "34", key: "do not store" },
    { seats: 2, log: "111", hand: {} },
    { seats: 2, log: "1", vsAi: false },
  ])
    expect(j.save("race", v)).toBe(false);
  expect(j.save("mail", {})).toBe(false);
  store.getItem = () => "{";
  expect(j.load("race")).toBeNull();
  store.setItem = () => {
    throw Error();
  };
  expect(j.save("race", { log: "1", seats: 2 })).toBe(false);
});

it("rejects an unsolvable 4x4 Green Light slot on save and restore", () => {
  const store = mock(),
    j = journal(store),
    slot = { level: 4, moves: 1, lights: "0111111111111111" };
  expect(j.save("solo", slot)).toBe(false);
  store.setItem("ogs:local:v1:solo", JSON.stringify(slot));
  expect(j.load("solo")).toBeNull();
});

it("restores legal Green Light boards", () => {
  const store = mock(),
    j = journal(store);
  // Turn off the top-left tile and its two neighbors.
  for (const [level, lights] of [
    [1, "001011111"],
    [4, "0011011111111111"],
  ] as const) {
    const slot = { level, moves: 1, lights };
    expect(j.save("solo", slot)).toBe(true);
    expect(journal(store).load("solo")).toEqual(slot);
  }
});

it("persists vsAi flag on solo AI multiplayer saves", () => {
  const store = mock(),
    j = journal(store);
  expect(j.save("triplet", { log: "01", vsAi: true })).toBe(true);
  expect(j.load("triplet")).toEqual({ log: "01", vsAi: true });
  expect(j.save("triplet", { log: "01", vsAi: false })).toBe(false);

  expect(j.save("pebbles", { log: "0", seats: 2, vsAi: true })).toBe(true);
  expect(j.save("edges", { log: "01", seats: 2, vsAi: true })).toBe(true);
  expect(j.save("race", { log: "3", seats: 2, vsAi: true })).toBe(true);
  expect(
    j.save("dice", {
      log: "011111",
      seats: 2,
      vsAi: true,
      hand: { dice: [1, 2, 3, 4, 5], held: [true, false, false, false, false], rolls: 1 },
    }),
  ).toBe(true);
});

it("validates and restores duel, salvo, orbit, and veil saves", async () => {
  const store = mock(),
    j = journal(store);

  const sealed = await seal(fresh(), 2);
  const duelSave = { mode: "solo", log: sealed.next, secrets: [sealed.secret] };
  expect(j.save("duel", duelSave)).toBe(true);
  expect(j.load("duel")).toEqual(duelSave);
  expect(j.save("duel", { mode: "mail", log: sealed.next, secrets: [] })).toBe(false);

  const salvoSave = {
    mode: "local",
    fleets: [autoPlaceFleet(), autoPlaceFleet()],
    shotsBy: [[0], []],
    turn: 1,
  };
  expect(j.save("salvo", salvoSave)).toBe(true);
  expect(j.load("salvo")).toEqual(salvoSave);
  expect(j.save("salvo", { ...salvoSave, shotsBy: [[99], []] })).toBe(false);

  const orbitSave = { level: 1, path: [0, null, null, null, null], checks: 1 };
  expect(j.save("orbit", orbitSave)).toBe(true);
  expect(j.load("orbit")).toEqual(orbitSave);
  expect(j.save("orbit", { level: 1, path: [2, null, null, null, null], checks: 0 })).toBe(true);
  expect(j.save("orbit", { level: 1, path: [2, 2, 2, null, null], checks: 0 })).toBe(false); // cell (2,2) is '.'
  expect(j.save("orbit", { level: 1, path: [0, 0, 1, 2, 3], checks: 1 })).toBe(false); // already solved

  const veilState = lockRoute(newVeil(), [0, 1, 1, 2], { gate: 1, lane: 1 });
  const veilSave = { mode: "solo", state: veilState, history: [] };
  expect(j.save("veil", veilSave)).toBe(true);
  expect(j.load("veil")).toEqual(veilSave);
  expect(j.save("veil", { mode: "solo", state: newVeil(), history: [] })).toBe(false);
});

it("validates and restores all 8 new game schemas and rejects malformed payloads", () => {
  const store = mock(),
    j = journal(store);

  const sud = generateSudoku(1, "medium");
  const sudSave = {
    seed: 1,
    diff: "medium" as const,
    values: encodeValues(sud.puzzle),
    notes: { "0": [1, 2] },
  };
  expect(j.save("sudoku", sudSave)).toBe(true);
  expect(j.save("sudoku", { ...sudSave, values: encodeValues(sud.solution) })).toBe(false);
  expect(j.save("sudoku", { ...sudSave, values: "123" })).toBe(false);

  const nonoSave = {
    seed: 2,
    size: 5 as const,
    grid: serializeNonogramGrid(createEmptyGrid(5)),
  };
  expect(j.save("nonogram", nonoSave)).toBe(true);
  expect(j.save("nonogram", { ...nonoSave, grid: "bad" })).toBe(false);

  const sp = dealSpider(3, 1);
  const spSave = {
    seed: 3,
    suits: 1 as const,
    state: serializeSpider(sp),
    moves: sp.moves,
  };
  expect(j.save("spider", spSave)).toBe(true);
  expect(j.save("spider", { ...spSave, moves: 99 })).toBe(false);

  const nm = generateNumMatch(4);
  const nmSave = serializeNumMatch(nm);
  expect(j.save("nummatch", nmSave)).toBe(true);
  expect(j.save("nummatch", { ...nmSave, rows: [[0, 0, 0]] })).toBe(false);

  const fl = generateFlow(5, 5);
  const flSave = {
    seed: 5,
    size: 5 as const,
    paths: { "0": [fl.pairs[0].start] },
  };
  expect(j.save("flow", flSave)).toBe(true);
  expect(j.save("flow", { ...flSave, paths: { "0": [99] } })).toBe(false);

  expect(j.save("connect4", { log: "334", vsAi: true })).toBe(true);
  expect(j.save("connect4", { log: "" })).toBe(false);
  expect(j.save("connect4", { log: "9" })).toBe(false);

  expect(j.save("chess", { moves: ["e2e4", "e7e5"], vsAi: true })).toBe(true);
  expect(j.save("chess", { moves: [] })).toBe(false);
  expect(j.save("chess", { moves: ["e2e5"] })).toBe(false);

  expect(j.save("cornerstone", { seats: 2, moves: ["p01:o0:r0:c0"], vsAi: true })).toBe(true);
  expect(j.save("cornerstone", { seats: 5, moves: ["p01:o0:r0:c0"] })).toBe(false);
  expect(j.save("cornerstone", { seats: 2, moves: ["p01:o0:r5:c5"] })).toBe(false);
});
