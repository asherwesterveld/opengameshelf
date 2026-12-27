import { it, expect } from "vitest";
import { fresh, random, seal } from "./game";
import { pack, unpack, receive } from "./mail";
it("uses a separate key, fresh IVs and rejects corruption or invalid logs", async () => {
  const key = random(32),
    { next, secret } = await seal(fresh(), 3),
    fragment = await pack(next, key);
  expect(fragment.startsWith("d1.")).toBe(true);
  expect(fragment).not.toContain(key);
  expect(fragment).not.toBe(await pack(next, key));
  expect((await unpack(fragment, key)).log).toEqual(next);
  expect(JSON.stringify((await unpack(fragment, key)).log)).not.toContain(
    secret,
  );
  await expect(unpack(fragment, random(32))).rejects.toThrow();
  for (const f of [
    "x" + fragment,
    fragment.slice(0, -3) + "!#",
    fragment.slice(0, 25) +
      (fragment[25] === "a" ? "b" : "a") +
      fragment.slice(26),
    "d1." + "A".repeat(4000),
    await pack({ ...next, m: ["bad"] }, key),
  ])
    await expect(unpack(f, key)).rejects.toThrow();
});
it("pins each reply to the browser’s outgoing transcript and restores resends", async () => {
  const first = await seal(fresh(), 2),
    second = await seal(first.next, 0);
  expect(await receive(first.next, null)).toBe("play");
  expect(await receive(first.next, second.next)).toBe("resend");
  expect(await receive(second.next, first.next)).toBe("play");
  await expect(receive(second.next, null)).rejects.toThrow();
  await expect(
    receive(second.next, (await seal(fresh(), 2)).next),
  ).rejects.toThrow();
  await expect(receive(first.next, first.next)).rejects.toThrow();
});
