import type { TurnServerConfig } from "trystero";
import type { UserPrefs } from "../shell/storage";

const ENDPOINT_TIMEOUT_MS = 4000;

function isValidServer(entry: unknown): entry is TurnServerConfig {
  if (!entry || typeof entry !== "object") return false;
  const obj = entry as Record<string, unknown>;
  if (typeof obj.urls === "string") return obj.urls.trim().length > 0;
  if (Array.isArray(obj.urls)) {
    return obj.urls.some((u) => typeof u === "string" && u.trim().length > 0);
  }
  return false;
}

function normalizeServer(entry: TurnServerConfig): TurnServerConfig {
  const out: TurnServerConfig = { urls: entry.urls };
  if (typeof entry.username === "string" && entry.username) {
    out.username = entry.username;
  }
  if (typeof entry.credential === "string" && entry.credential) {
    out.credential = entry.credential;
  }
  return out;
}

export async function resolveTurnConfig(
  prefs?: Pick<UserPrefs, "turnUrl" | "turnUsername" | "turnCredential">,
  fetchImpl: typeof fetch = fetch,
): Promise<{ servers: TurnServerConfig[]; note: string }> {
  const rawUrl = prefs?.turnUrl?.trim() ?? "";
  if (!rawUrl) {
    return { servers: [], note: "none" };
  }

  if (/^turns?:/i.test(rawUrl)) {
    const list = rawUrl
      .split(",")
      .map((s) => s.trim())
      .filter((s) => /^turns?:/i.test(s));
    if (!list.length) {
      return { servers: [], note: "invalid-url" };
    }
    const server: TurnServerConfig = {
      urls: list.length === 1 ? list[0] : list,
    };
    const username = prefs?.turnUsername?.trim();
    const credential = prefs?.turnCredential?.trim();
    if (username) server.username = username;
    if (credential) server.credential = credential;
    return { servers: [server], note: `static (${list.length} urls)` };
  }

  if (/^https?:\/\//i.test(rawUrl)) {
    const controller =
      typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer =
      controller && typeof setTimeout !== "undefined"
        ? setTimeout(() => controller.abort(), ENDPOINT_TIMEOUT_MS)
        : null;
    try {
      const res = await fetchImpl(rawUrl, {
        headers: { Accept: "application/json" },
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (!res.ok) {
        return { servers: [], note: `endpoint-error: HTTP ${res.status}` };
      }
      const data = (await res.json()) as unknown;
      let rawList: unknown[] = [];
      if (Array.isArray(data)) {
        rawList = data;
      } else if (data && typeof data === "object") {
        const obj = data as Record<string, unknown>;
        if (Array.isArray(obj.iceServers)) {
          rawList = obj.iceServers;
        } else if (obj.iceServers && typeof obj.iceServers === "object") {
          rawList = [obj.iceServers];
        }
      }
      const servers = rawList.filter(isValidServer).map(normalizeServer);
      if (!servers.length) {
        return { servers: [], note: "endpoint-error: no valid iceServers" };
      }
      return { servers, note: `endpoint (${servers.length} servers)` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { servers: [], note: `endpoint-error: ${msg}` };
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  return { servers: [], note: "invalid-url" };
}
