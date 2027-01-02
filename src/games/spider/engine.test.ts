import { describe, expect, it } from "vitest";
import {
  canDealStock,
  canMoveRun,
  cloneSpiderState,
  dealSpider,
  dealStock,
  deserializeSpider,
  findHint,
  isMovableRun,
  moveRun,
  serializeSpider,
  type Rank,
  type SpiderCard,
  type SpiderState,
  type Suit,
} from "./engine";

function card(suit: Suit, rank: Rank, faceUp = true): SpiderCard {
  return { suit, rank, faceUp };
}

function makeEmptyState(suits: 1 | 2 | 4 = 1): SpiderState {
  return {
    seed: 1,
    suits,
    tableau: Array.from({ length: 10 }, () => []),
    stock: [],
    completedRuns: [],
    moves: 0,
    won: false,
  };
}

describe("Spider Solitaire engine", () => {
  it("deals 104 cards deterministically with exact tableau and stock invariants for 1, 2, and 4 suits", () => {
    for (const suits of [1, 2, 4] as const) {
      const a = dealSpider(17, suits);
      const b = dealSpider(17, suits);
      expect(a).toEqual(b);

      expect(a.tableau).toHaveLength(10);
      expect(a.stock).toHaveLength(5);
      expect(a.completedRuns).toHaveLength(0);
      expect(a.won).toBe(false);

      let tableauCount = 0;
      for (let col = 0; col < 10; col++) {
        const expectedLen = col < 4 ? 6 : 5;
        expect(a.tableau[col]).toHaveLength(expectedLen);
        for (let i = 0; i < expectedLen; i++) {
          expect(a.tableau[col][i].faceUp).toBe(i === expectedLen - 1);
        }
        tableauCount += expectedLen;
      }
      expect(tableauCount).toBe(54);

      for (const pile of a.stock) {
        expect(pile).toHaveLength(10);
        expect(pile.every((c) => !c.faceUp)).toBe(true);
      }

      // Total card count = 104 across expected suits
      const allCards = [...a.tableau.flat(), ...a.stock.flat()];
      expect(allCards).toHaveLength(104);
      const distinctSuits = new Set(allCards.map((c) => c.suit));
      expect(distinctSuits.size).toBe(suits);
    }
  });

  it("allows moving same-suit descending runs and blocks mixed-suit multi-card moves", () => {
    const state = makeEmptyState(2);
    state.tableau[0] = [
      card("hearts", 9, true),
      card("spades", 8, true),
      card("spades", 7, true),
      card("spades", 6, true),
    ];
    state.tableau[1] = [card("hearts", 9, true)];
    state.tableau[2] = [card("hearts", 8, true)];

    // Mixed suit from index 0 (9H, 8S, 7S, 6S) is NOT movable as a unit
    expect(isMovableRun(state.tableau[0], 0)).toBe(false);
    // Same-suit sub-run starting at 8S (index 1) or split at 7S (index 2) IS movable
    expect(isMovableRun(state.tableau[0], 1)).toBe(true);
    expect(isMovableRun(state.tableau[0], 2)).toBe(true);

    // 8S..6S can move onto 9H (any suit rank+1) or empty column 3
    expect(canMoveRun(state, 0, 1, 1)).toBe(true);
    expect(canMoveRun(state, 0, 1, 3)).toBe(true);
    // 7S..6S can move onto 8H (column 2), splitting the spades run
    expect(canMoveRun(state, 0, 2, 2)).toBe(true);
    // 8S cannot move onto 8H
    expect(canMoveRun(state, 0, 1, 2)).toBe(false);

    const moved = moveRun(state, 0, 2, 2);
    expect(moved.ok).toBe(true);
    if (moved.ok) {
      expect(moved.next.tableau[0].map((c) => c.rank)).toEqual([9, 8]);
      expect(moved.next.tableau[2].map((c) => c.rank)).toEqual([8, 7, 6]);
      expect(moved.next.moves).toBe(1);
    }
  });

  it("blocks stock deals when any tableau column is empty and deals 10 face-up cards when all columns are filled", () => {
    const state = dealSpider(5, 1);
    expect(canDealStock(state).ok).toBe(true);

    const withEmpty = cloneSpiderState(state);
    withEmpty.tableau[4] = [];
    const blocked = canDealStock(withEmpty);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.reason).toMatch(/empty column/i);
    }
    expect(dealStock(withEmpty).ok).toBe(false);

    const dealt = dealStock(state);
    expect(dealt.ok).toBe(true);
    if (dealt.ok) {
      expect(dealt.next.stock).toHaveLength(4);
      for (let col = 0; col < 10; col++) {
        const expectedLen = (col < 4 ? 6 : 5) + 1;
        expect(dealt.next.tableau[col]).toHaveLength(expectedLen);
        expect(dealt.next.tableau[col][expectedLen - 1].faceUp).toBe(true);
      }
    }
  });

  it("automatically removes completed K..A same-suit runs, flips exposed face-down card, and wins at 8 runs", () => {
    const state = makeEmptyState(1);
    state.tableau[0] = [
      card("spades", 5, false),
      ...Array.from({ length: 12 }, (_, i) => card("spades", (13 - i) as Rank, true)),
    ];
    state.tableau[1] = [card("spades", 1, true)];
    state.completedRuns = Array.from({ length: 7 }, () => "spades" as const);

    const res = moveRun(state, 1, 0, 0);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.completedSuit).toBe("spades");
      expect(res.next.completedRuns).toHaveLength(8);
      expect(res.next.won).toBe(true);
      // Face-down 5S underneath the removed K..A run flips face-up!
      expect(res.next.tableau[0]).toEqual([card("spades", 5, true)]);
    }
  });

  it("supports clean undo snapshots and finds meaningful hints", () => {
    const initial = dealSpider(12, 1);
    const snapshot = cloneSpiderState(initial);

    // Build a deterministic hint scenario where moving completes a run
    const s = makeEmptyState(1);
    s.tableau[0] = [
      card("spades", 4, false),
      ...Array.from({ length: 11 }, (_, i) => card("spades", (13 - i) as Rank, true)),
    ];
    s.tableau[1] = [card("spades", 2, true), card("spades", 1, true)];

    const hint = findHint(s);
    expect(hint).not.toBeNull();
    expect(hint?.type).toBe("move");
    if (hint?.type === "move") {
      expect(hint.fromCol).toBe(1);
      expect(hint.toCol).toBe(0);
    }

    // Snapshot remains untouched after mutations on initial
    const dealt = dealStock(initial);
    expect(dealt.ok).toBe(true);
    expect(snapshot.stock).toHaveLength(5);
    expect(snapshot.moves).toBe(0);
  });

  it("serializes and deserializes Spider states with strict 104-card validation", () => {
    const initial = dealSpider(33, 2);
    const serialized = serializeSpider(initial);
    const restored = deserializeSpider(serialized);
    expect(restored).toEqual(initial);

    // Reject missing cards / corrupted multiset
    const tampered = {
      ...serialized,
      tableau: serialized.tableau.map((col, idx) =>
        idx === 0 ? col.slice(0, -1) : col,
      ),
    };
    expect(deserializeSpider(tampered)).toBeNull();

    // Reject face-up card in stock
    const badStock = {
      ...serialized,
      stock: serialized.stock.map((pile, i) =>
        i === 0 ? pile.map((c, j) => (j === 0 ? c.replace(/d$/, "u") : c)) : pile,
      ),
    };
    expect(deserializeSpider(badStock)).toBeNull();

    // Reject invalid seed
    expect(deserializeSpider({ ...serialized, seed: 0 })).toBeNull();
    expect(deserializeSpider({ ...serialized, seed: 257 })).toBeNull();
  });
});
