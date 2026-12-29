import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
export default defineConfig({
  base: "/",
  build: { rollupOptions: { input: ["index.html", "carjam.html"] } },
  plugins: [
    react(),
    {
      name: "offline-shell",
      apply: "build",
      closeBundle() {
        const files = readdirSync("dist", {
          recursive: true,
          withFileTypes: true,
        })
          .filter((f) => f.isFile())
          .map((f) => `${f.parentPath}/${f.name}`.replace(/\\/g, "/").slice(4))
          .filter(
            (p) =>
              /^\/(assets|db|carjam)\//.test(p) ||
              /^\/(index\.html|carjam\.html|manifest\.webmanifest|icon(192|512)\.png)$/.test(
                p,
              ),
          )
          .sort();
        for (const [category, pattern] of [
          ["JavaScript", /^\/assets\/.+\.js$/],
          ["CSS", /^\/assets\/.+\.css$/],
          ["database index", /^\/db\/index\.json$/],
          ["database shard", /^\/db\/.+\.bin$/],
        ] as const) {
          if (!files.some((file) => pattern.test(file))) {
            throw new Error(`Offline precache manifest is missing ${category}`);
          }
        }
        const hash = createHash("sha256");
        const template = readFileSync("public/sw.js", "utf8");
        hash.update(template);
        const database = createHash("sha256");
        const shards: Record<string, string> = {};
        let index = "";
        let bytes = 0;
        for (const file of files) {
          const content = readFileSync("dist" + file);
          hash.update(file);
          hash.update(content);
          if (file.startsWith("/db/")) {
            const digest = createHash("sha256").update(content).digest("hex");
            database.update(JSON.stringify([file, digest]));
            if (file === "/db/index.json") index = digest;
            if (file.endsWith(".bin")) {
              shards[file] = digest;
              bytes += content.length;
            }
          }
        }
        writeFileSync(
          "dist/sw.js",
          template
            .replace("/*ASSETS*/", JSON.stringify(files).slice(1, -1))
            .replace("__BUILD__", hash.digest("hex").slice(0, 24))
            .replace("/*DB*/null", JSON.stringify({ id: database.digest("hex"), bytes, index, shards })),
        );
      },
    },
  ],
  worker: { format: "es" },
});
