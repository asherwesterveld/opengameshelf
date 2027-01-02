import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "../..");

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
});
