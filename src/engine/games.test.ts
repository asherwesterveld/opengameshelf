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
test("race rotates 2–4 seats, validates counts, and stops on exact win", () => {
  assert.deepEqual(games.match("race", "3412", 4).totals, [14, 4, 1, 2]);
  for (const seats of [1, 2.5, 5, NaN])
    assert.throws(() => games.match("race", "", seats));
  const finish = "611611611411";
  assert.equal(games.match("race", finish.slice(0, -2), 3).done, true);
  assert.throws(() => games.match("race", finish, 3));
});
test("each seat uses every dice category once", () => {
  for (const seats of [2, 3, 4]) {
    const log = Array.from({ length: 13 }, (_, i) =>
      (i.toString(36) + "12345").repeat(seats),
    ).join("");
    const end = games.match("dice", log, seats);
    assert(end.done);
    assert.equal(end.turn, seats * 13);
    assert.equal(end.cards.length, seats);
    assert.throws(() => games.match("dice", log + "011111", seats));
  }
});
test("upper bonus +35 awarded in match when upper sum reaches 63", () => {
  const log =
    "011111" + "011111" + // ones: 5 vs 5
    "122222" + "111111" + // twos: 10 vs 0
    "233333" + "211111" + // threes: 15 vs 0
    "344444" + "311111" + // fours: 20 vs 0
    "455555" + "411111" + // fives: 25 vs 0 (p0 upper = 75 >= 63)
    "566666" + "511111";  // sixes: 30 vs 0 (p0 upper = 105 >= 63)
  const m = games.match("dice", log, 2);
  assert.equal(m.upperTotals[0], 105);
  assert.equal(m.totals[0], 105 + 35);
  assert.equal(m.upperTotals[1], 5);
  assert.equal(m.totals[1], 5);
});
test("classic 13-category dice scoring", () => {
  assert.deepEqual(games.classicPoints([1, 2, 3, 4, 5]), [
    1, 2, 3, 4, 5, 0, 0, 0, 0, 30, 40, 0, 15,
  ]);
  assert.deepEqual(games.classicPoints([3, 3, 3, 5, 5]), [
    0, 0, 9, 0, 10, 0, 19, 0, 25, 0, 0, 0, 19,
  ]);
  assert.deepEqual(games.classicPoints([6, 6, 6, 6, 6]), [
    0, 0, 0, 0, 0, 30, 30, 30, 0, 0, 0, 50, 30,
  ]);
});
