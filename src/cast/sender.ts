import { getGame } from "../games/registry";
import { createTrysteroTransport } from "../transport/trystero";
import type { LiveTransport } from "../transport/types";
import {
  CAST_NAMESPACE,
  CAST_RECEIVER_URL,
  encodeDisplayFragment,
  type CastGameSnapshot,
  type CastMessage,
} from "./protocol";

export type CastConnectionState = {
  googleConnected: boolean;
  googleDeviceName: string;
  googleBusy: boolean;
  displayUrl: string;
  displayRoomId: string;
  displayPeers: number;
  displayBusy: boolean;
  interactiveMode: boolean;
  error: string;
};

type OgsCastNative = {
  setCastAppId?: (appId: string) => void;
  openCastPicker?: () => void;
  sendCastMessage?: (json: string) => void;
  stopCast?: () => void;
};

type WebCastSession = {
  sendMessage: (
    namespace: string,
    message: unknown,
    onSuccess?: () => void,
    onError?: (err: unknown) => void,
  ) => void;
  endSession?: (stopCasting: boolean) => void;
  getCastDevice?: () => { friendlyName?: string };
};

declare global {
  interface Window {
    OgsNative?: OgsCastNative;
    __onGCastApiAvailable?: (isAvailable: boolean) => void;
    cast?: {
      framework?: {
        CastContext?: {
          getInstance: () => {
            setOptions: (opts: {
              receiverApplicationId: string;
              autoJoinPolicy?: string;
            }) => void;
            requestSession: () => Promise<void>;
            endCurrentSession: (stopCasting: boolean) => void;
            getCurrentSession: () => WebCastSession | null;
            addEventListener: (
              type: string,
              handler: (ev: { sessionState?: string }) => void,
            ) => void;
          };
        };
        CastContextEventType?: { SESSION_STATE_CHANGED: string };
        SessionState?: {
          SESSION_STARTED: string;
          SESSION_RESUMED: string;
          SESSION_ENDED: string;
        };
      };
    };
    chrome?: {
      cast?: {
        AutoJoinPolicy?: { ORIGIN_SCOPED: string };
      };
    };
  }
}

let latestSnapshot: CastGameSnapshot | null = null;
let interactiveMode = false;
let googleConnected = false;
let googleDeviceName = "";
let googleBusy = false;
let displayTransport: LiveTransport | null = null;
let displayUrl = "";
let displayRoomId = "";
let displayPeers = 0;
let displayBusy = false;
let castError = "";
let nativeListenerBound = false;
let webCastReady = false;
let webCastAppId = "";
let webCastLoadPromise: Promise<void> | null = null;

const listeners = new Set<(state: CastConnectionState) => void>();

function makeState(): CastConnectionState {
  return {
    googleConnected,
    googleDeviceName,
    googleBusy,
    displayUrl,
    displayRoomId,
    displayPeers,
    displayBusy,
    interactiveMode,
    error: castError,
  };
}

function notify() {
  const s = makeState();
  for (const fn of listeners) {
    try {
      fn(s);
    } catch {
      // ignore listener errors
    }
  }
}

function hasNativeCast(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.OgsNative?.openCastPicker === "function"
  );
}

function bindNativeListener() {
  if (nativeListenerBound || typeof window === "undefined") return;
  nativeListenerBound = true;
  window.addEventListener("ogs-cast-state", (ev: Event) => {
    const detail = (ev as CustomEvent<{
      connected?: boolean;
      deviceName?: string;
    }>).detail;
    const wasConnected = googleConnected;
    googleConnected = Boolean(detail?.connected);
    googleDeviceName = detail?.deviceName || "";
    googleBusy = false;
    castError = "";
    notify();
    if (googleConnected && !wasConnected) {
      pushCurrentMessage();
    }
  });
}

function buildInteractiveUrl(gameId: string): string {
  const origin =
    typeof location !== "undefined" &&
    /^https?:\/\//.test(location.origin) &&
    location.hostname !== "localhost"
      ? location.origin
      : "https://opengameshelf.org";
  const g = getGame(gameId);
  if (!g) return `${origin}/`;
  if (g.id === "car") return `${origin}/carjam.html`;
  return `${origin}/${g.slug}/`;
}

function buildCurrentMessage(): CastMessage {
  if (!latestSnapshot) return { type: "idle" };
  if (interactiveMode) {
    return {
      type: "interactive",
      gameId: latestSnapshot.gameId,
      title: latestSnapshot.title,
      palette: latestSnapshot.palette,
      url: buildInteractiveUrl(latestSnapshot.gameId),
    };
  }
  return { type: "snapshot", state: latestSnapshot };
}

function sendToGoogleCast(msg: CastMessage) {
  if (hasNativeCast() && googleConnected) {
    try {
      window.OgsNative?.sendCastMessage?.(JSON.stringify(msg));
    } catch {
      // ignore bridge errors
    }
    return;
  }
  const session =
    typeof window !== "undefined"
      ? window.cast?.framework?.CastContext?.getInstance()?.getCurrentSession()
      : null;
  if (session) {
    try {
      session.sendMessage(CAST_NAMESPACE, msg);
    } catch {
      // ignore web cast errors
    }
  }
}

function sendToDisplayRoom(msg: CastMessage, targetPeerId?: string) {
  if (!displayTransport) return;
  void displayTransport.send(msg as unknown as Record<string, unknown>, targetPeerId).catch(() => {
    // ignore transient send errors
  });
}

function pushCurrentMessage() {
  const msg = buildCurrentMessage();
  sendToGoogleCast(msg);
  sendToDisplayRoom(msg);
}

function randomToken(len = 12): string {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const bytes = new Uint8Array(len);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = "";
  for (let i = 0; i < len; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

export function getCastState(): CastConnectionState {
  bindNativeListener();
  return makeState();
}

export function subscribeCastState(
  fn: (state: CastConnectionState) => void,
): () => void {
  bindNativeListener();
  listeners.add(fn);
  fn(makeState());
  return () => {
    listeners.delete(fn);
  };
}

export function isCastingActive(): boolean {
  return googleConnected || Boolean(displayTransport);
}

export function publishCastSnapshot(snapshot: CastGameSnapshot): void {
  bindNativeListener();
  latestSnapshot = snapshot;
  pushCurrentMessage();
}

export function clearCastGame(): void {
  latestSnapshot = null;
  pushCurrentMessage();
}

export function setCastInteractive(enabled: boolean): void {
  interactiveMode = Boolean(enabled);
  notify();
  pushCurrentMessage();
}

export function syncNativeCastAppId(appId: string): void {
  bindNativeListener();
  if (!hasNativeCast()) return;
  const clean = appId.trim();
  if (!clean) return;
  try {
    window.OgsNative?.setCastAppId?.(clean);
  } catch {
    // ignore bridge errors
  }
}

function ensureWebCastLoaded(appId: string): Promise<void> {
  if (webCastReady && webCastAppId === appId) return Promise.resolve();
  if (webCastLoadPromise && webCastAppId === appId) return webCastLoadPromise;
  webCastAppId = appId;
  webCastLoadPromise = new Promise<void>((resolve, reject) => {
    const configure = () => {
      try {
        const ctx = window.cast?.framework?.CastContext?.getInstance();
        if (!ctx) {
          reject(new Error("Google Cast is unavailable in this browser."));
          return;
        }
        ctx.setOptions({
          receiverApplicationId: appId,
          autoJoinPolicy:
            window.chrome?.cast?.AutoJoinPolicy?.ORIGIN_SCOPED || "origin_scoped",
        });
        const evTypes = window.cast?.framework?.CastContextEventType;
        const states = window.cast?.framework?.SessionState;
        if (evTypes?.SESSION_STATE_CHANGED) {
          ctx.addEventListener(evTypes.SESSION_STATE_CHANGED, (ev) => {
            const s = ev.sessionState;
            if (
              s === states?.SESSION_STARTED ||
              s === states?.SESSION_RESUMED
            ) {
              const cur = ctx.getCurrentSession();
              googleConnected = true;
              googleDeviceName = cur?.getCastDevice?.()?.friendlyName || "Cast device";
              googleBusy = false;
              castError = "";
              notify();
              pushCurrentMessage();
            } else if (s === states?.SESSION_ENDED) {
              googleConnected = false;
              googleDeviceName = "";
              googleBusy = false;
              notify();
            }
          });
        }
        webCastReady = true;
        resolve();
      } catch (err) {
        reject(err instanceof Error ? err : new Error("Failed to init Google Cast."));
      }
    };

    if (window.cast?.framework?.CastContext) {
      configure();
      return;
    }

    const timer = window.setTimeout(() => {
      webCastLoadPromise = null;
      reject(new Error("Google Cast SDK timed out. Use Chrome or a Display Link."));
    }, 8000);

    window.__onGCastApiAvailable = (isAvailable) => {
      window.clearTimeout(timer);
      if (!isAvailable) {
        webCastLoadPromise = null;
        reject(new Error("Google Cast is not available in this browser."));
        return;
      }
      configure();
    };

    const existing = document.getElementById("ogs-cast-sender-sdk");
    if (!existing) {
      const script = document.createElement("script");
      script.id = "ogs-cast-sender-sdk";
      script.src =
        "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timer);
        webCastLoadPromise = null;
        reject(new Error("Could not load Google Cast SDK (offline?)."));
      };
      document.head.appendChild(script);
    }
  });
  return webCastLoadPromise;
}

export async function startGoogleCast(appId: string): Promise<void> {
  bindNativeListener();
  const clean = appId.trim();
  if (!clean) {
    castError = "Enter a Google Cast App ID first, or use a Display Link below.";
    notify();
    return;
  }
  castError = "";
  googleBusy = true;
  notify();

  if (hasNativeCast()) {
    try {
      window.OgsNative?.setCastAppId?.(clean);
      window.OgsNative?.openCastPicker?.();
      googleBusy = false;
      notify();
    } catch (err) {
      googleBusy = false;
      castError =
        err instanceof Error ? err.message : "Could not open Cast device picker.";
      notify();
    }
    return;
  }

  try {
    await ensureWebCastLoaded(clean);
    const ctx = window.cast?.framework?.CastContext?.getInstance();
    await ctx?.requestSession();
    googleBusy = false;
    notify();
  } catch (err) {
    googleBusy = false;
    const msg =
      err instanceof Error
        ? err.message
        : typeof err === "string"
          ? err
          : "Cast connection canceled or unavailable.";
    if (!/cancel/i.test(msg)) {
      castError = msg;
    }
    notify();
  }
}

export function stopGoogleCast(): void {
  if (hasNativeCast()) {
    try {
      window.OgsNative?.stopCast?.();
    } catch {
      // ignore bridge errors
    }
  } else {
    try {
      window.cast?.framework?.CastContext?.getInstance()?.endCurrentSession(true);
    } catch {
      // ignore web cast errors
    }
  }
  googleConnected = false;
  googleDeviceName = "";
  googleBusy = false;
  notify();
}

export async function startDisplayRoom(): Promise<{
  url: string;
  roomId: string;
}> {
  castError = "";
  if (displayTransport && displayUrl) {
    return { url: displayUrl, roomId: displayRoomId };
  }
  displayBusy = true;
  notify();

  const roomId = randomToken(12);
  const password = randomToken(14);
  try {
    const transport = await createTrysteroTransport({
      roomId,
      password,
      isHost: true,
    });
    displayTransport = transport;
    displayRoomId = roomId;
    displayPeers = 0;
    const origin =
      typeof location !== "undefined" &&
      /^https?:\/\//.test(location.origin) &&
      location.hostname !== "localhost"
        ? `${location.origin}/cast-receiver.html`
        : CAST_RECEIVER_URL;
    displayUrl = `${origin}#${encodeDisplayFragment(roomId, password)}`;

    transport.onPeerJoin((peerId) => {
      displayPeers += 1;
      notify();
      sendToDisplayRoom(buildCurrentMessage(), peerId);
    });
    transport.onPeerLeave(() => {
      displayPeers = Math.max(0, displayPeers - 1);
      notify();
    });
    displayBusy = false;
    notify();
    return { url: displayUrl, roomId };
  } catch (err) {
    displayBusy = false;
    castError =
      err instanceof Error ? err.message : "Could not start Display Link room.";
    notify();
    throw err;
  }
}

export async function stopDisplayRoom(): Promise<void> {
  const t = displayTransport;
  displayTransport = null;
  displayUrl = "";
  displayRoomId = "";
  displayPeers = 0;
  displayBusy = false;
  notify();
  if (t) {
    try {
      await t.leave();
    } catch {
      // ignore teardown errors
    }
  }
}
