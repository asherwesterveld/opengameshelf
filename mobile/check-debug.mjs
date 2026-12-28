import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
const run = (...args) =>
  spawnSync("bash", ["mobile/debug.sh", ...args], {
    env: { PATH: process.env.PATH, HOME: process.env.HOME },
    encoding: "utf8",
  });
test("reject malformed device options before any build or install", () => {
  for (const args of [
    ["--device"],
    ["--device", "-a"],
    ["--all"],
    ["--device", "phone", "extra"],
  ])
    assert.equal(run(...args).status, 64);
});
test("requires an explicit SDK before running Gradle", () => {
  const p = run();
  assert.equal(p.status, 2);
  assert.match(p.stderr, /ANDROID_HOME/);
});
