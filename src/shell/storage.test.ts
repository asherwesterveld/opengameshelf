import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  exportBackupJson,
  importBackupJson,
  readLibraryPrefs,
  readUserPrefs,
  saveLibraryPrefs,
  saveUserPrefs,
} from "./storage";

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

describe("shell storage & backups", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", makeStorage());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("persists library and user prefs", () => {
    saveLibraryPrefs({
      mode: "solo",
      q: "dice",
      category: "Tabletop",
      players: "2",
      favoritesOnly: true,
      favorites: ["high-five", "car-jam"],
    });
    expect(readLibraryPrefs()).toEqual({
      mode: "solo",
      q: "dice",
      category: "Tabletop",
      players: "2",
      favoritesOnly: true,
      favorites: ["high-five", "car-jam"],
      sort: "featured",
    });

    saveLibraryPrefs({
      mode: "all",
      q: "",
      category: "",
      players: "",
      favoritesOnly: false,
      favorites: [],
      sort: "az",
    });
    expect(readLibraryPrefs().sort).toBe("az");

    saveUserPrefs({ haptics: false, sound: true });
    expect(readUserPrefs()).toEqual({
      haptics: false,
      sound: true,
      turnUrl: "",
      turnUsername: "",
      turnCredential: "",
      syncPassphrase: "",
      castAppId: "",
    });

    saveUserPrefs({
      haptics: true,
      sound: false,
      turnUrl: "https://turn.example.workers.dev",
      turnUsername: "u",
      turnCredential: "p",
      syncPassphrase: "my-sync-pass",
      castAppId: "AB12CD34",
    });
    expect(readUserPrefs()).toEqual({
      haptics: true,
      sound: false,
      turnUrl: "https://turn.example.workers.dev",
      turnUsername: "u",
      turnCredential: "p",
      syncPassphrase: "my-sync-pass",
      castAppId: "AB12CD34",
    });
  });

  it("exports only ogs:* keys and imports valid backups", () => {
    localStorage.setItem("ogs:daily:v1", '{"day":10,"streak":2,"best":5}');
    localStorage.setItem("other:key", "ignore-me");
    const json = exportBackupJson();
    const parsed = JSON.parse(json);
    expect(parsed.keys["ogs:daily:v1"]).toBeDefined();
    expect(parsed.keys["other:key"]).toBeUndefined();

    localStorage.clear();
    const count = importBackupJson(json);
    expect(count).toBe(1);
    expect(localStorage.getItem("ogs:daily:v1")).toBe(
      '{"day":10,"streak":2,"best":5}',
    );
  });

  it("rejects malformed backups and non-ogs keys", () => {
    expect(() => importBackupJson("{bad")).toThrow();
    expect(() =>
      importBackupJson(
        JSON.stringify({ version: 2, keys: { "ogs:a": "1" } }),
      ),
    ).toThrow();
    expect(() =>
      importBackupJson(
        JSON.stringify({ version: 1, keys: { evil: "payload" } }),
      ),
    ).toThrow();
  });
});
