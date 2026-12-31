export type TransportStatus =
  | "idle"
  | "connecting"
  | "waiting"
  | "connected"
  | "reconnecting"
  | "timeout"
  | "disconnected";

export interface LiveTransport {
  readonly kind: "trystero" | "ble";
  readonly selfId: string;
  readonly isHost: boolean;

  send(
    payload: string | Record<string, unknown>,
    targetPeerId?: string,
  ): Promise<void>;
  onMessage(handler: (payload: unknown, peerId: string) => void): () => void;
  onPeerJoin(handler: (peerId: string) => void): () => void;
  onPeerLeave(handler: (peerId: string) => void): () => void;
  onStatusChange(
    handler: (status: TransportStatus, detail?: string) => void,
  ): () => void;
  getDiagnostics?(): { reason: string; log: string };
  leave(): Promise<void>;
}

const ROOM_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

function randomToken(length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  }
  return out;
}

export function generateRoomCredentials(): {
  roomId: string;
  password: string;
} {
  return {
    roomId: randomToken(10),
    password: randomToken(14),
  };
}

export function formatLiveFragment(roomId: string, password: string): string {
  return `live=${roomId}_${password}`;
}

export function parseLiveFragment(
  text: string,
): { roomId: string; password: string } | null {
  const frag = text.includes("#") ? text.split("#").pop() || "" : text;
  const match =
    /^live=([A-Za-z0-9-]{4,32})[_.]([A-Za-z0-9-]{4,64})$/.exec(frag.trim());
  if (!match) return null;
  return { roomId: match[1], password: match[2] };
}
