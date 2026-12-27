import { test, assert } from "vitest";
import * as games from "./games";
test("sonar reports row and column contacts, duplicate shots rejected, three hits win", () => {
  let s = games.sonar([0, 6, 24]);
  assert.equal(s.fire(1), 2);
  assert.throws(() => s.fire(1));
  assert.throws(() => s.fire(25));
  for (let i of [0, 6, 24]) assert.equal(s.fire(i), 9);
  assert(s.won());
  assert.throws(() => s.fire(2));
});
test("mine trail allows neighboring steps only, reports hazards and ends on far bank", () => {
  let s = games.trail([6, 7, 13]);
  assert.equal(s.step(0), 1);
  assert.throws(() => s.step(2));
  for (let i of [5, 10, 15, 20]) s.step(i);
  assert.equal(s.end, "Across!");
  assert.throws(() => s.step(21));
  let m = games.trail([6]);
  m.step(1);
  m.step(6);
  assert.equal(m.end, "Mine hit");
});
test("cipher locks exact positions and gives direction to next digit or letter", () => {
  assert.deepEqual(games.hints("WAVE", "WAXA"), ["✓", "✓", "↓", "↑"]);
  assert.deepEqual(games.hints("0915", "0921"), ["✓", "✓", "↓", "↑"]);
  assert.throws(() => games.hints("CODE", "A"));
});
test("card draft must take exactly three cards per hand; last hand ends game", () => {
  let s = games.draft([2, 3, 7, 1, 5, 8, 9, 4]);
  s.take(0);
  assert.throws(() => s.take(0));
  s.take(1);
  s.take(2);
  assert.equal(s.score, 10);
  s.take(0);
  s.take(1);
  s.take(2);
  assert.equal(s.score, 10);
  assert(s.done());
  assert.throws(() => s.take(3));
});
test("race jumps, slides, bounces and stops at finish", () => {
  assert.equal(games.move(0, 3), 14);
  assert.equal(games.move(13, 4), 5);
  assert.equal(games.move(34, 5), 33);
  assert.equal(games.move(34, 2), 36);
  assert.throws(() => games.move(0, 7));
});
test("dice scores and alternating transcripts reject reused categories", () => {
  assert.deepEqual(games.points([2, 2, 2, 2, 2]), [10, 0, 10, 0, 40, 10]);
  assert.equal(games.points([1, 2, 3, 4, 5])[3], 25);
  assert.throws(() => games.match("dice", "011111022222033333"));
  assert.equal(games.match("race", "34").totals[0], 14);
});
