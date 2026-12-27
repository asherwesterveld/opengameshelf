import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
export default defineConfig({
  base: "/",
  plugins: [
    react(),
    {
      name: "offline-shell",
      apply: "build",
      closeBundle() {
        const assets = readdirSync("dist/assets").map((f) => "/assets/" + f);
        writeFileSync(
          "dist/sw.js",
          readFileSync("public/sw.js", "utf8").replace(
            "/*ASSETS*/",
            JSON.stringify(assets).slice(1, -1),
          ),
        );
      },
    },
  ],
  worker: { format: "es" },
});
