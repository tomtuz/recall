// The app carries a small file in place of a studio original: `made/` holds them, made/list.json says
// which stands in for which (both from src/assets and made/).
// A picture that ships in two formats keeps only the AVIF: every browser we build for reads it.
import { existsSync, readFileSync } from "node:fs";
import { dirname, matchesGlob, relative, resolve } from "node:path";

const MADE = resolve(import.meta.dirname, "../../made");
const LIST = resolve(MADE, "list.json");
const slash = (path) => path.replaceAll("\\", "/");
const asset = (path) => slash(path).match(/\/src\/assets\/((?!.*\/src\/).+)$/)?.[1];

const URL = String.raw`url\(\s*["']?([^"')]+)["']?\s*\)`;
const DOUBLE = new RegExp(
  String.raw`image-set\(\s*${URL}\s*type\("image/avif"\),\s*url\([^)]*\)\s*type\("image/webp"\),?\s*\)`,
  "g",
);
/** RECALL_ORIGINALS builds with the original files. */
const readList = () =>
  process.env.RECALL_ORIGINALS || !existsSync(LIST) ? {} : JSON.parse(readFileSync(LIST, "utf8"));

/** `image-set(avif, webp)` becomes the AVIF alone; sets with densities stay as they are. */
export const avifOnly = (css) => css.replace(DOUBLE, (_, url) => `url("${url}")`);

const OLDER = /,\s*url\([^)]*\.(?:woff|ttf)\)\s*format\(["'](?:woff|truetype)["']\)/g;
/** KaTeX names three formats of every letter file; each browser we build for reads the first, woff2. */
export const woff2Only = (css) => css.replace(OLDER, "");

const GLOB =
  /import\.meta\.glob<string>\(\s*(\[[^\]]*\]|"[^"]*"),\s*\{[^}]*\bdefault\b[^}]*\}\s*,?\s*\)/g;
/** A copy of the project without the originals: import.meta.glob finds none there, so their small
 *  files join its answer under the originals' names. */
function joinGlobs(code, file, list) {
  const lines = [];
  const next = code.replace(GLOB, (call, patterns) => {
    const all = [...patterns.matchAll(/"([^"]+)"/g)].map(([, glob]) => glob);
    const src = slash(file).replace(/\/src\/(?!.*\/src\/).*$/, "/src");
    const hits = (glob, name) => matchesGlob(name, slash(resolve(dirname(file), glob)));
    const names = Object.keys(list)
      .map((name) => `${src}/assets/${name}`)
      .filter((name) => !existsSync(name))
      .filter((name) => all.some((glob) => !glob.startsWith("!") && hits(glob, name)))
      .filter((name) => !all.some((glob) => glob.startsWith("!") && hits(glob.slice(1), name)));
    if (!names.length) return call;
    const pairs = names.map((name) => {
      const from = slash(relative(dirname(file), name));
      const key = from.startsWith(".") ? from : `./${from}`;
      lines.push(`import small${lines.length} from ${JSON.stringify(`${key}?url`)};`);
      return `${JSON.stringify(key)}: small${lines.length - 1}`;
    });
    return `({ ...${call}, ${pairs.join(", ")} })`;
  });
  return lines.length ? `${lines.join("")}${next}` : null;
}

/** @returns {import("vite").Plugin} */
export function smallFiles(list = readList()) {
  const small = (path) => {
    const made = list[asset(path)];
    return made && resolve(MADE, made);
  };
  return {
    name: "recall-small-files",
    enforce: "pre",
    resolveId(source, importer) {
      if (!importer || !/^\.{1,2}\//.test(source)) return null;
      const [path, query] = source.split("?");
      const made = small(resolve(dirname(importer.split("?")[0]), path));
      return made ? made + (query ? `?${query}` : "") : null;
    },
    transform(code, id) {
      const [file, query] = id.split("?");
      if (!query && /\/src\/.+\.tsx?$/.test(file) && code.includes("import.meta.glob")) {
        const next = joinGlobs(code, file, list);
        return next && { code: next, map: null };
      }
      if (query || !file.endsWith(".css")) return null;
      if (/katex[^/\\]*\.css$/.test(file)) return { code: woff2Only(code), map: null };
      const next = avifOnly(code).replace(new RegExp(URL, "g"), (whole, url) => {
        const made = /^\.{1,2}\//.test(url) && small(resolve(dirname(file), url));
        return made ? `url("${slash(relative(dirname(file), made))}")` : whole;
      });
      return next === code ? null : { code: next, map: null };
    },
  };
}

/** For the spell checker's thread: the engine arrives packed (src/spelling/packed), so the package's own
 *  pointer to its unpacked file goes, or that file would ship too. @returns {import("vite").Plugin} */
export const packedEngine = () => ({
  name: "recall-packed-engine",
  enforce: "pre",
  transform(code, id) {
    if (!/hunspell-wasm[\\/]wasm[\\/]hunspell\.js/.test(id)) return null;
    const own = /new URL\("hunspell\.wasm",\s*import\.meta\.url\)\.href/g;
    if (!own.test(code)) throw new Error("hunspell.js no longer names its file the known way");
    return { code: code.replace(own, '""'), map: null };
  },
});
