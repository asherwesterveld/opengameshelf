import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GAME_PATHS,
  GAME_REGISTRY,
  PALETTES,
  RESUMABLE_GAME_IDS,
  getGame,
  type PaletteId,
} from "./registry";
import { readLibraryPrefs, saveLibraryPrefs } from "../shell/storage";

function makeStorage() {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    key: (i: number) => Array.from(data.keys())[i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
  };
}

describe("canonical game registry", () => {
  it("covers all 16 live games with unique IDs, slugs, paths, and art keys", () => {
    expect(GAME_REGISTRY).toHaveLength(16);

    const ids = GAME_REGISTRY.map((g) => g.id);
    const slugs = GAME_REGISTRY.map((g) => g.slug);
    const artKeys = GAME_REGISTRY.map((g) => g.artKey);

    expect(new Set(ids).size).toBe(16);
    expect(new Set(slugs).size).toBe(16);
    expect(new Set(artKeys).size).toBe(16);
    expect(Object.keys(GAME_PATHS)).toHaveLength(16);

    for (const entry of GAME_REGISTRY) {
      expect(entry.slug.length).toBeGreaterThan(0);
      expect(GAME_PATHS[entry.id]).toBe(entry.slug);
      expect(getGame(entry.id)).toEqual(entry);
    }

    expect(getGame("nonexistent")).toBeUndefined();
    expect(getGame("toString")).toBeUndefined();
    expect(RESUMABLE_GAME_IDS).toEqual(
      GAME_REGISTRY.filter((g) => g.resumable).map((g) => g.id),
    );
  });

  it("assigns exactly 2 games per palette matching the 8-color specification", () => {
    const expectedByPalette: Record<PaletteId, string[]> = {
      olive: ["pebbles", "solo"],
      teal: ["duel", "sonar"],
      rust: ["trail", "triplet"],
      gold: ["dice", "race"],
      plum: ["draft", "edges"],
      slate: ["digits", "salvo"],
      crimson: ["car", "words"],
      lavender: ["orbit", "veil"],
    };

    expect(PALETTES).toHaveLength(8);
    expect([...PALETTES].sort()).toEqual(Object.keys(expectedByPalette).sort());

    for (const palette of PALETTES) {
      const assigned = GAME_REGISTRY.filter((g) => g.palette === palette)
        .map((g) => g.id)
        .sort();
      expect(assigned).toHaveLength(2);
      expect(assigned).toEqual(expectedByPalette[palette]);
    }
  });

  it("marks Salvo Fleet non-printable and removes Quick (6) from High Five copy", () => {
    const salvo = getGame("salvo");
    expect(salvo).toBeDefined();
    expect(salvo?.printable).toBe(false);

    const highFive = getGame("dice");
    expect(highFive).toBeDefined();
    expect(highFive?.desc).not.toMatch(/quick\s*\(6\)/i);
    expect(highFive?.rulesText).not.toMatch(/quick\s*\(6\)/i);
  });
});

describe("library mode persistence", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", makeStorage());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('persists "ble" mode in VALID_MODES and rejects unknown modes', () => {
    saveLibraryPrefs({
      mode: "ble",
      q: "",
      category: "",
      players: "",
      favoritesOnly: false,
      favorites: [],
    });
    expect(readLibraryPrefs().mode).toBe("ble");

    saveLibraryPrefs({
      mode: "bogus",
      q: "",
      category: "",
      players: "",
      favoritesOnly: false,
      favorites: [],
    });
    expect(readLibraryPrefs().mode).toBe("all");
  });
});
