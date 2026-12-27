// Rebundle only the shelf so this optional file demo never imports shared chunks.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync, writeFileSync } from "node:fs";
const result = await build({
  configFile: false,
  plugins: [react()],
  publicDir: false,
  build: {
    write: false,
    cssCodeSplit: false,
    rollupOptions: {
      input: "src/main.tsx",
      output: { inlineDynamicImports: true },
    },
  },
});
const js = result.output.find((x) => x.type === "chunk" && x.isEntry).code;
const css = result.output.find((x) => x.fileName.endsWith(".css")).source;
const html = readFileSync("index.html", "utf8")
  .replace(/<link rel="(manifest|apple-touch-icon)"[^>]+>/g, "")
  .replace("</head>", () => `<style>${css}</style></head>`)
  .replace(
    '<script type="module" src="/src/main.tsx"></script>',
    () =>
      `<script type="module">${js.replace(/<\/script/gi, "<\\/script")}</script>`,
  );
writeFileSync("dist/portable.html", html);
