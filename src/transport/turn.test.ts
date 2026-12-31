import { describe, expect, it, vi } from "vitest";
import { resolveTurnConfig } from "./turn";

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
});
