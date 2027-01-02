export type ShelfSort =
  | "featured"
  | "az"
  | "za"
  | "favorites"
  | "played"
  | "category"
  | "players";

export type LibraryPrefs = {
  mode: string;
  q: string;
  category: string;
  players: string;
  favoritesOnly: boolean;
  favorites: string[];
  sort?: ShelfSort;
};

export type UserPrefs = {
  haptics: boolean;
  sound: boolean;
  turnUrl?: string;
  turnUsername?: string;
  turnCredential?: string;
  syncPassphrase?: string;
  castAppId?: string;
};

const LIB_KEY = "ogs:library:v1";
const PREFS_KEY = "ogs:prefs:v1";
const VALID_MODES = new Set(["all", "solo", "local", "mail", "live", "ble"]);
const VALID_SORTS = new Set<ShelfSort>([
  "featured",
  "az",
  "za",
  "favorites",
  "played",
  "category",
  "players",
]);

export function readLibraryPrefs(): LibraryPrefs {
  const fresh: LibraryPrefs = {
    mode: "all",
    q: "",
    category: "",
    players: "",
    favoritesOnly: false,
    favorites: [],
    sort: "featured",
  };
  try {
    const saved = JSON.parse(localStorage.getItem(LIB_KEY) || "null");
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return fresh;
    return {
      mode:
        typeof saved.mode === "string" && VALID_MODES.has(saved.mode)
          ? saved.mode
          : "all",
      q: typeof saved.q === "string" ? saved.q.slice(0, 150) : "",
      category: typeof saved.category === "string" ? saved.category : "",
      players: ["1", "2", "3", "4"].includes(saved.players) ? saved.players : "",
      favoritesOnly: saved.favoritesOnly === true,
      favorites: Array.isArray(saved.favorites)
        ? saved.favorites.filter((id: unknown): id is string => typeof id === "string").slice(0, 32)
        : [],
      sort:
        typeof saved.sort === "string" && VALID_SORTS.has(saved.sort as ShelfSort)
          ? (saved.sort as ShelfSort)
          : "featured",
    };
  } catch {
    return fresh;
  }
}

export function saveLibraryPrefs(prefs: LibraryPrefs): void {
  try {
    localStorage.setItem(LIB_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function readUserPrefs(): UserPrefs {
  const fresh: UserPrefs = {
    haptics: true,
    sound: false,
    turnUrl: "",
    turnUsername: "",
    turnCredential: "",
    syncPassphrase: "",
    castAppId: "",
  };
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return fresh;
    const clean = (v: unknown, max = 512) =>
      typeof v === "string" ? v.trim().slice(0, max) : "";
    return {
      haptics: saved.haptics !== false,
      sound: saved.sound === true,
      turnUrl: clean(saved.turnUrl),
      turnUsername: clean(saved.turnUsername),
      turnCredential: clean(saved.turnCredential),
      syncPassphrase: clean(saved.syncPassphrase, 256),
      castAppId:
        typeof saved.castAppId === "string"
          ? saved.castAppId.trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32)
          : "",
    };
  } catch {
    return fresh;
  }
}

export function saveUserPrefs(prefs: UserPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function hapticTap(): void {
  if (!readUserPrefs().haptics) return;
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(10);
    }
  } catch {
    // ignore unsupported vibration API
  }
}

export function exportBackupJson(): string {
  const keys: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith("ogs:")) {
      const val = localStorage.getItem(k);
      if (typeof val === "string") keys[k] = val;
    }
  }
  return JSON.stringify(
    { version: 1, exportedAt: new Date().toISOString(), keys },
    null,
    2,
  );
}

export function importBackupJson(text: string): number {
  const parsed = JSON.parse(text) as {
    version?: unknown;
    keys?: unknown;
  };
  if (
    !parsed ||
    parsed.version !== 1 ||
    !parsed.keys ||
    typeof parsed.keys !== "object" ||
    Array.isArray(parsed.keys)
  ) {
    throw Error("Invalid backup file format.");
  }
  const entries = Object.entries(parsed.keys as Record<string, unknown>);
  if (
    entries.some(
      ([k, v]) => !k.startsWith("ogs:") || typeof v !== "string",
    )
  ) {
    throw Error("Backup contains invalid keys or values.");
  }
  for (const [k, v] of entries) {
    localStorage.setItem(k, v as string);
  }
  return entries.length;
}
