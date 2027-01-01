// The production build of Recall alone.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { WALL_PAGES } from "../../src/wallPages.ts";
import { appNotices, threadNotices } from "./notices.mjs";
import { leaveOut } from "./ships.mjs";
import { packedEngine, smallFiles } from "./small.mjs";

const here = import.meta.dirname;
const TEXT = /\.(js|css|html|svg|json|wasm|ttf)$/;
const pack = (compress) => ({
  name: "recall-pack",
  apply: "build",
  async writeBundle({ dir }, bundle) {
    const brotli = promisify(brotliCompress);
    const files = Object.keys(bundle).filter((name) => TEXT.test(name));
    await Promise.all(
      files.map(async (name) => {
        const file = resolve(dir, name);
        const data = await readFile(file);
        if (name.endsWith(".css") && data.includes("--lightningcss-light"))
          throw new Error(`${name}: light-dark() was rewritten, see build.cssTarget`);
        if (!compress || data.length < 1024) return;
        const br = await brotli(data, {
          params: { [constants.BROTLI_PARAM_SIZE_HINT]: data.length },
        });
        await writeFile(`${file}.br`, br);
        await writeFile(`${file}.gz`, await promisify(gzip)(data, { level: 9 }));
      }),
    );
  },
});

/** Each theme's edge colour (useEdgeColor sets it once the page stands): never a white flash before.
 *  Wine is Day now, the other old ones are Night (activeTheme in src/themes/themes.ts). */
const EDGES = { night: "#15110e", day: "#f5efe3", wine: "#f5efe3" };

/** The two walls as they ship: `made/` has one file for phones and one for everything larger. */
const wallsOf = (bundle) => {
  const names = Object.keys(bundle ?? {});
  const sizes = (wall) =>
    ["phone", "pc"].map((size) => {
      const file = names.find((name) =>
        new RegExp(`(^|/)${wall}-${size}-[^/]+\\.avif$`).test(name),
      );
      if (!file) throw new Error(`${wall}-${size} is not in the build`);
      return file;
    });
  return { dark: sizes("night-wall"), light: sizes("day-bay") };
};

/** The browser fetches the pages beside the start, not after the start has run: index.html asks for
 *  them, and has the colour of the theme that the address or the saved choice names (the same choice
 *  as src/headerDefaults.ts). */
const themesAhead = {
  name: "recall-themes-ahead",
  apply: "build",
  transformIndexHtml: {
    order: "post",
    handler(html, { bundle }) {
      const chunks = Object.values(bundle ?? {}).filter((file) => file.type === "chunk");
      const page = chunks.find((chunk) => /themes[\\/]ThemesPage\.tsx$/.test(chunk.facadeModuleId));
      if (!page) throw new Error("ThemesPage has no part of its own");
      const files = new Set();
      const add = (chunk) => {
        if (!chunk || files.has(chunk.fileName) || html.includes(chunk.fileName)) return;
        files.add(chunk.fileName);
        for (const css of chunk.viteMetadata?.importedCss ?? []) files.add(css);
        for (const name of chunk.imports) add(bundle[name]);
      };
      add(page);
      const children = `(() => {
  const saved = (name) => { try { return JSON.parse(localStorage.getItem("recall-lab:v1:" + name)); } catch { return null; } };
  const light = matchMedia("(prefers-color-scheme: light)").matches;
  const asked = new URLSearchParams(location.hash.split("?")[1]);
  const design = asked.get("design")
    ?? saved("headerDefaults")?.[light ? "light" : "standard"] ?? saved("design") ?? "night";
  const edge = ${JSON.stringify(EDGES)}[design] ?? "${EDGES.night}";
  const scheme = ["books", "night", "charcoal", "olive"].includes(design) ? "dark" : "light";
  document.documentElement.style.backgroundColor = edge;
  const setMeta = () => {
    const tc = document.querySelector('meta[name="theme-color"]');
    const cs = document.querySelector('meta[name="color-scheme"]');
    if (tc) tc.setAttribute("content", edge);
    if (cs) cs.setAttribute("content", scheme);
    return Boolean(tc && cs);
  };
  if (!setMeta()) {
    const mo = new MutationObserver(() => { if (setMeta()) mo.disconnect(); });
    mo.observe(document.head, { childList: true });
    document.addEventListener("DOMContentLoaded", () => { setMeta(); mo.disconnect(); }, { once: true });
  }
  const fetchAhead = (link) => document.head.append(Object.assign(document.createElement("link"), link));
  for (const href of ${JSON.stringify([...files])})
    fetchAhead(href.endsWith(".css") ? { rel: "preload", as: "style", crossOrigin: "", href } : { rel: "modulepreload", crossOrigin: "", href });
  if (${JSON.stringify(WALL_PAGES)}.includes(asked.get("view"))) {
    // Before <meta name="viewport"> a phone says it is 980 wide; its screen and the ratio are right.
    const size = Math.min(innerWidth, screen.width) <= 640 && innerWidth / innerHeight <= 5 / 8 ? 0 : 1;
    const walls = ${JSON.stringify(wallsOf(bundle))};
    fetchAhead({ rel: "preload", as: "image", type: "image/avif", href: (edge === "${EDGES.day}" ? walls.light : walls.dark)[size] });
  }
})();`;
      return [{ tag: "script", children, injectTo: "head-prepend" }];
    },
  },
};

const app = {
  root: here,
  base: "./",
  publicDir: false,
  build: {
    outDir: resolve(here, "../../../../.cache/recall-app/next"),
    emptyOutDir: true,
    // Browsers that know light-dark() themselves (2024 on). Rewritten for older ones, it can no longer
    // turn a light card on a dark theme light: its words stayed cream on ivory.
    cssTarget: ["chrome123", "edge123", "firefox120", "safari17.5"],
    assetsInlineLimit: 0, // small pictures inside the scripts made the opening a quarter larger
    reportCompressedSize: false,
    rolldownOptions: {
      output: {
        // What every start needs travels in a few files instead of some fifty; React and the sample
        // cards stay apart, so the browser keeps them when only Recall changed.
        codeSplitting: {
          groups: [
            {
              name: "react",
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 3,
            },
            {
              name: "samples",
              test: /recall[\\/]src[\\/](decks[\\/].+|fixture)\.json$/,
              priority: 2,
            },
            { name: "start", tags: ["$initial"], priority: 1 },
          ],
        },
      },
    },
  },
};

export default defineConfig(({ mode }) => ({
  ...app,
  worker: { format: "es", plugins: () => [packedEngine(), threadNotices()] },
  plugins: [leaveOut(), smallFiles(), react(), themesAhead, appNotices(), pack(mode !== "smoke")],
}));
