import { resolve } from "node:path";
import { defineConfig, loadEnv } from "vite";
import standalone from "./design/projects/recall/tools/app/vite.config.mjs";
import { adapt } from "./tools/adapt.mjs";
import { aheadFile } from "./tools/ahead-file.mjs";
import { overlay } from "./tools/overlay.mjs";
import { pwa } from "./tools/pwa.mjs";

const web = import.meta.dirname;
// The design's own build rules (targets, parts, what a theme fetches ahead); "smoke": without the
// packed copies, the web server packs by itself.
const design = standalone({ command: "build", mode: "smoke" });

// RECALL_API_PORT and RECALL_WEB_PORT: from the environment or the .env beside this folder
const ports = loadEnv("development", resolve(web, ".."), "RECALL_");

export default defineConfig({
  plugins: [overlay(web), adapt(), ...(design.plugins ?? []), aheadFile(), pwa()],
  // the spell checker's thread is a build of its own
  worker: {
    format: "es",
    plugins: () => [overlay(web), ...(design.worker?.plugins?.() ?? [])],
  },
  resolve: { dedupe: ["react", "react-dom"] },
  build: {
    ...design.build,
    outDir: "dist",
  },
  server: {
    port: Number(ports.RECALL_WEB_PORT || 25173),
    strictPort: true,
    proxy: {
      "/api": `http://localhost:${ports.RECALL_API_PORT || 25080}`,
    },
  },
});
