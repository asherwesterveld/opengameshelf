import { describe, expect, it } from "vitest";
import { chunkEnvelope, FrameReassembler, type BleEnvelope } from "./framing";

describe("BLE envelope framing", () => {
  it("round-trips a small single-chunk envelope", () => {
    const env: BleEnvelope = {
      id: "m1",
      from: "host",
      body: { type: "move", log: "012345" },
    };
    const chunks = chunkEnvelope(env, 180);
    expect(chunks.length).toBe(1);
    const reassembler = new FrameReassembler();
    expect(reassembler.push("p1", chunks[0])).toEqual([env]);
  });

  it("splits and reassembles large multi-chunk envelopes", () => {
    const env: BleEnvelope = {
      id: "m2",
      from: "guest-a",
      to: "host",
      body: { type: "state", data: "x".repeat(520) },
    };
    const chunks = chunkEnvelope(env, 180);
    expect(chunks.length).toBeGreaterThan(2);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(180);

    const reassembler = new FrameReassembler();
    const received: BleEnvelope[] = [];
    for (const c of chunks) {
      received.push(...reassembler.push("guest-a", c));
    }
    expect(received).toEqual([env]);
  });

  it("handles interleaved peers and UTF-8 characters", () => {
    const envA: BleEnvelope = {
      id: "a1",
      from: "a",
      body: { note: "🎲 High Five — " + "★".repeat(80) },
    };
    const envB: BleEnvelope = {
      id: "b1",
      from: "b",
      body: { note: "♠ Twelve — " + "◆".repeat(80) },
    };
    const chunksA = chunkEnvelope(envA, 60);
    const chunksB = chunkEnvelope(envB, 60);
    const reassembler = new FrameReassembler();
    const outA: BleEnvelope[] = [];
    const outB: BleEnvelope[] = [];
    const maxLen = Math.max(chunksA.length, chunksB.length);
    for (let i = 0; i < maxLen; i++) {
      if (chunksA[i]) outA.push(...reassembler.push("a", chunksA[i]));
      if (chunksB[i]) outB.push(...reassembler.push("b", chunksB[i]));
    }
    expect(outA).toEqual([envA]);
    expect(outB).toEqual([envB]);
  });
});
