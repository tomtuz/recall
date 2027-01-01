// The app is three folders read as one: a relative import that its own folder does not have is looked
// up at the same place in the others. tsconfig.json says the same to TypeScript ("rootDirs").
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const LAYERS = ["design/projects/recall/src", "src", "left-out"];
const slash = (file) => file.replaceAll("\\", "/");
const isFile = (file) => existsSync(file) && statSync(file).isFile();

/** The file a relative import means, or null when its own folder has it or no folder does. */
export function inLayers(web, source, importer) {
  if (!/^\.{1,2}\//.test(source)) return null;
  const [file, query] = source.split(/(?=\?)/);
  const wanted = path.resolve(path.dirname(importer), file);
  if (isFile(wanted)) return null;
  // the studio's own node_modules, beside the design
  const packaged = slash(wanted).match(/\/node_modules\/(.+)$/);
  if (packaged) {
    const found = path.join(web, "node_modules", packaged[1]);
    return isFile(found) ? slash(found) + (query ?? "") : null;
  }
  const roots = LAYERS.map((layer) => path.join(web, layer));
  const from = roots.find((root) => !path.relative(root, wanted).startsWith(".."));
  if (!from) return null;
  for (const root of roots) {
    const found = path.join(root, path.relative(from, wanted));
    if (root !== from && isFile(found)) return slash(found) + (query ?? "");
  }
  return null;
}

/** @returns {import("vite").Plugin} */
export const overlay = (web) => ({
  name: "recall-layers",
  enforce: "pre",
  resolveId(source, importer) {
    if (!importer) return null;
    const found = inLayers(web, source, importer.split("?")[0].replace(/^\0/, ""));
    return found ? this.resolve(found, importer, { skipSelf: true }) : null;
  },
});

const IMPORT =
  /(?:\bfrom\s*|\bimport\s*\(?\s*|\burl\(\s*|new URL\(\s*)(["'`]?)(\.{1,2}\/[^"'`)\s*{}$]+)\1/g;

/** Every relative import of the design that no folder has and the build does not leave out on purpose
 *  (tools/app/ships.mjs in design/), as "file: import". */
export async function missingImports(web) {
  const ships = path.join(web, "design/projects/recall/tools/app/ships.mjs");
  const { isLeftOut } = await import(pathToFileURL(ships));
  const wrong = [];
  for (const layer of LAYERS) {
    const root = path.join(web, layer);
    for (const name of readdirSync(root, { recursive: true })) {
      if (!/\.(ts|tsx|css)$/.test(name)) continue;
      const file = path.join(root, name);
      const text = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
      for (const [, , source] of text.matchAll(IMPORT)) {
        const own = path.resolve(path.dirname(file), source.split("?")[0]);
        const found =
          isFile(own) || isFile(`${own}.ts`) || isFile(`${own}.tsx`) || isFile(`${own}.d.ts`);
        if (!found && !isLeftOut(own) && !inLayers(web, source, file))
          wrong.push(`${slash(name)}: ${source}`);
      }
    }
  }
  return wrong;
}
