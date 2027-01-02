import { describe, expect, it } from "vitest";
import {
  evaluateDiceHold,
  pickDiceCategory,
  pickEdgesAction,
  pickEdgesMove,
  pickPebblesAction,
  pickPebblesMove,
  pickRaceRoll,
  pickTripletMove,
} from "./ai";
import { play as playRule } from "../engine/play";
import { classicPoints } from "../engine/games";
import { pickDuelBid } from "../duel/duelAi";
import { fresh as freshDuel, replay as replayDuel, seal } from "../duel/game";
import { pickSalvoVolley, placeAiFleet } from "../duel/salvoAi";
import { validFleet } from "../duel/salvo";
import { pickVeilRoute, pickVeilTraps } from "../expansion/veilAi";
import { lockRoute, lockTraps, newVeil } from "../expansion/veil";

describe("M1A Solo AI engines", () => {
  describe("Triplet AI", () => {
    it("takes an immediate winning move", () => {
      // Turn 0 (◆): 0, Turn 1 (○): 4, Turn 2 (◆): 1, Turn 3 (○): 5
      // Log "0415": ◆ has 0,1 (needs 2 to win row 0); ○ has 4,5 (needs 6 to win row 1).
      // Turn 4 is ◆ -> plays 2 to win immediately.
      expect(pickTripletMove("0415")).toBe(2);
    });

    it("blocks opponent immediate 3-in-a-row threat", () => {
      // Turn 0 (◆): 0, Turn 1 (○): 5, Turn 2 (◆): 1 -> ◆ threatens 2! Turn 3 is ○.
      expect(pickTripletMove("051")).toBe(2);
    });

    it("always returns a valid empty square in < 150ms", () => {
      const start = performance.now();
      const move = pickTripletMove("");
      const elapsed = performance.now() - start;
      expect(move).toBeGreaterThanOrEqual(0);
      expect(move).toBeLessThan(16);
      expect(elapsed).toBeLessThan(150);
      const reply = pickTripletMove(move.toString(16));
      expect(reply).toBeGreaterThanOrEqual(0);
      expect(reply).toBeLessThan(16);
      expect(reply).not.toBe(move);
    });
  });

  describe("Pebble Banks (Nim) AI", () => {
    it("computes optimal Nim-sum moves for classic and preset banks", () => {
      // [1, 2, 2] -> Nim-sum is 1 -> must take 1 from bank 0 to reach [0, 2, 2]
      expect(pickPebblesMove([1, 2, 2])).toEqual({ bank: 0, take: 1 });
      // [1, 3, 5] -> 1 ^ 3 ^ 5 = 7 -> bank 2 (5 ^ 7 = 2, wait 5 ^ 7 = 2 < 5, take 3!)
      // Wait: 1 ^ 7 = 6 > 1; 3 ^ 7 = 4 > 3; 5 ^ 7 = 2 < 5 -> take 3 from bank 2 -> [1, 3, 2] (1^3^2=0)
      expect(pickPebblesMove([1, 3, 5])).toEqual({ bank: 2, take: 3 });
      // [0, 2, 2] -> Nim-sum is 0 -> falls back to valid move (1 stone from largest bank)
      const fallback = pickPebblesMove([0, 2, 2]);
      expect(fallback.take).toBe(1);
      expect([1, 2]).toContain(fallback.bank);
    });

    it("produces legal actions for play('pebbles', log)", () => {
      // After human plays action 0 (take 1 from bank 0 -> [0, 2, 3]), AI should equalize to [0, 2, 2] (action 3: bank 3 take 1)
      const action = pickPebblesAction("0");
      expect(action).toBe(3);
      const next = playRule("pebbles", "0" + action);
      expect("board" in next && next.board).toEqual([0, 2, 2]);
    });
  });

  describe("Edge Market minimax DP AI", () => {
    it("chooses the optimal end on asymmetric arrays", () => {
      // [10, 1, 9, 2]: taking Left (10) leaves [1, 9, 2] where opp gets max 9 -> 10 + 1 - (9 + 2) = 0?
      // Better: Left=10 -> opp picks 1 or 2: if opp picks 2, we get 9! Net: (10+9)-(2+1)=16. If opp picks 1, we get 9 -> (10+9)-(1+2)=16.
      // Taking Right=2 -> opp picks 10 -> we get 1 or 9. Clearly Left (0) is optimal!
      expect(pickEdgesMove([10, 1, 9, 2])).toBe(0);
      // [2, 9, 1, 10] -> Right (1) is optimal!
      expect(pickEdgesMove([2, 9, 1, 10])).toBe(1);
    });

    it("produces legal actions on Edge Market starting board", () => {
      const action = pickEdgesAction("");
      expect([0, 1]).toContain(action);
      const next = playRule("edges", String(action));
      expect("board" in next && next.board.length).toBe(7);
    });
  });

  describe("High Five & Snakes/Ladders AI", () => {
    it("holds five-of-a-kind and picks Five alike category", () => {
      const open = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
      const evalRes = evaluateDiceHold([6, 6, 6, 6, 6], 2, open, 0);
      expect(evalRes.hold).toEqual([true, true, true, true, true]);
      expect(evalRes.category).toBe(11);
    });

    it("picks the highest-scoring open category with upper bonus awareness", () => {
      // Upper total is 45; rolling [6,6,6,1,2] gives 18 in Sixes -> 45+18=63 (+35 bonus!)
      const cat = pickDiceCategory([6, 6, 6, 1, 2], [5, 6, 12], 45);
      expect(cat).toBe(5);
      // Verify classicPoints matches valid range
      expect(classicPoints([6, 6, 6, 1, 2])[cat]).toBe(18);
    });

    it("rolls 1..6 for Snakes & Ladders", () => {
      for (let i = 0; i < 30; i++) {
        const r = pickRaceRoll();
        expect(r).toBeGreaterThanOrEqual(1);
        expect(r).toBeLessThanOrEqual(6);
      }
    });
  });

  describe("Tide Vault AI", () => {
    it("returns a legal bid compatible with seal()", async () => {
      const log = freshDuel();
      const humanLocked = await seal(log, 2);
      const state = await replayDuel(humanLocked.next);
      const bid = pickDuelBid(state);
      expect(Number.isInteger(bid)).toBe(true);
      expect(bid).toBeGreaterThanOrEqual(0);
      expect(bid).toBeLessThanOrEqual(Math.min(4, state.coins[state.player]));
      const botLocked = await seal(humanLocked.next, bid);
      const bothLocked = await replayDuel(botLocked.next);
      expect(bothLocked.phase).toBe(2);
    });
  });

  describe("Salvo Fleet AI", () => {
    it("places valid fleets and targets cells adjacent to hits", () => {
      for (let i = 0; i < 10; i++) {
        expect(validFleet(placeAiFleet())).toBe(true);
      }
      const volley = pickSalvoVolley([14], [{ cell: 14, hit: true, sunk: null }], 3);
      expect(volley).toHaveLength(3);
      expect(new Set(volley).size).toBe(3);
      expect(volley).not.toContain(14);
      // Orthogonal neighbors of cell 14 (row 2, col 2) are 8, 20, 13, 15.
      expect(volley.some((c) => [8, 13, 15, 20].includes(c))).toBe(true);
    });
  });

  describe("Veil Run AI", () => {
    it("generates legal Runner routes/signals and legal Watcher traps", () => {
      const start = newVeil();
      for (let i = 0; i < 15; i++) {
        const { route, signal } = pickVeilRoute();
        const afterPlan = lockRoute(start, route, signal);
        expect(afterPlan.phase).toBe("watch");
        const traps = pickVeilTraps(signal);
        const afterWatch = lockTraps(afterPlan, traps);
        expect(afterWatch.phase).toBe("reveal");
      }
    });
  });
});
