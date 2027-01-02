import type { TurnServerConfig } from "trystero";
import type { UserPrefs } from "../shell/storage";

const ENDPOINT_TIMEOUT_MS = 4000;

export type TurnConfigPrefs = Pick<
  UserPrefs,
  "turnUrl" | "turnUsername" | "turnCredential"
> & {
  turnAuthToken?: string;
};

export type ResolveTurnOptions = {
  fetchImpl?: typeof fetch;
  defaultTurnUrl?: string;
  defaultTurnAuthToken?: string;
  isOnline?: boolean;
};

export type TurnResolution = {
  servers: TurnServerConfig[];
  note: string;
  error?: string;
};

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

function readBuildEnv(key: string): string {
  const env = (import.meta as unknown as { env?: Record<string, unknown> })
    ?.env;
  const val = env?.[key];
  return typeof val === "string" ? val.trim() : "";
}

export async function resolveTurnConfig(
  prefs?: TurnConfigPrefs,
  fetchOrOpts: typeof fetch | ResolveTurnOptions = fetch,
  extraOpts?: ResolveTurnOptions,
): Promise<TurnResolution> {
  const opts: ResolveTurnOptions =
    typeof fetchOrOpts === "function"
      ? { fetchImpl: fetchOrOpts, ...extraOpts }
      : { ...fetchOrOpts, ...extraOpts };
  const fetchImpl = opts.fetchImpl ?? fetch;
  const online =
    opts.isOnline ??
    (typeof navigator === "undefined" ? true : navigator.onLine !== false);

  const userUrl = prefs?.turnUrl?.trim() ?? "";
  const fallbackUrl =
    opts.defaultTurnUrl?.trim() ?? readBuildEnv("VITE_OGS_TURN_URL");
  const rawUrl = userUrl || fallbackUrl;
  const usingDefault = !userUrl && Boolean(fallbackUrl);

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
    return {
      servers: [server],
      note: `${usingDefault ? "default-" : ""}static (${list.length} urls)`,
    };
  }

  if (/^https?:\/\//i.test(rawUrl)) {
    if (!online) {
      return { servers: [], note: "offline", error: "Device is offline" };
    }
    const controller =
      typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer =
      controller && typeof setTimeout !== "undefined"
        ? setTimeout(() => controller.abort(), ENDPOINT_TIMEOUT_MS)
        : null;
    try {
      const token = (
        prefs?.turnAuthToken ??
        opts.defaultTurnAuthToken ??
        readBuildEnv("VITE_OGS_TURN_TOKEN")
      ).trim();
      const headers: Record<string, string> = { Accept: "application/json" };
      if (token && /^https:\/\//i.test(rawUrl)) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetchImpl(rawUrl, {
        headers,
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (!res.ok) {
        return {
          servers: [],
          note: `endpoint-error: HTTP ${res.status}`,
          error: `HTTP ${res.status}`,
        };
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
        return {
          servers: [],
          note: "endpoint-error: no valid iceServers",
          error: "no valid iceServers",
        };
      }
      return {
        servers,
        note: `${usingDefault ? "default-" : ""}endpoint (${servers.length} servers)`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        servers: [],
        note: `endpoint-error: ${msg}`,
        error: msg,
      };
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  return { servers: [], note: "invalid-url" };
}
