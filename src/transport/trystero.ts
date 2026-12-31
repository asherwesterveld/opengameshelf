import { joinRoom, type JsonValue } from "trystero";
import type { LiveTransport, TransportStatus } from "./types";

const APP_ID = "opengameshelf.org";
const GUEST_TIMEOUT_MS = 8000;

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

  const room = joinRoom(
    {
      appId: APP_ID,
      password: opts.password,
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

  const emitStatus = (next: TransportStatus, detail?: string) => {
    if (status === next && !detail) return;
    status = next;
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
        emitStatus("timeout", "Direct connection timed out");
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
      emitStatus("connected");
      for (const h of joinHandlers) h(userId);
    }),
  );

  unsubs.push(
    room.onUserLeave(({ userId }) => {
      if (closed) return;
      peers.delete(userId);
      for (const h of leaveHandlers) h(userId);
      if (peers.size === 0 && everConnected) {
        emitStatus("reconnecting");
      }
    }),
  );

  unsubs.push(
    room.onError((err) => {
      if (closed) return;
      if (
        err.code === "relay-failed" ||
        (err.code === "peer-connect-failed" && peers.size === 0)
      ) {
        clearGuestTimeout();
        emitStatus("timeout", err.message);
      }
    }),
  );

  const leaveImpl = async () => {
    if (closed) return;
    closed = true;
    clearGuestTimeout();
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
    leave: leaveImpl,
  };
}
