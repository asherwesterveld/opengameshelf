import { defineConfig } from "vite";
import { paths } from "./src/pages";
import { mkdirSync, copyFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
export default defineConfig({
  base: "/",
  build: { rollupOptions: { input: ["index.html", "carjam.html", "cast-receiver.html"] } },
  plugins: [
    react(),
    {
      name: "carjam-dev-page",
      apply: "serve",
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (/^\/carjam(?:\/|\/index\.html)?(?:\?|$)/.test(req.url || "")) {
            const query = (req.url || "").indexOf("?");
            req.url = "/carjam.html" + (query < 0 ? "" : req.url!.slice(query));
          }
          next();
        });
      },
    },
    {
      name: "game-pages",
      apply: "build",
      writeBundle() {
        for (const [id, slug] of Object.entries(paths)) {
          mkdirSync(`dist/${slug}`, { recursive: true });
          copyFileSync(
            id === "car" ? "dist/carjam.html" : "dist/index.html",
            `dist/${slug}/index.html`,
          );
        }
      },
    },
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
              /^\/(assets|db|carjam|fonts)\//.test(p) ||
              /^\/(index\.html|carjam\.html|manifest\.webmanifest|icon(192|512)\.png|ogs-(mark|wordmark|lockup)\.svg)$/.test(
                p,
              ),
          )
          .filter((p) => p !== "/carjam/index.html")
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
        hash.update(JSON.stringify(paths));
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
            .replace(
              "/*ROUTES*/{}",
              JSON.stringify(
                Object.fromEntries(
                  Object.entries(paths).map(([id, slug]) => [
                    "/" + slug,
                    id === "car" ? "/carjam.html" : "/index.html",
                  ]),
                ),
              ),
            )
            .replace("/*ASSETS*/", JSON.stringify(files).slice(1, -1))
            .replace("__BUILD__", hash.digest("hex").slice(0, 24))
            .replace(
              "/*DB*/null",
              JSON.stringify({
                id: database.digest("hex"),
                bytes,
                index,
                shards,
              }),
            ),
        );
      },
    },
  ],
  worker: { format: "es" },
});
