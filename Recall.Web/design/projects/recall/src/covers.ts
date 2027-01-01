// Painted book-cover scene and matching cloth color (`course.cover`), falling back to icon then id.
import { courseIcon, defaultCourseIcon } from "./courseIcons.ts";
import { inPlace, isKept } from "./removed.ts";

type Id = number | string;
/** What a course's painting is chosen from. */
interface Covered {
  id: Id;
  cover?: string | null;
  icon?: string | null;
  copiedFromId?: Id | null;
  ownerId?: Id | null;
  visibility?: string;
}

const vite = Boolean(import.meta.env);
const files: Record<string, string> = vite
  ? import.meta.glob<string>("./assets/books/cover-*-{240,480,960}.webp", {
      eager: true,
      import: "default",
    })
  : {};

// the first ones are given first: neighbours differ in colour
export const SCENES = inPlace("painting", [
  "village",
  "lavender",
  "bridge",
  "vineyard",
  "mountain",
  "harbour",
  "observatory",
  "garden",
  "cloister",
  "lighthouse",
  "hilltop",
  "grove",
  "aqueduct",
  "library",
  "theatre",
  "ruin",
]);
/** Every painting there is. The ones about one subject are only ever chosen, never given. */
export const PAINTINGS = [
  ...new Set([...SCENES, ...["cosmos", "galaxy"].filter((id) => isKept("painting", id))]),
];

const isScene = (scene: string | null | undefined): scene is string =>
  scene != null && PAINTINGS.includes(scene);

export const SCENE_NAMES: Record<string, string> = {
  ruin: "Ruined temple",
  grove: "Olive grove",
  hilltop: "Hilltop temple",
  harbour: "Harbour",
  aqueduct: "Aqueduct",
  observatory: "Observatory",
  library: "Library",
  garden: "Garden",
  lighthouse: "Lighthouse",
  theatre: "Theatre",
  bridge: "Stone bridge",
  vineyard: "Vineyard",
  village: "Village by the sea",
  lavender: "Lavender",
  mountain: "Mountain lake",
  cloister: "Cloister",
  cosmos: "Terrace at dusk",
  galaxy: "Observatory",
};

const BY_ICON: Record<string, string> = {
  "code-brackets": "bridge",
  "open-book": "library",
  scroll: "cloister",
  quill: "library",
  database: "library",
  "greek-temple": "hilltop",
  column: "hilltop",
  "olive-branch": "grove",
  leaf: "vineyard",
  butterfly: "lavender",
  microscope: "garden",
  dna: "garden",
  saturn: "observatory",
  atom: "observatory",
  algebra: "observatory",
  pi: "theatre",
  "drawing-compass": "aqueduct",
  "neural-network": "mountain",
  microchip: "lighthouse",
  globe: "village",
  "navigation-compass": "harbour",
  "language-cards": "harbour",
  flask: "lighthouse",
  molecule: "lighthouse",
  lamp: "library",
  lyre: "theatre",
  "music-note": "theatre",
};

const hash = (text: Id) => {
  let h = 7;
  for (const c of String(text)) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
};
const spread = (text: Id) => SCENES[hash(text) % SCENES.length];

// courses made one after the other never get the same painting
const byId = (id: Id) =>
  typeof id === "number" && Number.isInteger(id)
    ? SCENES[(id * 7 + Math.floor(id / 10) + 3) % SCENES.length]
    : spread(id);

export function sceneFor(course: Covered): string {
  if (isScene(course.cover)) return course.cover;
  const seed = course.copiedFromId ?? course.id;
  const icon = courseIcon(course.icon) ?? defaultCourseIcon(seed);
  if (!course.icon) return byId(seed);
  const usual = BY_ICON[icon?.id.replace(/-silver$/, "") ?? ""];
  return isScene(usual) ? usual : spread(icon?.id ?? seed);
}

// people's seals keep the ten first cloths, so nobody's colour moves when paintings are added
const PEOPLE = inPlace("painting", [
  "ruin",
  "grove",
  "hilltop",
  "harbour",
  "aqueduct",
  "observatory",
  "library",
  "garden",
  "lighthouse",
  "theatre",
]);
export const personScene = (id: Id) =>
  PEOPLE[
    typeof id === "number" && Number.isInteger(id)
      ? (id * 7 + Math.floor(id / 10) + 3) % PEOPLE.length
      : hash(id) % PEOPLE.length
  ];

/** Gives every course without a cover one: its usual scene while no other course has that, else
 *  the scene seen least, first among its owner's courses. Public courses choose first. */
export function withCovers<C extends Covered>(courses: C[]): C[] {
  const all = new Map(SCENES.map((scene) => [scene, 0]));
  const own = new Map<string, number>();
  const count = (owner: Covered["ownerId"], scene: string) => {
    all.set(scene, (all.get(scene) ?? 0) + 1);
    own.set(`${owner}/${scene}`, (own.get(`${owner}/${scene}`) ?? 0) + 1);
  };
  const bare = courses.filter((c) => !isScene(c.cover));
  if (!bare.length) return courses;
  for (const c of courses) if (isScene(c.cover)) count(c.ownerId, c.cover);
  const given = new Map<Id, string>();
  for (const c of bare.toSorted(
    (a, b) => Number(b.visibility === "Public") - Number(a.visibility === "Public"),
  )) {
    const usual = sceneFor(c);
    // the ruin also stands large beside the lists of Night and Wine: it comes last
    const seen = (scene: string) =>
      (scene === "ruin" ? 0.5 : 0) +
      (own.get(`${c.ownerId}/${scene}`) ?? 0) * 100 +
      (all.get(scene) ?? 0);
    const cover = [usual, ...SCENES].reduce((best, s) => (seen(s) < seen(best) ? s : best));
    given.set(c.id, cover);
    count(c.ownerId, cover);
  }
  return courses.map((c) => (given.has(c.id) ? { ...c, cover: given.get(c.id) } : c));
}

export const coverSrc = (scene: string): string | undefined =>
  files[`./assets/books/cover-${scene}-480.webp`];
export const coverSrcSet = (scene: string) =>
  [240, 480, 960]
    .map((w) => `${files[`./assets/books/cover-${scene}-${w}.webp`]} ${w}w`)
    .join(", ");
