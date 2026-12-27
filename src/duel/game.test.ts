import { it, expect } from "vitest";
import { fresh, seal, replay, extend, type Log } from "./game";
async function bid(log: Log, a: number, b: number) {
  const first = await seal(log, a);
  const second = await seal(first.next, b);
  return {
    first,
    second,
    round: { ...log, m: [...second.next.m, first.secret, second.secret] },
  };
}
it("locks both bids before opening, charges both and carries tied prizes", async () => {
  const log = fresh(),
    { first, second, round } = await bid(log, 2, 2);
  expect(JSON.stringify(second.next)).not.toContain(first.secret);
  expect((await replay(second.next)).coins).toEqual([6, 6]);
  expect((await replay(round)).coins).toEqual([4, 4]);
  const two = (await bid(round, 4, 0)).round;
  expect((await replay(two)).scores).toEqual([5, 0]);
  await expect(seal(two, 1)).rejects.toThrow();
  const three = (await bid(two, 0, 1)).round;
  expect(await replay(three)).toMatchObject({ scores: [5, 2], done: true });
  await expect(seal(three, 0)).rejects.toThrow();
  await expect(replay({ ...three, m: three.m.concat("x") })).rejects.toThrow();
});
it("rejects malformed, mismatched and out-of-order moves", async () => {
  const log = fresh(),
    { first, second, round } = await bid(log, 1, 3);
  for (const n of [-1, 5, 0.5, NaN])
    await expect(seal(log, n)).rejects.toThrow();
  for (const invalid of [
    null,
    {},
    { ...round, private: true },
    { ...round, id: fresh().id },
    { ...log, m: [first.secret] },
    { ...log, m: [...second.next.m, second.secret] },
    { ...log, m: [...second.next.m, "4" + first.secret.slice(1)] },
  ])
    await expect(replay(invalid)).rejects.toThrow();
  await expect(seal(second.next, 1)).rejects.toThrow();
  await expect(extend(log, first.next, 0)).resolves.toBeDefined();
  for (const next of [log, second.next, { ...first.next, id: fresh().id }])
    await expect(extend(log, next, 0)).rejects.toThrow();
  await expect(extend(log, first.next, 1)).rejects.toThrow();
});
