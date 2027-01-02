import { describe, expect, it } from "vitest";
import {
  CAST_NAMESPACE,
  encodeDisplayFragment,
  parseDisplayFragment,
} from "./protocol";
import {
  getCastState,
  publishCastSnapshot,
  setCastInteractive,
  subscribeCastState,
} from "./sender";

describe("cast protocol & sender state", () => {
  it("exports the Open Game Shelf Cast namespace", () => {
    expect(CAST_NAMESPACE).toBe("urn:x-cast:org.opengameshelf.game");
  });

  it("round-trips #display= fragments and rejects invalid ones", () => {
    const encoded = encodeDisplayFragment("Room_12345", "Pass-abcdef12");
    expect(encoded).toBe("display=Room_12345.Pass-abcdef12");
    expect(parseDisplayFragment(encoded)).toEqual({
      roomId: "Room_12345",
      password: "Pass-abcdef12",
    });
    expect(parseDisplayFragment(`#${encoded}`)).toEqual({
      roomId: "Room_12345",
      password: "Pass-abcdef12",
    });
    expect(parseDisplayFragment("display=short.pw")).toBeNull();
    expect(parseDisplayFragment("live=Room_12345.Pass-abcdef12")).toBeNull();
    expect(parseDisplayFragment("display=nodot")).toBeNull();
    expect(parseDisplayFragment("display=bad!char.valid123")).toBeNull();
  });

  it("notifies subscribers when interactive mode toggles and snapshots publish", () => {
    const seen: boolean[] = [];
    const unsub = subscribeCastState((s) => seen.push(s.interactiveMode));
    setCastInteractive(true);
    publishCastSnapshot({
      kind: "triplet",
      gameId: "triplet",
      title: "Triplet",
      palette: "rust",
      log: "01",
    });
    setCastInteractive(false);
    unsub();

    expect(seen).toEqual([false, true, false]);
    expect(getCastState().interactiveMode).toBe(false);
  });
});
