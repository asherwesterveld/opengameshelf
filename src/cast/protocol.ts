export const CAST_NAMESPACE = "urn:x-cast:org.opengameshelf.game";
export const CAST_RECEIVER_URL = "https://opengameshelf.org/cast-receiver.html";

export type CastDiceHand = {
  dice: number[];
  held: boolean[];
  rolls: number;
};

export type CastScoreItem = {
  label: string;
  value: string | number;
  active?: boolean;
};

export type CastGameSnapshot =
  | {
      kind: "dice";
      gameId: "dice";
      title: string;
      palette: string;
      log: string;
      seats: number;
      hand?: CastDiceHand;
      vsAi?: boolean;
    }
  | {
      kind: "race";
      gameId: "race";
      title: string;
      palette: string;
      log: string;
      seats: number;
      vsAi?: boolean;
    }
  | {
      kind: "chess";
      gameId: "chess";
      title: string;
      palette: string;
      moves: string[];
      vsAi?: boolean;
    }
  | {
      kind: "connect4";
      gameId: "connect4";
      title: string;
      palette: string;
      log: string;
      vsAi?: boolean;
    }
  | {
      kind: "cornerstone";
      gameId: "cornerstone";
      title: string;
      palette: string;
      seats: 2 | 3 | 4;
      moves: string[];
      vsAi?: boolean;
    }
  | {
      kind: "triplet";
      gameId: "triplet";
      title: string;
      palette: string;
      log: string;
      vsAi?: boolean;
    }
  | {
      kind: "generic";
      gameId: string;
      title: string;
      palette: string;
      status: string;
      subtitle?: string;
      scores?: CastScoreItem[];
    };

export type CastMessage =
  | { type: "snapshot"; state: CastGameSnapshot }
  | {
      type: "interactive";
      gameId: string;
      title: string;
      palette: string;
      url: string;
    }
  | { type: "idle" };

const DISPLAY_PREFIX = "display=";

export function encodeDisplayFragment(roomId: string, password: string): string {
  return `${DISPLAY_PREFIX}${roomId}.${password}`;
}

export function parseDisplayFragment(
  fragment: string,
): { roomId: string; password: string } | null {
  const clean = fragment.startsWith("#") ? fragment.slice(1) : fragment;
  if (!clean.startsWith(DISPLAY_PREFIX)) return null;
  const body = clean.slice(DISPLAY_PREFIX.length);
  const dot = body.indexOf(".");
  if (dot <= 0 || dot >= body.length - 1) return null;
  const roomId = body.slice(0, dot);
  const password = body.slice(dot + 1);
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(roomId)) return null;
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(password)) return null;
  return { roomId, password };
}
