import { it, expect } from "vitest";
import { play, daily, record, available } from "./play";
it("replays only legal moves until a terminal state", () => {
  expect(play("pebbles", "025").winner).toBe(1);
  expect(() => play("pebbles", "00")).toThrow();
  expect(() => play("pebbles", "0251")).toThrow();
  expect(play("edges", "00000000").totals).toEqual([18, 18]);
  expect(() => play("edges", "2")).toThrow();
  expect(() => play("edges", "", 3)).toThrow();
  expect(() => play("constructor", "0")).toThrow();
  expect(() => play("unknown", "0")).toThrow();
  expect(() => play("edges", "0".repeat(33))).toThrow();
});
it("combines player counts with transport restrictions", () => {
  expect(available("race", "live", 3)).toBe(true);
  expect(available("race", "mail", 3)).toBe(true);
  expect(available("race", "ble", 3, false)).toBe(false);
  expect(available("race", "ble", 3, true)).toBe(true);
  expect(available("veil", "mail", 2)).toBe(false);
  expect(available("duel", "mail", 2, true)).toBe(false);
  expect(available("solo", "solo", 1)).toBe(true);

  expect(available("dice", "solo", 1)).toBe(true);
  expect(available("dice", "solo", 2)).toBe(false);
  expect(available("veil", "solo", 1)).toBe(true);
  expect(available("duel", "solo", 1)).toBe(true);
  expect(available("salvo", "solo", 1)).toBe(true);
  expect(available("local", "solo", 1)).toBe(true);

  expect(available("cornerstone", "mail", 2)).toBe(true);
  expect(available("cornerstone", "mail", 3)).toBe(false);
  expect(available("cornerstone", "live", 4)).toBe(true);
  expect(available("cornerstone", "solo", 1)).toBe(true);

  expect(available("connect4", "mail", 2)).toBe(true);
  expect(available("connect4", "live", 2)).toBe(true);
  expect(available("chess", "mail", 2)).toBe(true);
  expect(available("chess", "solo", 1)).toBe(true);
  expect(available("sudoku", "solo", 1)).toBe(true);
  expect(available("sudoku", "local", 2)).toBe(false);
  expect(available("unknown", "all", 0)).toBe(false);
});
it("uses UTC dates and idempotent streaks, including gaps", () => {
  const first = daily(Date.parse("2026-12-31T23:59Z"));
  expect(first).toEqual(daily(Date.parse("2026-12-31T00:01Z")));
  const a = record(null, first.day);
  expect(record(a, first.day)).toEqual(a);
  const b = record(a, first.day + 1);
  expect(b.streak).toBe(2);
  expect(record(b, first.day + 3)).toMatchObject({ streak: 1, best: 2 });
  expect(record(b, first.day)).toEqual(b);
});
