export interface Env {
  CF_TURN_TOKEN_ID: string;
  CF_TURN_API_TOKEN: string;
  ALLOWED_ORIGINS?: string;
  TURN_AUTH_TOKEN?: string;
  TURN_TTL_SECONDS?: string;
}

const DEFAULT_ALLOWED_ORIGINS = [
  "https://opengameshelf.org",
  "https://localhost",
  "http://localhost",
  "capacitor://localhost",
];

function parseAllowedOrigins(raw?: string): Set<string> {
  const list = (raw || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return new Set(list.length ? list : DEFAULT_ALLOWED_ORIGINS);
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

function corsHeaders(origin: string | null, allowed: boolean): HeadersInit {
  const headers: Record<string, string> = {
    Vary: "Origin",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept",
    "Access-Control-Max-Age": "86400",
  };
  if (origin && allowed) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

function jsonResponse(
  body: unknown,
  status: number,
  extraHeaders: HeadersInit = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS);
    const origin = request.headers.get("Origin");
    const wildcard = allowedOrigins.has("*");
    const originAllowed = origin ? wildcard || allowedOrigins.has(origin) : false;
    const cors = corsHeaders(origin, originAllowed);

    if (request.method === "OPTIONS") {
      if (origin && !originAllowed) {
        return jsonResponse({ error: "Origin not allowed" }, 403, cors);
      }
      return new Response(null, { status: 204, headers: cors });
    }

    if (request.method !== "GET" && request.method !== "POST") {
      return jsonResponse({ error: "Method not allowed" }, 405, cors);
    }

    const expectedToken = env.TURN_AUTH_TOKEN?.trim() || "";
    const authHeader = request.headers.get("Authorization") || "";
    const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader);
    const providedToken = bearerMatch?.[1]?.trim() || "";
    const tokenValid =
      Boolean(expectedToken) &&
      Boolean(providedToken) &&
      timingSafeEqual(providedToken, expectedToken);

    if (origin) {
      if (!originAllowed) {
        return jsonResponse({ error: "Origin not allowed" }, 403, cors);
      }
    } else if (!wildcard && !tokenValid) {
      return jsonResponse({ error: "Origin header required" }, 403, cors);
    }

    if (expectedToken && !tokenValid) {
      return jsonResponse({ error: "Unauthorized" }, 401, cors);
    }

    const tokenId = env.CF_TURN_TOKEN_ID?.trim();
    const apiToken = env.CF_TURN_API_TOKEN?.trim();
    if (!tokenId || !apiToken) {
      return jsonResponse({ error: "TURN worker is not configured" }, 500, cors);
    }

    const rawTtl = Number(env.TURN_TTL_SECONDS || 86400);
    const ttl = Number.isFinite(rawTtl)
      ? Math.max(60, Math.min(86400, Math.round(rawTtl)))
      : 86400;

    const cfUrl = `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(tokenId)}/credentials/generate-ice-servers`;
    const cfRes = await fetch(cfUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ttl }),
    });

    if (!cfRes.ok) {
      return jsonResponse(
        { error: `Upstream TURN provider returned HTTP ${cfRes.status}` },
        502,
        cors,
      );
    }

    const payload = (await cfRes.json()) as { iceServers?: unknown };
    return jsonResponse({ iceServers: payload.iceServers ?? [] }, 200, cors);
  },
};
