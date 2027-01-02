import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveTurnConfig } from "./turn";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("resolveTurnConfig", () => {
  it("returns empty servers when turnUrl is blank", async () => {
    expect(await resolveTurnConfig({ turnUrl: "" })).toEqual({
      servers: [],
      note: "none",
    });
    expect(await resolveTurnConfig(undefined)).toEqual({
      servers: [],
      note: "none",
    });
  });

  it("parses single static turn URL with credentials", async () => {
    const res = await resolveTurnConfig({
      turnUrl: "turn:turn.example.com:3478?transport=udp",
      turnUsername: "alice",
      turnCredential: "secret",
    });
    expect(res.note).toBe("static (1 urls)");
    expect(res.servers).toEqual([
      {
        urls: "turn:turn.example.com:3478?transport=udp",
        username: "alice",
        credential: "secret",
      },
    ]);
  });

  it("parses comma-separated static turn/turns URLs", async () => {
    const res = await resolveTurnConfig({
      turnUrl:
        "turn:turn.example.com:3478?transport=udp, turns:turn.example.com:443?transport=tcp",
    });
    expect(res.note).toBe("static (2 urls)");
    expect(res.servers).toEqual([
      {
        urls: [
          "turn:turn.example.com:3478?transport=udp",
          "turns:turn.example.com:443?transport=tcp",
        ],
      },
    ]);
  });

  it("fetches Cloudflare-style { iceServers: [...] } endpoint", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        iceServers: [
          {
            urls: ["turn:turn.cloudflare.com:3478?transport=udp"],
            username: "u1",
            credential: "c1",
          },
        ],
      }),
    });
    const res = await resolveTurnConfig(
      { turnUrl: "https://turn.example.workers.dev" },
      mockFetch as unknown as typeof fetch,
    );
    expect(res.note).toBe("endpoint (1 servers)");
    expect(res.servers).toEqual([
      {
        urls: ["turn:turn.cloudflare.com:3478?transport=udp"],
        username: "u1",
        credential: "c1",
      },
    ]);
  });

  it("fetches single-object { iceServers: {...} } endpoint", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        iceServers: {
          urls: "turns:turn.cloudflare.com:443?transport=tcp",
          username: "u2",
          credential: "c2",
        },
      }),
    });
    const res = await resolveTurnConfig(
      { turnUrl: "https://turn.example.workers.dev" },
      mockFetch as unknown as typeof fetch,
    );
    expect(res.note).toBe("endpoint (1 servers)");
    expect(res.servers[0].username).toBe("u2");
  });

  it("returns empty servers with note on endpoint HTTP error", async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 500 });
    const res = await resolveTurnConfig(
      { turnUrl: "https://turn.example.workers.dev" },
      mockFetch as unknown as typeof fetch,
    );
    expect(res.servers).toEqual([]);
    expect(res.note).toBe("endpoint-error: HTTP 500");
  });

  it("sends Authorization Bearer header on https:// endpoint when turnAuthToken is set", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        iceServers: [{ urls: "turns:turn.example.com:443", username: "u", credential: "c" }],
      }),
    });
    const res = await resolveTurnConfig(
      {
        turnUrl: "https://turn.example.workers.dev",
        turnAuthToken: "secret-token-123",
      },
      mockFetch as unknown as typeof fetch,
    );
    expect(res.servers).toHaveLength(1);
    expect(mockFetch).toHaveBeenCalledWith(
      "https://turn.example.workers.dev",
      expect.objectContaining({
        headers: {
          Accept: "application/json",
          Authorization: "Bearer secret-token-123",
        },
      }),
    );
  });

  it("does not send Authorization Bearer header over plain http://", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        iceServers: [{ urls: "turn:turn.example.com:3478" }],
      }),
    });
    await resolveTurnConfig(
      {
        turnUrl: "http://turn.example.local",
        turnAuthToken: "secret-token-123",
      },
      mockFetch as unknown as typeof fetch,
    );
    expect(mockFetch).toHaveBeenCalledWith(
      "http://turn.example.local",
      expect.objectContaining({
        headers: { Accept: "application/json" },
      }),
    );
  });

  it("uses VITE_OGS_TURN_URL fallback when online and user turnUrl is unset", async () => {
    vi.stubEnv("VITE_OGS_TURN_URL", "https://default-turn.example.workers.dev");
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        iceServers: [{ urls: "turns:turn.cloudflare.com:443?transport=tcp", username: "d", credential: "p" }],
      }),
    });
    const res = await resolveTurnConfig(
      { turnUrl: "" },
      { fetchImpl: mockFetch as unknown as typeof fetch, isOnline: true },
    );
    expect(res.note).toBe("default-endpoint (1 servers)");
    expect(res.servers).toHaveLength(1);
    expect(mockFetch).toHaveBeenCalledWith(
      "https://default-turn.example.workers.dev",
      expect.anything(),
    );
  });

  it("prefers custom user turnUrl over VITE_OGS_TURN_URL", async () => {
    vi.stubEnv("VITE_OGS_TURN_URL", "https://default-turn.example.workers.dev");
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        iceServers: [{ urls: "turns:custom.example.com:443" }],
      }),
    });
    const res = await resolveTurnConfig(
      { turnUrl: "https://custom-turn.example.workers.dev" },
      { fetchImpl: mockFetch as unknown as typeof fetch, isOnline: true },
    );
    expect(res.note).toBe("endpoint (1 servers)");
    expect(mockFetch).toHaveBeenCalledWith(
      "https://custom-turn.example.workers.dev",
      expect.anything(),
    );
  });

  it("returns { servers: [], error } immediately when offline", async () => {
    vi.stubEnv("VITE_OGS_TURN_URL", "https://default-turn.example.workers.dev");
    const mockFetch = vi.fn();
    const res = await resolveTurnConfig(
      { turnUrl: "" },
      { fetchImpl: mockFetch as unknown as typeof fetch, isOnline: false },
    );
    expect(res.servers).toEqual([]);
    expect(res.error).toBeTruthy();
    expect(res.note).toBe("offline");
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
