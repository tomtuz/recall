// Every file in the build that somebody else wrote brings its licence text: `licences.txt` lies beside
// index.html. Read from what is in the bundle, not from a list, so a new package cannot be forgotten:
// one without a text stops the build. Three ways to bring it:
//   a package        its own LICENSE or COPYING file
//   packed/, vendor/ a LICENCES.txt in the same folder
//   a font           NAME-OFL.txt beside the studio's file (made/ holds the cut copies)
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";

const slash = (path) => path.replaceAll("\\", "/");
const TEXT = /^(licen[cs]e|copying|notice)([.-].*)?$/i;
/** We use hunspell-wasm under one of its three licences. */
const CHOSEN = { "hunspell-wasm": "COPYING.MPL" };

/** What the threads' own builds hold: they end before the page's build writes its files. */
const threads = new Set();

const idsOf = (bundle) =>
  Object.values(bundle).flatMap((item) =>
    item.type === "chunk" ? Object.keys(item.modules) : (item.originalFileNames ?? []),
  );

function packageOf(id, root) {
  const path = slash(id).replace(/^\0/, "").split("?")[0];
  // what the builder itself adds to the scripts
  if (/^vite\//.test(path)) return { name: "vite" };
  if (/^rolldown\//.test(path)) return { name: "rolldown" };
  const found = path.match(/^((?:.*\/)?node_modules\/)((?:@[^/]+\/)?[^/]+)\//);
  return found && { name: found[2], dir: resolve(root, found[1] + found[2]) };
}

function packageText({ name, dir }) {
  const from = dir ?? findPackage(name);
  const { version, license, repository } = JSON.parse(
    readFileSync(resolve(from, "package.json"), "utf8"),
  );
  const files = readdirSync(from).filter((file) => TEXT.test(file));
  const wanted = CHOSEN[name] ? files.filter((file) => file === CHOSEN[name]) : files;
  if (!wanted.length) return null;
  const text = wanted.map((file) => readFileSync(resolve(from, file), "utf8").trim()).join("\n\n");
  const source = (typeof repository === "string" ? repository : (repository?.url ?? ""))
    .replace(/^git\+/, "")
    .replace(/\.git$/, "");
  return {
    title: `${name} ${version} (${CHOSEN[name] ? "MPL-1.1, one of its licences" : license})`,
    source,
    // Vite lists the packages inside its own program after its licence; they are not in the app
    text: name === "vite" ? text.split("\n# Licenses of bundled")[0].trim() : text,
  };
}

function findPackage(name) {
  for (let dir = import.meta.dirname; ; dir = dirname(dir)) {
    const path = resolve(dir, "node_modules", name);
    if (existsSync(resolve(path, "package.json"))) return path;
    if (dir === dirname(dir)) throw new Error(`${name} is not installed`);
  }
}

function folderText(path) {
  const file = resolve(dirname(path), "LICENCES.txt");
  if (!existsSync(file)) return null;
  const folder = slash(dirname(path)).split("/").slice(-2).join("/");
  return { title: `Files in ${folder}`, text: readFileSync(file, "utf8").trim() };
}

function fontText(path) {
  const dir = resolve(slash(dirname(path)).replace(/\/made\/fonts/, "/src/assets/fonts"));
  const name = basename(path).toLowerCase();
  const file = readdirSync(dir).find(
    (text) => text.endsWith("-OFL.txt") && name.startsWith(`${text.slice(0, -8).toLowerCase()}-`),
  );
  return (
    file && {
      title: `The font files ${file.slice(0, -8).toLowerCase()}-*.woff2, cut to the letters Recall uses`,
      text: readFileSync(resolve(dir, file), "utf8").trim(),
    }
  );
}

const oneLine = (text) => text.replace(/\s+/g, " ").trim();
/** A licence that stands in full further up is named, not written again. Whose work it is always stays:
 *  only whole paragraphs at the end go, and only when every word of them is the same. */
function onceEach(parts) {
  const seen = new Map();
  return parts.map(({ title, source, text }) => {
    const paragraphs = text.replaceAll("\r\n", "\n").split(/\n\s*\n/);
    const ends = paragraphs.map((_, at) => oneLine(paragraphs.slice(at).join("\n\n")));
    const same = ends.findIndex((end) => end.length >= 400 && seen.has(end));
    const first = seen.get(ends[same]);
    for (const end of ends) if (!seen.has(end)) seen.set(end, title);
    if (same < 0) return { title, source, text };
    const rest = `[The rest is, word for word, the end of the licence above under "${first}".]`;
    return { title, source, text: [...paragraphs.slice(0, same), rest].join("\n\n") };
  });
}

/** @returns the text of licences.txt; throws with the names of all that have none. */
export function notices(ids, root = "/") {
  const parts = new Map();
  const without = new Set();
  for (const id of ids) {
    const found = packageOf(id, root);
    const path = resolve(root, slash(id).split("?")[0]);
    const folder = /\/(packed|vendor)\/[^/]+$/.test(slash(path));
    if (!found && !folder && !path.endsWith(".woff2")) continue;
    const key = found?.name ?? path;
    if (parts.has(key) || without.has(key)) continue;
    const text = found ? packageText(found) : folder ? folderText(path) : fontText(path);
    if (text) parts.set(key, text);
    else without.add(key);
  }
  if (without.size)
    throw new Error(
      `in the app without a licence text (tools/app/notices.mjs):\n${[...without].join("\n")}`,
    );
  const line = "=".repeat(78);
  const whole = new Map([...parts.values()].map((part) => [part.title, part]));
  const inOrder = [...whole.values()].sort((a, b) => a.title.localeCompare(b.title, "en"));
  const sections = onceEach(inOrder).map(
    ({ title, source, text }) => `${line}\n${title}\n${source ? `${source}\n` : ""}\n${text}`,
  );
  return `Recall is built with the work of others. Their licences, one after another.\n\n${sections.join("\n\n").replaceAll("\r\n", "\n")}\n`;
}

/** For the build of a thread. @returns {import("vite").Plugin} */
export const threadNotices = () => ({
  name: "recall-thread-notices",
  generateBundle(_, bundle) {
    const { root } = this.environment.config;
    for (const id of idsOf(bundle)) threads.add(/^\0|^\//.test(id) ? id : resolve(root, id));
  },
});

/** For the page's build. @returns {import("vite").Plugin} */
export const appNotices = () => ({
  name: "recall-notices",
  apply: "build",
  generateBundle: {
    order: "post",
    handler(_, bundle) {
      const { root } = this.environment.config;
      const source = notices([...idsOf(bundle), ...threads], root);
      this.emitFile({ type: "asset", fileName: "licences.txt", source });
    },
  },
});
