import { inPlace, isKept } from "./removed.ts";

// Monochrome course emblems (assets/emblems) tinted via currentColor. Each course stores only the
// emblem id, falling back to a stable default derived from the course id.
const files = (glob: Record<string, string>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(glob).map(([path, src]) => [path.split("/").pop()?.replace(".webp", ""), src]),
  );

// outside Vite (node tests of the card document) there are no files, only the ids; Vite
// rewrites only the glob calls, so detect it by import.meta.env, which only Vite defines
const vite = Boolean(import.meta.env);
const EMBLEMS = files(
  vite
    ? import.meta.glob<string>("./assets/emblems/*.webp", { eager: true, import: "default" })
    : {},
);
/** The emblem's file: the small cut for marks, the large one for headers and zoomed pages. */
export const emblemSrc = (id: string, large = false): string | undefined =>
  EMBLEMS[`${id}-${large ? 480 : 160}`];
const drawn = (id: string) => isKept("icon", id) && (!vite || Boolean(emblemSrc(id)));

// [group label, {id: name}]; ids are stored with courses, so they never change
const GROUPS: [string, Record<string, string>][] = [
  [
    "Knowledge",
    {
      "owl-face": "Owl face",
      "owl-portrait": "Owl",
      "open-book": "Open book",
      quill: "Feather quill",
      scroll: "Scroll",
      tablet: "Wax tablet",
      lamp: "Oil lamp",
      key: "Key",
      hourglass: "Hourglass",
    },
  ],
  [
    "Mathematics",
    {
      "drawing-compass": "Drawing compass",
      algebra: "Algebra",
      pi: "Pi",
      pythagoras: "Pythagoras",
      vectors: "Vectors",
      "saddle-surface": "Saddle surface",
    },
  ],
  [
    "Computing",
    {
      "code-brackets": "Cipher wheel",
      database: "Scroll archive",
      "neural-network": "Neural network",
      "robot-head": "Automaton",
      microchip: "Abacus",
      padlock: "Padlock",
    },
  ],
  [
    "Science",
    {
      "atom-silver": "Atom",
      flask: "Chemistry flask",
      "molecule-silver": "Molecule",
      molecule: "Crystals",
      microscope: "Study lens",
      saturn: "Ringed planet",
      atom: "Trebuchet",
      sundial: "Sundial",
    },
  ],
  [
    "Life and health",
    {
      brain: "Brain",
      heart: "Heart",
      "stethoscope-corrected": "Stethoscope",
      tooth: "Tooth",
      "dna-silver": "DNA",
      dna: "Anatomy",
      stethoscope: "Mortar and pestle",
      leaf: "Oak leaf",
      butterfly: "Butterfly",
    },
  ],
  [
    "Humanities and arts",
    {
      globe: "Globe",
      scales: "Balance scales",
      "language-cards": "Hieroglyphs",
      "music-note-silver": "Music notes",
      "music-note": "Wooden lyre",
      violin: "Violin",
      "paint-palette": "Paintbrush",
      "greek-temple": "Greek temple",
      column: "Column",
      amphora: "Amphora",
      wreath: "Laurel wreath",
    },
  ],
  [
    "Journeys",
    {
      "navigation-compass": "Wind rose",
      ship: "Sailing ship",
      mountain: "Mountain",
      lyre: "Harp",
      cup: "Warm cup",
    },
  ],
  [
    "Orchard",
    {
      "olive-branch": "Olive branch",
      pear: "Pear",
      pomegranate: "Pomegranate",
      "fruit-fig": "Fig",
      "fruit-grapes": "Grapes",
      "fruit-quince": "Quince",
      "fruit-apricot": "Apricot",
      "fruit-apple": "Apple",
      "fruit-lemon": "Lemon",
    },
  ],
];

export const ICON_GROUPS = GROUPS.map(([label, icons]) => ({
  label,
  icons: Object.entries(icons)
    .filter(([id]) => drawn(id))
    .map(([id, name]) => ({ id, name })),
})).filter((group) => group.icons.length);

const BY_ID = new Map(
  ICON_GROUPS.flatMap((group) =>
    group.icons.map((icon) => [icon.id, { ...icon, group: group.label }]),
  ),
);

// Retired choices take their nearest emblem when read, older imported decks included; nothing
// stored is rewritten.
const RETIRED_ICONS = new Map([
  ["matrix", "algebra"],
  ["matrix-silver", "algebra"],
  ["algebra-silver", "algebra"],
  ["vectors-silver", "vectors"],
  ["pi-silver", "pi"],
  ["neural-network-silver", "neural-network"],
]);

/** The current icon for an id, or null (no icon, or an unknown choice). */
export const courseIcon = (id: string | null | undefined) =>
  id ? (BY_ID.get(RETIRED_ICONS.get(id) ?? id) ?? null) : null;

/** What a steady choice is made from: usually a course's id. */
type Seed = number | string | null | undefined;

const hashSeed = (seed: Seed) => {
  const s = String(seed ?? 0);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
};

const FALLBACK_ICON_IDS = inPlace("icon", [
  "open-book",
  "drawing-compass",
  "algebra",
  "database",
  "code-brackets",
  "atom",
  "flask",
  "microscope",
  "brain",
  "globe",
  "scales",
  "quill",
  "scroll",
  "sundial",
  "lamp",
  "lyre",
  "navigation-compass",
  "vectors",
  "leaf",
  "owl-face",
]).filter(drawn);

/** A steady emblem for a course that has no custom icon set. */
export const defaultCourseIcon = (seed: Seed) => {
  if (!FALLBACK_ICON_IDS.length) return null;
  const id = FALLBACK_ICON_IDS[hashSeed(seed) % FALLBACK_ICON_IDS.length];
  return courseIcon(id);
};
