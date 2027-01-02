import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PALETTES } from "../games/registry";

const root = resolve(__dirname, "../..");

const NEW_GAMES = [
  { dir: "sudoku", tsx: "SudokuGame.tsx", css: "sudoku.css" },
  { dir: "cornerstone", tsx: "CornerstoneGame.tsx", css: "cornerstone.css" },
  { dir: "connect4", tsx: "Connect4Game.tsx", css: "connect4.css" },
  { dir: "chess", tsx: "ChessGame.tsx", css: "chess.css" },
  { dir: "nonogram", tsx: "NonogramGame.tsx", css: "nonogram.css" },
  { dir: "spider", tsx: "SpiderGame.tsx", css: "spider.css" },
  { dir: "nummatch", tsx: "NumMatchGame.tsx", css: "nummatch.css" },
  { dir: "flow", tsx: "FlowGame.tsx", css: "flow.css" },
] as const;

describe("4-zone layout CSS regressions", () => {
  it("does not override Zone 1 top-strip or desktop header/main padding in table.css for race", () => {
    const tableCss = readFileSync(resolve(root, "src/table.css"), "utf8");
    expect(tableCss).not.toMatch(/body:has\(\.race-game,\s*\.ledger\)\s+header\b/);
    expect(tableCss).not.toMatch(/body:has\(\.race-game,\s*\.ledger\)\s+main\b/);
  });

  it("collapses empty #err in app.css so its <p> margin does not leave a 28px dead gap below Zone 4", () => {
    const appCss = readFileSync(resolve(root, "src/styles/app.css"), "utf8");
    expect(appCss).toMatch(/#err:empty\s*\{[^}]*display:\s*none/i);
  });

  it("enforces >= 14px horizontal padding on .play and defines all 8 tabletop palettes", () => {
    const appCss = readFileSync(resolve(root, "src/styles/app.css"), "utf8");
    expect(appCss).toMatch(/--play-pad-x:\s*max\(14px,/);
    for (const p of PALETTES) {
      expect(appCss).toContain(`body[data-game-palette="${p}"]`);
      expect(appCss).toContain(`.ogs-card-art[data-palette="${p}"]`);
    }
    expect(appCss).toMatch(/\.game-action-bar\s+\.cta-primary\s*\{[^}]*box-shadow:\s*none/s);
  });

  it("enforces 4-zone <GameFrame>, no <h1>/<h2> inside game TSX, and flat CTA across all 8 new games", () => {
    for (const g of NEW_GAMES) {
      const tsx = readFileSync(resolve(root, "src/games", g.dir, g.tsx), "utf8");
      const css = readFileSync(resolve(root, "src/games", g.dir, g.css), "utf8");
      expect(tsx, `${g.tsx} must use GameFrame`).toMatch(/<GameFrame\b/);
      expect(tsx, `${g.tsx} must not render <h1> or <h2> inside GameFrame`).not.toMatch(/<h[12]\b/);
      expect(css, `${g.css} must not add glossy box-shadow to .cta-primary`).not.toMatch(
        /\.cta-primary[^{]*\{[^}]*box-shadow:\s*(?!none)/is,
      );
    }
  });

  it("loads Car Jam screen & print CSS in embedded SPA mode and hides shell chrome when printing", () => {
    const carjamApp = readFileSync(resolve(root, "src/carjam/App.tsx"), "utf8");
    const shelfTs = readFileSync(resolve(root, "src/shelf.ts"), "utf8");
    const mainTsx = readFileSync(resolve(root, "src/main.tsx"), "utf8");
    const loadsCarJamAppCss =
      /import\s+['"]\.\/styles\/app\.css['"]/.test(carjamApp) ||
      /import\s+['"]\.\/carjam\/styles\/app\.css['"]/.test(shelfTs) ||
      /import\s+['"]\.\/carjam\/styles\/app\.css['"]/.test(mainTsx);
    const loadsCarJamPrintCss =
      /import\s+['"]\.\/styles\/print\.css['"]/.test(carjamApp) ||
      /import\s+['"]\.\/carjam\/styles\/print\.css['"]/.test(shelfTs) ||
      /import\s+['"]\.\/carjam\/styles\/print\.css['"]/.test(mainTsx);
    expect(
      loadsCarJamAppCss,
      "Car Jam layout CSS (src/carjam/styles/app.css) must be imported by the SPA bundle (e.g. src/carjam/App.tsx)",
    ).toBe(true);
    expect(
      loadsCarJamPrintCss,
      "Car Jam print CSS (src/carjam/styles/print.css) must be imported by the SPA bundle (e.g. src/carjam/App.tsx)",
    ).toBe(true);

    const indexHtml = readFileSync(resolve(root, "index.html"), "utf8");
    const printCss = readFileSync(resolve(root, "src/carjam/styles/print.css"), "utf8");
    const appCss = readFileSync(resolve(root, "src/styles/app.css"), "utf8");
    const shellHasNoPrint =
      /<header[^>]*class="[^"]*\bapp-header\b[^"]*\bno-print\b/.test(indexHtml) &&
      /<header[^>]*class="[^"]*\bgame-top-strip\b[^"]*\bno-print\b/.test(indexHtml);
    const cssHidesShellOnPrint =
      (/app-header/.test(printCss) && /game-top-strip/.test(printCss)) ||
      (/@media\s+print/.test(appCss) && /app-header/.test(appCss) && /game-top-strip/.test(appCss));
    expect(
      shellHasNoPrint || cssHidesShellOnPrint,
      "Print CSS or index.html must hide .app-header and .game-top-strip when printing embedded Car Jam",
    ).toBe(true);
  });
});
