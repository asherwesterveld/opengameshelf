import { describe, expect, it } from "vitest";
import {
  formatLiveFragment,
  generateRoomCredentials,
  parseLiveFragment,
} from "./types";

describe("live transport room link helpers", () => {
  it("generates dot-free room credentials and round-trips", () => {
    const { roomId, password } = generateRoomCredentials();
    expect(roomId).toMatch(/^[a-z0-9]{10}$/);
    expect(password).toMatch(/^[a-z0-9]{14}$/);
    const frag = formatLiveFragment(roomId, password);
    expect(frag).not.toContain(".");
    expect(parseLiveFragment(`https://opengameshelf.org/high-five/#${frag}`)).toEqual({
      roomId,
      password,
    });
  });

  it("accepts both underscore and legacy period separators", () => {
    expect(parseLiveFragment("live=room1234_pass5678")).toEqual({
      roomId: "room1234",
      password: "pass5678",
    });
    expect(parseLiveFragment("live=room1234.pass5678")).toEqual({
      roomId: "room1234",
      password: "pass5678",
    });
    expect(parseLiveFragment("https://opengameshelf.org/#live=abc123.xyz789")).toEqual({
      roomId: "abc123",
      password: "xyz789",
    });
  });

  it("rejects malformed live fragments", () => {
    expect(parseLiveFragment("live=short")).toBeNull();
    expect(parseLiveFragment("e2.something")).toBeNull();
    expect(parseLiveFragment("live=ab_cd")).toBeNull();
    expect(parseLiveFragment("live=room1234_pass 5678")).toBeNull();
  });
});
