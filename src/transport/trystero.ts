import { getRelaySockets, joinRoom, type JsonValue } from "trystero";
import { readUserPrefs } from "../shell/storage";
import { resolveTurnConfig } from "./turn";
import type { LiveTransport, TransportStatus } from "./types";

const APP_ID = "opengameshelf.org";
const GUEST_TIMEOUT_MS = 8000;

const WS_STATES = ["CONNECTING", "OPEN", "CLOSING", "CLOSED"] as const;

const activeRooms = new Map<string, () => Promise<void>>();

export type TrysteroOptions = {
  roomId: string;
  password: string;
  isHost: boolean;
  devNoIdentity?: boolean;
};

export async function createTrysteroTransport(
  opts: TrysteroOptions,
): Promise<LiveTransport> {
  const roomKey = `${APP_ID}:${opts.roomId}`;
  const priorLeave = activeRooms.get(roomKey);
  if (priorLeave) {
    activeRooms.delete(roomKey);
    try {
      await priorLeave();
    } catch {
      // ignore teardown errors from prior session
    }
  }

  const startedAt = Date.now();
  const roomPrefix = `${opts.roomId.slice(0, 4)}…`;
  const entries: string[] = [];
  let lastError: { code: string; message: string } | null = null;
  let lastReason: string | undefined;

  const logEvent = (msg: string) => {
    const elapsed = Date.now() - startedAt;
    entries.push(`+${elapsed}ms ${msg}`);
    if (entries.length > 80) entries.shift();
  };

  logEvent(
    `init role=${opts.isHost ? "host" : "guest"} room=${roomPrefix} online=${typeof navigator === "undefined" ? "unknown" : navigator.onLine} rtc=${typeof RTCPeerConnection}`,
  );
  if (typeof navigator !== "undefined" && navigator.userAgent) {
    logEvent(`ua=${navigator.userAgent}`);
  }

  const turn = await resolveTurnConfig(readUserPrefs());
  logEvent(`turn=${turn.note}`);

  const room = joinRoom(
    {
      appId: APP_ID,
      password: opts.password,
      ...(turn.servers.length ? { turnConfig: turn.servers } : {}),
      ...(opts.devNoIdentity ? { userIdentity: "none" } : {}),
    } as Parameters<typeof joinRoom>[0],
    opts.roomId,
  );

  let closed = false;
  let everConnected = false;
  let status: TransportStatus = opts.isHost ? "waiting" : "connecting";
  const peers = new Set<string>();
  const messageHandlers = new Set<(payload: unknown, peerId: string) => void>();
  const joinHandlers = new Set<(peerId: string) => void>();
  const leaveHandlers = new Set<(peerId: string) => void>();
  const statusHandlers = new Set<
    (next: TransportStatus, detail?: string) => void
  >();

  const peerIceCache = new Map<
    string,
    {
      pc: Partial<RTCPeerConnection>;
      local: Set<string>;
      remote: Set<string>;
      selected: string | null;
      refreshing: boolean;
      cleanup: () => void;
    }
  >();

  const formatCandidateTag = (type: string, addressOrIp?: string): string => {
    const norm = (type || "unknown").toLowerCase();
    const addr = (addressOrIp || "").trim().toLowerCase();
    if (addr.endsWith(".local")) {
      return norm === "host" ? "host(mdns)" : `${norm}(mdns)`;
    }
    return norm;
  };

  const parseSdpCandidates = (sdp?: string): string[] => {
    if (!sdp) return [];
    const found = new Set<string>();
    const re =
      /^a=candidate:\S+\s+\d+\s+\S+\s+\d+\s+(\S+)\s+\d+\s+typ\s+(host|srflx|prflx|relay)\b/gim;
    let m: RegExpExecArray | null;
    while ((m = re.exec(sdp)) !== null) {
      found.add(formatCandidateTag(m[2], m[1]));
    }
    return Array.from(found);
  };

  const refreshPeerStats = (id: string, pc: Partial<RTCPeerConnection>) => {
    if (typeof pc.getStats !== "function") return;
    const entry = peerIceCache.get(id);
    if (!entry || entry.refreshing) return;
    entry.refreshing = true;
    Promise.resolve(pc.getStats())
      .then((stats) => {
        if (!stats || typeof stats.forEach !== "function") return;
        const localMap = new Map<string, string>();
        const remoteMap = new Map<string, string>();
        const pairs: Array<Record<string, unknown>> = [];
        let transportSelectedId: string | undefined;

        stats.forEach((report: unknown) => {
          if (!report || typeof report !== "object") return;
          const r = report as Record<string, unknown>;
          if (r.type === "local-candidate") {
            const tag = formatCandidateTag(
              String(r.candidateType ?? ""),
              typeof r.address === "string"
                ? r.address
                : typeof r.ip === "string"
                  ? r.ip
                  : undefined,
            );
            entry.local.add(tag);
            if (typeof r.id === "string") localMap.set(r.id, tag);
          } else if (r.type === "remote-candidate") {
            const tag = formatCandidateTag(
              String(r.candidateType ?? ""),
              typeof r.address === "string"
                ? r.address
                : typeof r.ip === "string"
                  ? r.ip
                  : undefined,
            );
            entry.remote.add(tag);
            if (typeof r.id === "string") remoteMap.set(r.id, tag);
          } else if (r.type === "candidate-pair") {
            pairs.push(r);
          } else if (
            r.type === "transport" &&
            typeof r.selectedCandidatePairId === "string"
          ) {
            transportSelectedId = r.selectedCandidatePairId;
          }
        });

        const chosen =
          pairs.find((p) => transportSelectedId && p.id === transportSelectedId) ??
          pairs.find((p) => p.selected === true || p.nominated === true) ??
          pairs.find((p) => p.state === "succeeded");

        if (chosen) {
          const lTag =
            localMap.get(String(chosen.localCandidateId ?? "")) ?? "unknown";
          const rTag =
            remoteMap.get(String(chosen.remoteCandidateId ?? "")) ?? "unknown";
          const state =
            typeof chosen.state === "string" ? ` (${chosen.state})` : "";
          entry.selected = `${lTag}->${rTag}${state}`;
        }
      })
      .catch(() => {
        // ignore stats errors on closing peer connections
      })
      .finally(() => {
        entry.refreshing = false;
      });
  };

  const ensurePeerObserved = (id: string, pc: Partial<RTCPeerConnection>) => {
    const existing = peerIceCache.get(id);
    if (existing && existing.pc === pc) return existing;
    if (existing) existing.cleanup();

    const onState = () => {
      if (closed) return;
      refreshPeerStats(id, pc);
    };
    const events = [
      "icegatheringstatechange",
      "iceconnectionstatechange",
      "connectionstatechange",
    ] as const;
    if (typeof pc.addEventListener === "function") {
      for (const ev of events) {
        pc.addEventListener(ev, onState);
      }
    }
    const entry = {
      pc,
      local: new Set<string>(),
      remote: new Set<string>(),
      selected: null as string | null,
      refreshing: false,
      cleanup: () => {
        if (typeof pc.removeEventListener === "function") {
          for (const ev of events) {
            pc.removeEventListener(ev, onState);
          }
        }
      },
    };
    peerIceCache.set(id, entry);
    refreshPeerStats(id, pc);
    return entry;
  };

  const pollAllPeerStats = () => {
    if (closed) return;
    try {
      const roomAny = room as unknown as {
        getPeers?: () => Record<string, unknown>;
      };
      const rawPeers = roomAny.getPeers?.() ?? {};
      for (const [id, val] of Object.entries(rawPeers)) {
        const rec = (val ?? {}) as Record<string, unknown>;
        const pc = (rec.pc ?? val) as Partial<RTCPeerConnection> | undefined;
        if (pc && typeof pc === "object") {
          ensurePeerObserved(id, pc);
          refreshPeerStats(id, pc);
        }
      }
    } catch {
      // ignore peer enumeration errors
    }
  };

  const statsPollHandle =
    typeof window !== "undefined"
      ? window.setInterval(pollAllPeerStats, 2000)
      : null;

  const snapshotSocketsAndPeers = () => {
    const relayLines: string[] = [];
    let openCount = 0;
    let totalRelays = 0;
    try {
      const sockets = getRelaySockets();
      for (const [url, ws] of Object.entries(sockets)) {
        totalRelays++;
        const state =
          WS_STATES[ws?.readyState as number] ?? String(ws?.readyState ?? "?");
        if (state === "OPEN") openCount++;
        relayLines.push(`  ${state} ${url}`);
      }
    } catch (e) {
      relayLines.push(`  (socket snapshot error: ${String(e)})`);
    }

    const peerLines: string[] = [];
    let peerCount = 0;
    let anyIceFailed = false;
    try {
      const roomAny = room as unknown as {
        getPeers?: () => Record<string, unknown>;
      };
      const rawPeers = roomAny.getPeers?.() ?? {};
      for (const [id, val] of Object.entries(rawPeers)) {
        peerCount++;
        const rec = (val ?? {}) as Record<string, unknown>;
        const pc = (rec.pc ?? val) as Partial<RTCPeerConnection> | undefined;
        const conn = pc?.connectionState ?? "n/a";
        const ice = pc?.iceConnectionState ?? "n/a";
        const gath = pc?.iceGatheringState ?? "n/a";
        const sig = pc?.signalingState ?? "n/a";
        if (conn === "failed" || ice === "failed") anyIceFailed = true;

        const cache = pc && typeof pc === "object" ? ensurePeerObserved(id, pc) : null;
        if (pc && typeof pc === "object") {
          refreshPeerStats(id, pc);
        }
        const localSet = new Set<string>(cache ? Array.from(cache.local) : []);
        const remoteSet = new Set<string>(cache ? Array.from(cache.remote) : []);
        for (const tag of parseSdpCandidates(pc?.localDescription?.sdp)) {
          localSet.add(tag);
        }
        for (const tag of parseSdpCandidates(pc?.remoteDescription?.sdp)) {
          remoteSet.add(tag);
        }
        const localStr = Array.from(localSet).join(",") || "none";
        const remoteStr = Array.from(remoteSet).join(",") || "none";
        const selectedStr = cache?.selected ?? "none";

        peerLines.push(
          `  peer=${id.slice(0, 8)} conn=${conn} ice=${ice} gather=${gath} sig=${sig} local=[${localStr}] remote=[${remoteStr}] selected=${selectedStr}`,
        );
      }
    } catch (e) {
      peerLines.push(`  (peer snapshot error: ${String(e)})`);
    }

    return {
      openCount,
      totalRelays,
      relayLines,
      peerCount,
      peerLines,
      anyIceFailed,
    };
  };

  const classifyReason = (
    snap: ReturnType<typeof snapshotSocketsAndPeers>,
    detail?: string,
  ): string => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return "Device appears offline.";
    }
    if (lastError) {
      return `${lastError.code}: ${lastError.message}`;
    }
    if (snap.totalRelays > 0 && snap.openCount === 0) {
      return `Could not reach signaling relays (0/${snap.totalRelays} open) — internet, VPN, or firewall may be blocking WebSockets.`;
    }
    if (snap.openCount > 0 && snap.anyIceFailed) {
      return `Signaling succeeded (${snap.openCount}/${snap.totalRelays} relays), but direct WebRTC peer connection failed — likely strict NAT/CGNAT or firewall.`;
    }
    if (snap.openCount > 0 && snap.peerCount === 0) {
      return `Connected to ${snap.openCount}/${snap.totalRelays} signaling relays, but no other player was found in the room — make sure the host still has the invite open.`;
    }
    return detail || `Direct connection timed out after ${GUEST_TIMEOUT_MS / 1000}s.`;
  };

  const emitStatus = (next: TransportStatus, detail?: string) => {
    if (status === next && !detail) return;
    status = next;
    if (detail) lastReason = detail;
    logEvent(`status=${next}${detail ? ` (${detail})` : ""}`);
    for (const h of statusHandlers) h(next, detail);
  };

  let timeoutHandle: number | null = null;
  const clearGuestTimeout = () => {
    if (timeoutHandle !== null) {
      window.clearTimeout(timeoutHandle);
      timeoutHandle = null;
    }
  };

  if (!opts.isHost) {
    timeoutHandle = window.setTimeout(() => {
      if (!closed && peers.size === 0) {
        const snap = snapshotSocketsAndPeers();
        const reason = classifyReason(snap, "Direct connection timed out");
        logEvent(`timeout triggered relays=${snap.openCount}/${snap.totalRelays} peers=${snap.peerCount}`);
        emitStatus("timeout", reason);
      }
    }, GUEST_TIMEOUT_MS);
  }

  const move = room.makeAction<JsonValue>("move");
  const unsubs: Array<() => void> = [];

  unsubs.push(
    move.onMessage((data, { userId }) => {
      if (closed) return;
      for (const h of messageHandlers) h(data, userId);
    }),
  );

    unsubs.push(
    room.onUserJoin(({ userId }) => {
      if (closed) return;
      clearGuestTimeout();
      peers.add(userId);
      everConnected = true;
      pollAllPeerStats();
      logEvent(`peer-join id=${userId.slice(0, 8)} total=${peers.size}`);
      emitStatus("connected");
      for (const h of joinHandlers) h(userId);
    }),
  );

  unsubs.push(
    room.onUserLeave(({ userId }) => {
      if (closed) return;
      peers.delete(userId);
      logEvent(`peer-leave id=${userId.slice(0, 8)} total=${peers.size}`);
      for (const h of leaveHandlers) h(userId);
      if (peers.size === 0 && everConnected) {
        emitStatus("reconnecting");
      }
    }),
  );

  unsubs.push(
    room.onError((err) => {
      if (closed) return;
      lastError = { code: err.code, message: err.message };
      logEvent(`error code=${err.code} msg=${err.message}`);
      if (
        err.code === "relay-failed" ||
        (err.code === "peer-connect-failed" && peers.size === 0)
      ) {
        clearGuestTimeout();
        const snap = snapshotSocketsAndPeers();
        const reason = classifyReason(snap, `${err.code}: ${err.message}`);
        emitStatus("timeout", reason);
      }
    }),
  );

  const leaveImpl = async () => {
    if (closed) return;
    pollAllPeerStats();
    closed = true;
    clearGuestTimeout();
    if (statsPollHandle !== null && typeof window !== "undefined") {
      window.clearInterval(statsPollHandle);
    }
    for (const entry of peerIceCache.values()) {
      entry.cleanup();
    }
    logEvent("leave");
    if (activeRooms.get(roomKey) === leaveImpl) {
      activeRooms.delete(roomKey);
    }
    for (const u of unsubs) {
      try {
        u();
      } catch {
        // ignore unsubscribe errors
      }
    }
    unsubs.length = 0;
    try {
      await room.leave();
    } catch {
      // ignore leave errors
    }
    emitStatus("disconnected");
  };

  activeRooms.set(roomKey, leaveImpl);

  const { userId: selfId } = await room.getSelf();
  logEvent(`self=${selfId.slice(0, 8)}`);

  return {
    kind: "trystero",
    selfId,
    isHost: opts.isHost,
    async send(payload, targetPeerId) {
      if (closed) return;
      await move.send(
        payload as JsonValue,
        targetPeerId ? { target: targetPeerId } : undefined,
      );
    },
    onMessage(handler) {
      messageHandlers.add(handler);
      return () => messageHandlers.delete(handler);
    },
    onPeerJoin(handler) {
      joinHandlers.add(handler);
      for (const id of peers) handler(id);
      return () => joinHandlers.delete(handler);
    },
    onPeerLeave(handler) {
      leaveHandlers.add(handler);
      return () => leaveHandlers.delete(handler);
    },
    onStatusChange(handler) {
      statusHandlers.add(handler);
      handler(status);
      return () => statusHandlers.delete(handler);
    },
    getDiagnostics() {
      const snap = snapshotSocketsAndPeers();
      const reason = classifyReason(snap, lastReason);
      const lines = [
        "Open Game Shelf — Live Diagnostics",
        `Time: ${new Date().toISOString()}`,
        `Role: ${opts.isHost ? "host" : "guest"} | Room: ${roomPrefix}`,
        `Reason: ${reason}`,
        `Status: ${status} | Joined peers: ${peers.size}`,
        `Online: ${typeof navigator === "undefined" ? "unknown" : navigator.onLine}`,
        "",
        `Relays (${snap.openCount}/${snap.totalRelays} open):`,
        ...(snap.relayLines.length ? snap.relayLines : ["  (none)"]),
        "",
        `Peer connections (${snap.peerCount}):`,
        ...(snap.peerLines.length ? snap.peerLines : ["  (none)"]),
        "",
        "Event log:",
        ...entries,
      ];
      return { reason, log: lines.join("\n") };
    },
    leave: leaveImpl,
  };
}
