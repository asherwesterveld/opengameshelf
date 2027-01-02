import { expect, it } from "vitest";
import { journal } from "./resume";
import { fresh, seal } from "./duel/game";

const mock = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};

it("rejects duel saves whose unrevealed secrets or log openings fail SHA-256 commitment verification", async () => {
  const store = mock();
  const j = journal(store);

  const s0 = await seal(fresh(), 2);
  const s1 = await seal(s0.next, 1);

  // Valid unrevealed secrets matching commitments must succeed
  expect(
    j.save("duel", {
      mode: "solo",
      log: s1.next,
      secrets: [s0.secret, s1.secret],
    }),
  ).toBe(true);

  // Fake unrevealed secret with valid syntax but wrong SHA-256 digest must be rejected
  const wrongSecret = "0" + "A".repeat(22);
  expect(
    j.save("duel", {
      mode: "solo",
      log: s0.next,
      secrets: [wrongSecret],
    }),
  ).toBe(false);

  // Tampered opening in log.m[2] that fails SHA-256 digest against log.m[0] must be rejected
  // (otherwise Duel.tsx replay(saved.log) rejects with an unhandled promise rejection)
  const tamperedLog = {
    id: s1.next.id,
    m: [...s1.next.m, wrongSecret],
  };
  expect(
    j.save("duel", {
      mode: "solo",
      log: tamperedLog,
      secrets: [],
    }),
  ).toBe(false);
  store.setItem(
    "ogs:local:v1:duel",
    JSON.stringify({ mode: "solo", log: tamperedLog, secrets: [] }),
  );
  expect(j.load("duel")).toBeNull();
});
