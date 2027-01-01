// Parts and assets excluded from the app build (retired themes, unused screens, and entries in
// app-keeps.json). Any bundle that accidentally pulls one in fails the build in generateBundle.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, matchesGlob, relative, resolve } from "node:path";

/** Files of src replaced by an empty one. */
export const LEFT_MODULES = [
  "ReviewSettings.tsx",
  "components/StudyPlayground.tsx",
  "components/lazySound.ts",
  "screens/CardSheetScreen.tsx",
  "BooksPage.tsx",
  "themes/own.ts",
  "themes/oldParts.ts",
  "themes/oldThemes.ts",
];
/** Parts shared pages draw only for a look of Charcoal or Olive, which Night and Day do not offer. The
 *  website's copy keeps the files; only the build leaves them out. */
export const LEFT_LOOKS = [
  "components/CharcoalEmptyState.tsx",
  "components/CharcoalNewDeck.tsx",
  "components/CharcoalSlipcase.tsx",
  "components/OliveEmptyState.tsx",
  "themes/charcoal/CharcoalSurface.tsx",
  "themes/charcoal/CharcoalTheme.module.css",
  "themes/olive/OliveSurface.tsx",
  "themes/olive/OliveTheme.module.css",
  "themes/screens/ArchivalToday.tsx",
  "screens/LibraryScreen.tsx",
  "screens/TodayScreen.tsx",
  "screens/StudyScreen.tsx",
  "components/CourseTile.tsx",
  "components/Pager.tsx",
  "components/StateBar.tsx",
  "components/TodayPanel.tsx",
];
/** What only the Charcoal study card needs while that card stays excluded. */
export const CHARCOAL_CARD = [
  "components/CharcoalStudyCard.tsx",
  "themes/tokens-charcoal.module.css",
];
/** Pictures, from src/assets. */
export const LEFT_PICTURES = [
  "backdrops/derived/*",
  "settings/look-{books,charcoal,olive,wine}-*",
  "settings/theme-{books,charcoal,olive,wine}.webp",
  "settings/look-day-sea.webp",
  "grounds/astrolabe-seal.webp",
  "grounds/day-roses{,-phone}.*",
  "themes/{,phone/}bg-{charcoal-bookcloth-lit,olive-linen-sunlit}.*",
  "themes/bg-day-study-calm.webp",
  "themes/{,phone/}{charcoal-stairs,day-terrace,wine-ruin}{,-panel}.*",
  "themes/night-terrace.webp",
  "themes/ornament-{astrolabe-seal-gold,olive-sprig,owl-bookplate-gold,quill-inkwell,quill-inkwell-gold}.webp",
  "themes/phone/land-{day,night}-1080.webp",
  "themes/surface-{ivory-paper,wine-bookcloth}.webp",
  "themes/wine-damask.webp",
];

/** Size limits of the built folder in MB (1,000,000 bytes), without pictures and overall. Every file a
 *  visitor's browser can load counts, unpacked; its .br and .gz copies and the studio's sample cards do
 *  not. The same number comes from adding up the files of the folder. */
export const LIMIT_MB = { rest: 5, all: 10 };
/** What each kind of file weighed when the limits were set, in MB: a build that is too heavy names
 *  the kinds that grew. After a wanted change under the limit, take the new figures from its log. */
const WEIGHED_MB = {
  js: 1.94,
  woff2: 1.37,
  bin: 0.79,
  css: 0.45,
  "pictures/grounds": 2.53,
  "pictures/books": 1.51,
  "pictures/emblems": 0.24,
  "pictures/themes": 0.26,
  "pictures/public": 0.14,
  "pictures/mentors": 0.15,
  "pictures/settings": 0.12,
  "pictures/rooms": 0.05,
  "pictures/other": 0.04,
};
const SAMPLES = "samples"; // the studio's own cards, not in the website
const PICTURE = /\.(webp|avif|png|jpe?g|svg)$/;

const slash = (path) => path.replaceAll("\\", "/");
const KEEPS = resolve(import.meta.dirname, "../../app-keeps.json");
/** Items excluded from the app bundle and their asset paths (app-keeps.json). */
export function removed(file = process.env.RECALL_APP_KEEPS ?? KEEPS) {
  const { removed: ids = [], files = [] } = existsSync(file)
    ? JSON.parse(readFileSync(file, "utf8"))
    : {};
  if (ids.length && !files.length) throw new Error(`${file} names no files`);
  return { ids, files };
}

const mb = (bytes) => (bytes / 1e6).toFixed(2);
/** A picture's kind is its folder in src/assets or made/, any other file's its ending. */
function kindOf({ fileName, originalFileNames: [from = ""] = [] }) {
  if (!PICTURE.test(fileName)) return fileName.split(".").pop();
  return `pictures/${slash(from).match(/\/(?:assets|made)\/([^/]+)\//)?.[1] ?? "other"}`;
}
/** What the files weigh together, as a line of text, and whether that is too much. */
function weigh(files) {
  const kinds = {};
  let rest = 0;
  let all = 0;
  for (const { kind, bytes } of files) {
    kinds[kind] = (kinds[kind] ?? 0) + bytes;
    all += bytes;
    if (!kind.startsWith("pictures/")) rest += bytes;
  }
  const sorted = Object.entries(kinds).sort((a, b) => b[1] - a[1]);
  const grew = sorted
    .map(([kind, bytes]) => [kind, bytes - (WEIGHED_MB[kind] ?? 0) * 1e6])
    .filter(([, more]) => more >= 10_000)
    .sort((a, b) => b[1] - a[1]);
  return {
    heavy: all > LIMIT_MB.all * 1e6 || rest > LIMIT_MB.rest * 1e6,
    total: `${mb(all)} MB of ${LIMIT_MB.all}, ${mb(rest)} of ${LIMIT_MB.rest} without pictures`,
    grew: grew.map(([kind, more]) => `${kind} +${mb(more)}`).join(", ") || "nothing by much",
    kinds: sorted.map(([kind, bytes]) => `${kind} ${mb(bytes)}`).join(", "),
  };
}
/** Every file of a finished build that a visitor's browser can load. */
const built = (dir, kinds) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !/\.(br|gz)$/.test(entry.name))
    .map(({ parentPath, name }) => {
      const path = resolve(parentPath, name);
      const kind = PICTURE.test(name) ? "pictures/public" : name.split(".").pop();
      return { kind: kinds.get(slash(relative(dir, path))) ?? kind, bytes: statSync(path).size };
    })
    .filter(({ kind }) => kind !== SAMPLES);

/** A file's place in the design's src folder, or in a folder that lies over it. */
const place = (path) => slash(path).match(/\/(?:src|left-out)\/((?!.*\/src\/).+)$/)?.[1];
const EMPTY = "\0recall-left-out";
const NO_STYLES = "\0recall-no-styles";
const NO_PICTURE = "\0recall-no-picture";
const GLOB = /(import\.meta\.glob(?:<[^>(]*>)?\(\s*)(\[[^\]]*\]|"[^"]*")/g;

/** The old themes' own parts: what oldParts.ts brings in. The website's copy does not have it. */
function oldParts() {
  const path = resolve(import.meta.dirname, "../../src/themes/oldParts.ts");
  if (!existsSync(path)) return [];
  const parts = readFileSync(path, "utf8").matchAll(/from "(\.{1,2}\/[^"]+\.tsx)"/g);
  return [...parts].map(([, from]) => place(resolve(dirname(path), from)));
}

/** The stylesheet without the declarations that name a picture `gone` says yes to. */
export function withoutPictures(css, gone) {
  let kept = "";
  let from = 0;
  // comments, texts and brackets whole; else one sign at a time
  for (const { 0: sign, index } of css.matchAll(
    /\/\*[\s\S]*?\*\/|"[^"]*"|'[^']*'|\((?:"[^"]*"|\((?:"[^"]*"|\([^()]*\)|[^()"])*\)|[^()"])*\)|[;{}]/g,
  )) {
    if (!/^[;{}]$/.test(sign)) continue;
    const line = css.slice(from, index);
    const left =
      sign !== "{" && [...line.matchAll(/url\(\s*["']?([^"')]+)/g)].some(([, url]) => gone(url));
    kept += left ? (sign === "}" ? sign : "") : line + sign;
    from = index + 1;
  }
  return kept + css.slice(from);
}

const picturesOf = ({ files }) => [
  ...LEFT_PICTURES,
  ...files.map((file) => file.replace(/^assets\//, "")),
];
const leaves = (path, pictures) => {
  const asset = path?.match(/^assets\/(.+)$/)?.[1];
  return Boolean(asset) && pictures.some((glob) => matchesGlob(asset, glob));
};
/** For the website's check of its copy: this file is missing there on purpose. */
export const isLeftOut = (path) =>
  LEFT_MODULES.includes(place(path)) || leaves(place(path), picturesOf(removed()));

/** @returns {import("vite").Plugin} */
export function leaveOut(given = removed()) {
  const pictures = picturesOf(given);
  const isLeft = (path) => leaves(path, pictures);
  const modules = [
    ...LEFT_MODULES,
    ...LEFT_LOOKS,
    ...(given.ids.includes("card:charcoal") ? CHARCOAL_CARD : []),
  ];
  const kinds = new Map(); // what each file of the build is
  let folder = "";
  return {
    name: "recall-leave-out",
    enforce: "pre",
    resolveId(source, importer) {
      if (!importer || !/^\.{1,2}\//.test(source)) return null;
      const wanted = place(resolve(dirname(importer.split("?")[0]), source.split("?")[0]));
      if (modules.includes(wanted)) return wanted.endsWith(".css") ? NO_STYLES : EMPTY;
      return isLeft(wanted) ? NO_PICTURE : null;
    },
    load(id) {
      if (id === NO_PICTURE) return 'export default "";';
      if (id === NO_STYLES) return "export default {};";
      if (id !== EMPTY) return null;
      return `const None = () => null; None.preload = async () => {}; export default None;
        export const SoundWorkspace = None, OWN = {}, OLD_PARTS = {}, OLD_THEMES = {};`;
    },
    transform(code, id) {
      const [file, query] = id.split("?");
      const here = place(file);
      if (!here || query) return null;
      if (here === "removed.ts") {
        const empty = "REMOVED: readonly string[] = []";
        if (!code.includes(empty)) throw new Error("removed.ts has no empty REMOVED list");
        return { code: code.replace(empty, `REMOVED = ${JSON.stringify(given.ids)}`), map: null };
      }
      if (here.endsWith(".css")) {
        const next = withoutPictures(code, (url) => isLeft(place(resolve(dirname(file), url))));
        return next === code ? null : { code: next, map: null };
      }
      if (!code.includes("import.meta.glob")) return null;
      const root = file.slice(0, -here.length);
      const next = code.replace(GLOB, (_, call, list) => {
        const wanted = list.startsWith("[") ? list.slice(1, -1).replace(/,\s*$/, "") : list;
        const not = pictures.map((glob) => {
          const path = slash(relative(dirname(file), `${root}assets/${glob}`));
          return JSON.stringify(`!${path.startsWith(".") ? path : `./${path}`}`);
        });
        return `${call}[${[wanted, ...not].join(", ")}]`;
      });
      return next === code ? null : { code: next, map: null };
    },
    // last, when the spell checker's thread has put its files in
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        const unwanted = new Set([...modules, ...oldParts()]);
        const wrong = new Set();
        const { root } = this.environment.config;
        for (const item of Object.values(bundle)) {
          kinds.set(item.fileName, item.name === SAMPLES ? SAMPLES : kindOf(item));
          if (item.name === SAMPLES) continue;
          if (item.type === "chunk") {
            for (const id of Object.keys(item.modules)) {
              const from = place(id.split("?")[0]);
              // the website has empty files of these names in left-out/
              if (unwanted.has(from) && !slash(id).includes("/left-out/")) wrong.add(from);
            }
            continue;
          }
          for (const name of item.originalFileNames ?? []) {
            const from = place(resolve(root, name));
            if (isLeft(from)) wrong.add(from);
          }
        }
        if (wrong.size)
          this.error(`the app must not carry (tools/app/ships.mjs):\n${[...wrong].join("\n")}`);
      },
    },
    writeBundle({ dir }) {
      folder = dir;
    },
    // after every other step has put its files into the folder
    closeBundle: {
      order: "post",
      handler() {
        if (!folder) return; // the build failed before
        const { heavy, total, grew, kinds: now } = weigh(built(folder, kinds));
        if (heavy && !process.env.RECALL_ORIGINALS)
          this.error(`too heavy: ${total}\ngrew since the limits were set: ${grew}\nnow: ${now}`);
        console.log(`${total}\n${now}`);
      },
    },
  };
}
