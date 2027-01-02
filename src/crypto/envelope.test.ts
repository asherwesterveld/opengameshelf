import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  advanceEnvelope,
  createMatch,
  detectInAppBrowser,
  exportMatchBackup,
  importMatchBackup,
  openEnvelope,
  PassphraseRequiredError,
  peekEnvelopeMeta,
} from "./envelope";
import { combineRoll, commitRoll, verifyRoll } from "./fairRng";

function makeStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
  };
}

describe("v2 encrypted envelope", () => {
  let storeA: ReturnType<typeof makeStorage>;
  let storeB: ReturnType<typeof makeStorage>;

  beforeEach(() => {
    storeA = makeStorage();
    storeB = makeStorage();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("completes Turn 0 -> 1 -> 2 -> 3 with vault isolation", async () => {
    vi.stubGlobal("localStorage", storeA);
    const created = await createMatch(
      "salvo",
      { phase: "join", shotsA: [] as number[] },
      { ships: [0, 1, 2] },
    );
    expect(created.fragment.startsWith("e3_")).toBe(true);

    // Player B opens Turn 0 and joins
    vi.stubGlobal("localStorage", storeB);
    const opened0 = await openEnvelope<{ phase: string }, { ships: number[] }>(
      created.fragment,
    );
    expect(opened0.isJoin).toBe(true);
    expect(opened0.seat).toBe(1);
    expect(opened0.privateState).toBeNull();

    // Player B sends Turn 1
    const turn1 = await advanceEnvelope(
      opened0.gameId,
      { phase: "play", volley: [0, 3] },
      { ships: [10, 11, 12] },
    );

    // Player A opens Turn 1: sees public volley and own private ships only
    vi.stubGlobal("localStorage", storeA);
    const opened1 = await openEnvelope<
      { phase: string; volley: number[] },
      { ships: number[] }
    >(turn1.fragment);
    expect(opened1.turn).toBe(1);
    expect(opened1.seat).toBe(0);
    expect(opened1.publicState.volley).toEqual([0, 3]);
    expect(opened1.privateState).toEqual({ ships: [0, 1, 2] });

    // Player A replies on Turn 2
    const turn2 = await advanceEnvelope(
      opened1.gameId,
      { phase: "play", volley: [10] },
      { ships: [0, 1, 2] },
    );

    // Player B opens Turn 2: sees own private ships
    vi.stubGlobal("localStorage", storeB);
    const opened2 = await openEnvelope<
      { phase: string; volley: number[] },
      { ships: number[] }
    >(turn2.fragment);
    expect(opened2.turn).toBe(2);
    expect(opened2.privateState).toEqual({ ships: [10, 11, 12] });

    // Replaying Turn 2 must be rejected
    await expect(openEnvelope(turn2.fragment)).rejects.toThrow();

    // Player B replies on Turn 3
    const turn3 = await advanceEnvelope(
      opened2.gameId,
      { phase: "play", volley: [1] },
      { ships: [10, 11, 12] },
    );
    vi.stubGlobal("localStorage", storeA);
    const opened3 = await openEnvelope(turn3.fragment);
    expect(opened3.turn).toBe(3);
  });

  it("rejects tampered envelopes and supports passphrase backup/restore", async () => {
    vi.stubGlobal("localStorage", storeA);
    const created = await createMatch("salvo", { ok: true }, { ships: [4, 5] });
    const bad =
      created.fragment.slice(0, -2) +
      (created.fragment.endsWith("A") ? "BB" : "AA");
    vi.stubGlobal("localStorage", storeB);
    await expect(openEnvelope(bad)).rejects.toThrow();

    vi.stubGlobal("localStorage", storeA);
    const backup = await exportMatchBackup(created.gameId, "ocean-lamp-42");
    await expect(importMatchBackup(backup, "wrong")).rejects.toThrow();

    const storeC = makeStorage();
    vi.stubGlobal("localStorage", storeC);
    const restoredId = await importMatchBackup(backup, "ocean-lamp-42");
    expect(restoredId).toBe(created.gameId);
  });

  it("detects common in-app browsers", () => {
    expect(detectInAppBrowser("Mozilla/5.0 WhatsApp/2.24")).toBe(true);
    expect(detectInAppBrowser("Mozilla/5.0 Safari/605.1.15")).toBe(false);
  });

  it("peeks envelope metadata without mutating storage", async () => {
    vi.stubGlobal("localStorage", storeA);
    for (const game of [
      "triplet",
      "duel",
      "race",
      "pebbles",
      "salvo",
      "connect4",
      "chess",
      "cornerstone",
    ]) {
      const created = await createMatch(game, { log: "" }, {});
      const meta = peekEnvelopeMeta(created.fragment);
      expect(meta.game).toBe(game);
      expect(meta.turn).toBe(0);
      expect(meta.gameId).toBe(created.gameId);
    }
    expect(() => peekEnvelopeMeta("t1.invalid")).toThrow();
    expect(() => peekEnvelopeMeta("e2.not-valid")).toThrow();
    expect(() => peekEnvelopeMeta("e3_not-valid")).toThrow();
  });

  it("completes e3_ round-trips for connect4, chess, and cornerstone (2P)", async () => {
    const cases: Array<{ game: string; pub0: unknown; pub1: unknown }> = [
      { game: "connect4", pub0: { log: "3" }, pub1: { log: "34" } },
      { game: "chess", pub0: { moves: ["e2e4"] }, pub1: { moves: ["e2e4", "e7e5"] } },
      {
        game: "cornerstone",
        pub0: { seats: 2, moves: ["p01:o0:r0:c0"] },
        pub1: { seats: 2, moves: ["p01:o0:r0:c0", "p01:o0:r19:c19"] },
      },
    ];
    for (const c of cases) {
      vi.stubGlobal("localStorage", storeA);
      const created = await createMatch(c.game, c.pub0, {});
      expect(created.fragment.startsWith("e3_")).toBe(true);
      expect(peekEnvelopeMeta(created.fragment).game).toBe(c.game);

      vi.stubGlobal("localStorage", storeB);
      const opened0 = await openEnvelope(created.fragment);
      expect(opened0.isJoin).toBe(true);
      expect(opened0.game).toBe(c.game);
      expect(opened0.publicState).toEqual(c.pub0);

      const reply = await advanceEnvelope(opened0.gameId, c.pub1, {});
      expect(reply.fragment.startsWith("e3_")).toBe(true);

      vi.stubGlobal("localStorage", storeA);
      const opened1 = await openEnvelope(reply.fragment);
      expect(opened1.game).toBe(c.game);
      expect(opened1.turn).toBe(1);
      expect(opened1.publicState).toEqual(c.pub1);
    }
  });

  it("keeps compact e3_ High Five links well under 480 characters", async () => {
    vi.stubGlobal("localStorage", storeA);
    const created = await createMatch("dice", { log: "012345", seats: 2 }, {});
    expect(created.fragment.startsWith("e3_")).toBe(true);
    expect(created.fragment.length).toBeLessThan(480);
  });

  it("recovers a match session on a fresh device using sync passphrase", async () => {
    vi.stubGlobal("localStorage", storeA);
    const created = await createMatch(
      "salvo",
      { phase: "join" },
      { ships: [2, 3, 4] },
      "lamp-ocean-7",
    );

    vi.stubGlobal("localStorage", storeB);
    const joined = await openEnvelope<{ phase: string }>(created.fragment);
    expect(joined.isJoin).toBe(true);
    const turn1 = await advanceEnvelope(
      joined.gameId,
      { phase: "play", volley: [1] },
      { ships: [9, 10] },
      "guest-pass",
    );

    // Simulate opening Turn 1 on a brand-new device with empty localStorage
    const freshDevice = makeStorage();
    vi.stubGlobal("localStorage", freshDevice);
    await expect(openEnvelope(turn1.fragment, "")).rejects.toBeInstanceOf(
      PassphraseRequiredError,
    );
    await expect(openEnvelope(turn1.fragment, "wrong")).rejects.toBeInstanceOf(
      PassphraseRequiredError,
    );

    const recovered = await openEnvelope<
      { phase: string; volley: number[] },
      { ships: number[] }
    >(turn1.fragment, "lamp-ocean-7");
    expect(recovered.turn).toBe(1);
    expect(recovered.seat).toBe(0);
    expect(recovered.privateState).toEqual({ ships: [2, 3, 4] });

    const turn2 = await advanceEnvelope(
      recovered.gameId,
      { phase: "play", volley: [9] },
      { ships: [2, 3, 4] },
    );
    vi.stubGlobal("localStorage", storeB);
    const opened2 = await openEnvelope<
      { phase: string; volley: number[] },
      { ships: number[] }
    >(turn2.fragment);
    expect(opened2.turn).toBe(2);
    expect(opened2.privateState).toEqual({ ships: [9, 10] });
  });

  it("imports JWKs with ext/key_ops metadata cleanly", async () => {
    vi.stubGlobal("localStorage", storeA);
    const created = await createMatch("dice", { log: "", seats: 2 }, {});

    vi.stubGlobal("localStorage", storeB);
    const opened = await openEnvelope<{ log: string }>(created.fragment);
    expect(opened.isJoin).toBe(true);

    // Simulate Chromium-exported JWK containing extra ext/key_ops fields in storage
    const slotKey = "ogs:env:v2:" + opened.gameId;
    const session = JSON.parse(storeB.getItem(slotKey)!);
    session.dhPriv.ext = true;
    session.dhPriv.key_ops = ["deriveBits"];
    session.peerDhPub.ext = true;
    session.peerDhPub.key_ops = ["deriveBits"];
    session.signPriv.ext = true;
    session.signPriv.key_ops = ["sign"];
    storeB.setItem(slotKey, JSON.stringify(session));

    const reply = await advanceEnvelope(opened.gameId, { log: "123456" }, {});
    expect(reply.fragment.startsWith("e3_")).toBe(true);
  });
});

describe("fairRng", () => {
  it("commits, verifies, and deterministically combines rolls", async () => {
    const a = await commitRoll();
    const b = await commitRoll();
    expect(await verifyRoll(a.seed, a.commit)).toBe(true);
    expect(await verifyRoll(b.seed, a.commit)).toBe(false);
    const r1 = await combineRoll(a.seed, b.seed, 6);
    const r2 = await combineRoll(a.seed, b.seed, 6);
    expect(r1).toBe(r2);
    expect(r1).toBeGreaterThanOrEqual(1);
    expect(r1).toBeLessThanOrEqual(6);
  });
});
