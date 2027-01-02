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
  it("covers all 24 live games with unique IDs, slugs, paths, and art keys", () => {
    expect(GAME_REGISTRY).toHaveLength(24);

    const ids = GAME_REGISTRY.map((g) => g.id);
    const slugs = GAME_REGISTRY.map((g) => g.slug);
    const artKeys = GAME_REGISTRY.map((g) => g.artKey);

    expect(new Set(ids).size).toBe(24);
    expect(new Set(slugs).size).toBe(24);
    expect(new Set(artKeys).size).toBe(24);
    expect(Object.keys(GAME_PATHS)).toHaveLength(24);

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
    expect(RESUMABLE_GAME_IDS).toContain("salvo");
    expect(RESUMABLE_GAME_IDS).toContain("duel");
    expect(RESUMABLE_GAME_IDS).toContain("orbit");
    expect(RESUMABLE_GAME_IDS).toContain("veil");
    expect(RESUMABLE_GAME_IDS).toContain("sudoku");
    expect(RESUMABLE_GAME_IDS).toContain("cornerstone");
    expect(RESUMABLE_GAME_IDS).toContain("connect4");
    expect(RESUMABLE_GAME_IDS).toContain("chess");
    expect(RESUMABLE_GAME_IDS).toContain("nonogram");
    expect(RESUMABLE_GAME_IDS).toContain("spider");
    expect(RESUMABLE_GAME_IDS).toContain("nummatch");
    expect(RESUMABLE_GAME_IDS).toContain("flow");
  });

  it("assigns exactly 3 games per palette matching the 8-color specification", () => {
    const expectedByPalette: Record<PaletteId, string[]> = {
      olive: ["cornerstone", "pebbles", "solo"],
      teal: ["duel", "nonogram", "sonar"],
      rust: ["flow", "trail", "triplet"],
      gold: ["chess", "dice", "race"],
      plum: ["draft", "edges", "spider"],
      slate: ["digits", "salvo", "sudoku"],
      crimson: ["car", "connect4", "words"],
      lavender: ["nummatch", "orbit", "veil"],
    };

    expect(PALETTES).toHaveLength(8);
    expect([...PALETTES].sort()).toEqual(Object.keys(expectedByPalette).sort());

    for (const palette of PALETTES) {
      const assigned = GAME_REGISTRY.filter((g) => g.palette === palette)
        .map((g) => g.id)
        .sort();
      expect(assigned).toHaveLength(3);
      expect(assigned).toEqual(expectedByPalette[palette]);
    }
  });

  it("marks Salvo Fleet printable & resumable and removes Quick (6) from High Five copy", () => {
    const salvo = getGame("salvo");
    expect(salvo).toBeDefined();
    expect(salvo?.printable).toBe(true);
    expect(salvo?.resumable).toBe(true);

    const highFive = getGame("dice");
    expect(highFive).toBeDefined();
    expect(highFive?.desc).not.toMatch(/quick\s*\(6\)/i);
    expect(highFive?.rulesText).not.toMatch(/quick\s*\(6\)/i);
    expect(highFive?.launchModes).toContain("solo");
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
