import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parked, restore, slot } from "./parking";
import type { Board } from "./engine/types";

function makeStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
  };
}

const sampleBoard: Board = {
  vehicles: [
    { id: "X", orientation: "H", row: 2, col: 0, length: 2 },
    { id: "A", orientation: "V", row: 0, col: 2, length: 3 },
  ],
};

describe("carjam parking", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", makeStorage());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns null when empty or malformed", () => {
    expect(parked()).toBeNull();
    localStorage.setItem(slot, "{bad json");
    expect(parked()).toBeNull();
    localStorage.setItem(
      slot,
      JSON.stringify({ code: "bad code!", log: "X1", hints: 0, peek: false }),
    );
    expect(parked()).toBeNull();
    localStorage.setItem(
      slot,
      JSON.stringify({ code: "ABC-123", log: "X1", hints: 2, peek: false }),
    );
    expect(parked()).toBeNull();
  });

  it("accepts a valid parked save and restores legal moves", () => {
    const save = { code: "TEST-1", log: "A3X1", hints: 1, peek: false };
    localStorage.setItem(slot, JSON.stringify(save));
    expect(parked()).toEqual(save);
    const restored = restore(sampleBoard, "TEST-1", save);
    expect(restored).not.toBeNull();
    expect(restored?.board.vehicles.find((v) => v.id === "A")?.row).toBe(3);
    expect(restored?.board.vehicles.find((v) => v.id === "X")?.col).toBe(1);
  });

  it("rejects mismatched codes, collisions, out-of-bounds, and solved boards", () => {
    expect(
      restore(sampleBoard, "OTHER", {
        code: "TEST-1",
        log: "A1",
        hints: 0,
        peek: false,
      }),
    ).toBeNull();
    // Moving X to col 1 collides with A at col 2
    expect(
      restore(sampleBoard, "TEST-1", {
        code: "TEST-1",
        log: "X1",
        hints: 0,
        peek: false,
      }),
    ).toBeNull();
    // Moving A to row 4 goes out of bounds for length 3
    expect(
      restore(sampleBoard, "TEST-1", {
        code: "TEST-1",
        log: "A4",
        hints: 0,
        peek: false,
      }),
    ).toBeNull();
    // Moving X to exit col 4 means already solved
    expect(
      restore(sampleBoard, "TEST-1", {
        code: "TEST-1",
        log: "A3X4",
        hints: 0,
        peek: false,
      }),
    ).toBeNull();
  });
});
