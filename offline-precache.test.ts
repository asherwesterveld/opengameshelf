import { describe, expect, it, vi } from "vitest";
import type { Plugin } from "vite";
import { join } from "node:path";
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

describe("zero external CDN dependencies", () => {
  const externalHtmlRef = /<(?:link\b[^>]*\bhref|script\b[^>]*\bsrc)\s*=\s*["']https?:/i;
  const externalCssRef = /(?:url\(\s*['"]?https?:|@import\s+(?:url\(\s*)?['"]?https?:)/i;

  function collectFiles(
    actualFs: typeof import("node:fs"),
    dir: string,
    exts: string[],
  ): string[] {
    if (!actualFs.existsSync(dir)) return [];
    const results: string[] = [];
    for (const entry of actualFs.readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        results.push(...collectFiles(actualFs, full, exts));
      } else if (exts.some((ext) => entry.name.endsWith(ext))) {
        results.push(full);
      }
    }
    return results;
  }

  it("has no external CDN links, scripts, or CSS url(http...) in source HTML, CSS, or self-hosted fonts", async () => {
    const actualFs = await vi.importActual<typeof import("node:fs")>("node:fs");
    expect(actualFs.existsSync("public/fonts/fraunces-latin.woff2")).toBe(true);

    for (const htmlPath of ["index.html", "carjam.html"]) {
      const html = actualFs.readFileSync(htmlPath, "utf8");
      expect(html, htmlPath).not.toMatch(externalHtmlRef);
      expect(html, htmlPath).not.toMatch(externalCssRef);
    }

    for (const cssPath of collectFiles(actualFs, "src", [".css"])) {
      const css = actualFs.readFileSync(cssPath, "utf8");
      expect(css, cssPath).not.toMatch(externalCssRef);
    }

    for (const publicHtml of collectFiles(actualFs, "public", [".html"])) {
      const html = actualFs.readFileSync(publicHtml, "utf8");
      expect(html, publicHtml).not.toMatch(externalHtmlRef);
      expect(html, publicHtml).not.toMatch(externalCssRef);
    }
  });

  it("has no external CDN links, scripts, or CSS url(http...) in built dist/ when present", async () => {
    const actualFs = await vi.importActual<typeof import("node:fs")>("node:fs");
    if (!actualFs.existsSync("dist/index.html")) return;

    for (const htmlPath of collectFiles(actualFs, "dist", [".html"])) {
      const html = actualFs.readFileSync(htmlPath, "utf8");
      expect(html, htmlPath).not.toMatch(externalHtmlRef);
      expect(html, htmlPath).not.toMatch(externalCssRef);
    }

    for (const cssPath of collectFiles(actualFs, "dist", [".css"])) {
      const css = actualFs.readFileSync(cssPath, "utf8");
      expect(css, cssPath).not.toMatch(externalCssRef);
    }
  });
});
