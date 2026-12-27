import { describe, expect, it, vi } from "vitest";
import type { Plugin } from "vite";
import config from "./vite.config";

const fs = vi.hoisted(() => ({
  readdirSync: vi.fn(),
  readFileSync: vi.fn(() => "const files=[/*ASSETS*/];"),
  writeFileSync: vi.fn(),
}));
vi.mock("node:fs", () => fs);

const closeBundle = (config.plugins as Plugin[]).find(
  ({ name }) => name === "offline-shell",
)!.closeBundle as () => void;

const precache = [
  "/assets/app.css",
  "/assets/chunks/app.js",
  "/db/index.json",
  "/db/m01.bin",
  "/index.html",
];

function mockDist(paths: string[], separator: string) {
  fs.writeFileSync.mockClear();
  fs.readdirSync.mockReturnValue(paths.map((path) => {
    const parts = (`dist${path}`).split("/");
    return { name: parts.pop(), parentPath: parts.join(separator), isFile: () => true };
  }));
}

describe("offline precache manifest", () => {
  it.each([["Unix", "/"], ["Windows", "\\"]])(
    "includes required files from %s paths as URL paths",
    (_platform, separator) => {
      mockDist([...precache, "/sw.js"], separator);

      closeBundle();

      expect(fs.writeFileSync).toHaveBeenCalledWith(
        "dist/sw.js",
        `const files=${JSON.stringify(precache)};`,
      );
    },
  );

  it.each([
    ["JavaScript", "/assets/chunks/app.js"],
    ["CSS", "/assets/app.css"],
    ["database index", "/db/index.json"],
    ["database shard", "/db/m01.bin"],
  ])("rejects a manifest missing %s", (category, missing) => {
    mockDist(precache.filter((path) => path !== missing), "/");

    expect(closeBundle).toThrow(`Offline precache manifest is missing ${category}`);
    expect(fs.writeFileSync).not.toHaveBeenCalled();
  });
});
