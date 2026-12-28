import { it, expect } from "vitest";
import { journal } from "./resume";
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
