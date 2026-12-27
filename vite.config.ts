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
        for (const file of files) {
          hash.update(file);
          hash.update(readFileSync("dist" + file));
        }
        writeFileSync(
          "dist/sw.js",
          template
            .replace("/*ASSETS*/", JSON.stringify(files).slice(1, -1))
            .replace("__BUILD__", hash.digest("hex").slice(0, 24)),
        );
      },
    },
  ],
  worker: { format: "es" },
});
