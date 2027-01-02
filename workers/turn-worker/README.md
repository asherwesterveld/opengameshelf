# Open Game Shelf — Cloudflare TURN Credential Worker

Lightweight Cloudflare Worker that mints short-lived ICE/TURN server credentials from the [Cloudflare Calls TURN API](https://developers.cloudflare.com/calls/turn/) without exposing your Cloudflare API token to clients.

## Features

- Calls `POST /v1/turn/keys/<CF_TURN_TOKEN_ID>/credentials/generate-ice-servers` and returns `{ iceServers: [...] }` compatible with `src/transport/turn.ts`.
- Enforces an `Origin` allowlist (`ALLOWED_ORIGINS`) with CORS headers and `Cache-Control: no-store`.
- Supports optional shared-secret Bearer authentication (`TURN_AUTH_TOKEN`) using constant-time comparison (`Authorization: Bearer <token>`).

## Setup & Deployment

1. Install Wrangler (`npm i -g wrangler` or `npx wrangler`).
2. Create a TURN key in the Cloudflare Dashboard (**Calls -> TURN**) and note your **TURN Token ID** and **API Token**.
3. Configure secrets in `workers/turn-worker/`:

   ```bash
   cd workers/turn-worker
   npx wrangler secret put CF_TURN_TOKEN_ID
   npx wrangler secret put CF_TURN_API_TOKEN
   # Optional: require Authorization: Bearer <token> from clients
   npx wrangler secret put TURN_AUTH_TOKEN
   ```

4. Adjust `ALLOWED_ORIGINS` in `wrangler.toml` if you host Open Game Shelf on a custom domain.
5. Deploy:

   ```bash
   npx wrangler deploy
   ```

## Connecting Open Game Shelf

- **Zero-setup build default**: Set `VITE_OGS_TURN_URL=https://<your-worker>.workers.dev` (and optionally `VITE_OGS_TURN_TOKEN=<token>` if `TURN_AUTH_TOKEN` is enabled) when running `npm run build`. When the device is offline, `resolveTurnConfig()` skips the network request and returns immediately.
- **Per-device override**: Paste the `https://<your-worker>.workers.dev` URL into **You -> Live Relay (TURN)** inside the app.
