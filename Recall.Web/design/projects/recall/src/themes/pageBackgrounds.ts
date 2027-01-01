// What a learner can put behind a page: a painting or a plain wall, with cut-outs on top of it.
// Each page of a theme keeps its own. It is written as one word: "plaster+lemon+steps".
// Names only, no pictures: PageGround.module.css has those.
import { recall, remember } from "../persist.ts";
import { isKept } from "../removed.ts";
import { definition } from "./projectThemes.ts";
import { PAGE_OF } from "./themes.ts";

export type Ground = { value: string; label: string };
/** Where a cut-out goes: each place holds one. */
export type Cut = Ground & { at: "left" | "right" | "foot" };
export type GroundSet = {
  /** the wall an add-on gets when none is chosen, or when its wall has left the app */
  behind: string;
  paintings: Ground[];
  walls: Ground[];
  cuts: Cut[];
};

const ALMOND: Cut = { value: "almond", label: "Almond", at: "left" };
const OLIVE_LEFT: Cut = { value: "olive-left", label: "Olive, left", at: "left" };
const LEMON: Cut = { value: "lemon", label: "Lemon", at: "right" };
const OLIVE_RIGHT: Cut = { value: "olive-right", label: "Olive, right", at: "right" };
const STEPS: Cut = { value: "steps", label: "Steps", at: "foot" };
const TEMPLES: Cut = { value: "temples", label: "Temples", at: "foot" };
const VALLEY: Cut = { value: "valley", label: "Valley", at: "foot" };
const COAST: Cut = { value: "coast", label: "Olive Coast", at: "foot" };

const kept = ({ value }: Ground) => isKept("ground", value);
const keptCut = ({ value }: Cut) => isKept("cut", value);

export const GROUNDS: Record<string, GroundSet> = {
  night: {
    behind: "night-wall",
    paintings: [
      { value: "colonnade", label: "Colonnade" },
      { value: "gouache-harbour", label: "Harbour" },
      { value: "nocturne", label: "Nocturne" },
      { value: "oil-terrace", label: "Olive Terrace" },
      { value: "pomegranate", label: "Pomegranate" },
      { value: "olive-stairs", label: "Olive Stairs" },
    ].filter(kept),
    walls: [
      { value: "night-wall", label: "Night Wall" },
      { value: "plaster-arch", label: "Amber Arch" },
      { value: "plaster", label: "Plaster" },
      { value: "travertine", label: "Travertine" },
      { value: "stone-steps", label: "Stone Steps" },
    ].filter(kept),
    cuts: [ALMOND, OLIVE_LEFT, LEMON, OLIVE_RIGHT, STEPS, TEMPLES, VALLEY].filter(keptCut),
  },
  day: {
    behind: "day-paper",
    paintings: [
      { value: "day-harbour", label: "Harbour" },
      { value: "day-terrace", label: "Terrace" },
      { value: "day-acropolis", label: "Acropolis" },
      { value: "day-delphi", label: "Delphi" },
      { value: "day-theatre", label: "Theatre" },
      { value: "day-portico", label: "Portico" },
    ].filter(kept),
    walls: [
      { value: "day-leaves", label: "Olive Shade" },
      { value: "day-arch", label: "Red Arch" },
      { value: "day-paper", label: "Paper" },
    ].filter(kept),
    cuts: [ALMOND, OLIVE_LEFT, LEMON, OLIVE_RIGHT, TEMPLES, VALLEY, COAST].filter(keptCut),
  },
};

export const GROUND_PAGES = {
  front: "Front page",
  today: "Home",
  library: "Library",
  study: "Study",
  stats: "Stats",
  editor: "New card",
  account: "Account",
};
export type GroundPage = keyof typeof GROUND_PAGES;

export function groundPage(view: string, signedIn: boolean): GroundPage {
  if (!signedIn && view === "today") return "front";
  const page = PAGE_OF[view] ?? "";
  return page in GROUND_PAGES ? (page as GroundPage) : "account";
}

/** What a page shows before anything is chosen for it. worn: the same thing in the words of the
 *  lists above; label: a picture made for that page alone. */
type Usual = { worn: string; label?: undefined } | { worn?: undefined; label: string };
const originalFor = (design: string, page: GroundPage): Usual | undefined =>
  definition(design)?.backgrounds[page];

// the page that speaks for its group: "Make default for everyone" writes the same to all of them
const MAIN = {
  front: "welcome",
  today: "dashboard",
  library: "library",
  study: "study",
  stats: "stats",
  editor: "new-card",
  account: "profile",
} as const;
/** The background everyone gets in place of the theme's original, when the project has set one. */
export function sharedGround(design: string, page: GroundPage): string | undefined {
  const theme = definition(design) as
    | { theme: { background?: string }; pages: Record<string, { background?: string }> }
    | undefined;
  const value = theme?.pages[MAIN[page]]?.background ?? theme?.theme.background;
  const id = value?.startsWith("ground:") ? value.slice(7) : undefined;
  return isGround(design, id) ? id : undefined;
}
/** The original in the words of the lists, or the name of the picture made for that page. */
export const originalWorn = (design: string, page: GroundPage) => originalFor(design, page)?.worn;
export const originalLabel = (design: string, page: GroundPage) =>
  groundLabel(design, originalWorn(design, page)) ?? originalFor(design, page)?.label;

function usualFor(design: string, page: GroundPage): Usual | undefined {
  const worn = sharedGround(design, page);
  return worn ? { worn } : originalFor(design, page);
}
export const usualWorn = (design: string, page: GroundPage) => usualFor(design, page)?.worn;
/** The name of a page's own background where the lists do not have it: a picture of its own, or
 *  several put together. One that is simply in a list has none, and is marked there. */
export function usualLabel(design: string, page: GroundPage): string | undefined {
  const usual = usualFor(design, page);
  if (!usual) return "Usual";
  return usual.label ?? (usual.worn?.includes("+") ? groundLabel(design, usual.worn) : undefined);
}

export type Parts = { base: string; cuts: string[] };

/** The painting or wall and its cut-outs; undefined when the theme does not have them. */
export function groundParts(design: string, value: unknown): Parts | undefined {
  const set = GROUNDS[design];
  if (!set || typeof value !== "string") return undefined;
  const [base, ...cuts] = value.split("+");
  const known = [...set.paintings, ...set.walls].some((ground) => ground.value === base);
  const places = cuts.map((cut) => set.cuts.find((one) => one.value === cut)?.at);
  return known && places.every(Boolean) && new Set(places).size === places.length
    ? { base, cuts }
    : undefined;
}
export const isGround = (design: string, value: unknown): value is string =>
  Boolean(groundParts(design, value));
/** A night painting: the page in front of it wears its dark colours. */
export const isNightGround = (value?: string | null): boolean => isGround("night", value);

const isPainting = (design: string, base: string) =>
  GROUNDS[design].paintings.some(({ value }) => value === base);
const cutOf = (design: string, id: string) => GROUNDS[design].cuts.find((cut) => cut.value === id);

/** Another painting or wall; the cut-outs stay on it. A painting has a foot of its own. */
export function wearBase(design: string, value: string | undefined, base: string): string {
  if (base === "default") return base;
  const cuts = groundParts(design, value)?.cuts ?? [];
  const kept = isPainting(design, base)
    ? cuts.filter((cut) => cutOf(design, cut)?.at !== "foot")
    : cuts;
  return [base, ...kept].join("+");
}

/** A cut-out put on or taken off. Its place holds one; without a wall it gets the theme's calm one. */
export function toggleCut(design: string, value: string | undefined, id: string): string {
  const cut = cutOf(design, id);
  const wall = GROUNDS[design].behind;
  const { base, cuts } = groundParts(design, value) ?? { base: wall, cuts: [] };
  if (cuts.includes(id)) return [base, ...cuts.filter((one) => one !== id)].join("+");
  const rest = cuts.filter((one) => cutOf(design, one)?.at !== cut?.at);
  return [cut?.at === "foot" && isPainting(design, base) ? wall : base, ...rest, id].join("+");
}

export function groundLabel(design: string, value: unknown): string | undefined {
  const parts = groundParts(design, value);
  if (!parts) return undefined;
  const { paintings, walls, cuts } = GROUNDS[design];
  const all = [...paintings, ...walls, ...cuts];
  return [parts.base, ...parts.cuts]
    .map((id) => all.find((one) => one.value === id)?.label)
    .join(" + ");
}

// what the first lists called a wall with its cut-outs
const OLD: Record<string, string> = {
  "night-temples": "night-wall+temples",
  "night-valley": "night-wall+valley",
  "wall-lemon": "plaster+lemon+steps",
  "wall-lemon-almond": "stone-steps+almond+lemon",
  "wall-pomegranate": "pomegranate",
  "wall-olive-stairs": "olive-stairs",
  "wall-travertine": "travertine+olive-left+olive-right+steps",
  "wall-nocturne": "nocturne",
  "day-temples": "day-leaves+temples",
  "day-valley": "day-leaves+valley",
  "day-lemon": "day-leaves+lemon",
  "day-lemon-almond": "day-leaves+almond+lemon",
  "day-olives": "day-leaves+olive-left+olive-right",
  "day-coast": "day-leaves+coast",
};

/** A kept choice with what is still in the app: add-ons whose wall is gone stand on the calm one, an
 *  add-on that is gone leaves its wall. Nothing left of it is no choice. */
export function groundLeft(design: string, value?: string): string | undefined {
  const set = GROUNDS[design];
  if (!set || typeof value !== "string" || groundParts(design, value)) return value;
  const [base, ...cuts] = value.split("+");
  const there = cuts.filter((id) => isKept("cut", id));
  if (isKept("ground", base)) return [base, ...there].join("+");
  return there.length ? [set.behind, ...there].join("+") : undefined;
}

export type KeptGrounds = Record<string, Partial<Record<GroundPage, string>> | undefined>;

const KEY = "page-bg";
export function keptGrounds(): KeptGrounds {
  const kept = recall<KeptGrounds>(KEY);
  return kept && typeof kept === "object" ? kept : {};
}

/** What was chosen for a page; undefined is its usual look. Before each page had its own, one Night
 *  painting stood behind all of them ("night-bg"): it holds until a page is chosen for. */
export function groundOf(
  design: string,
  page: GroundPage,
  kept = keptGrounds(),
  link?: string,
): string | undefined {
  const old = design === "night" ? recall<string>("night-bg") : undefined;
  const own = kept[design]?.[page] ?? old;
  const linked = groundLeft(design, link);
  const wanted = isGround(design, linked) ? linked : groundLeft(design, OLD[own ?? ""] ?? own);
  return isGround(design, wanted) ? wanted : undefined;
}

/** Kept in this browser; an empty value takes the choice back. */
export function keepGround(design: string, page: GroundPage, value: string): KeptGrounds {
  const kept = keptGrounds();
  const next = { ...kept, [design]: { ...kept[design], [page]: value || undefined } };
  if (remember(KEY, next) && typeof window.dispatchEvent === "function")
    window.dispatchEvent(new Event("recall-page-background"));
  return next;
}

// the ones a learner took out of the list, for each theme
const OFF = "page-bg-off";
export function groundsOff(design: string): string[] {
  const off = recall<Record<string, string[]>>(OFF)?.[design];
  return Array.isArray(off) ? off : [];
}
export function toggleGroundOff(design: string, id: string): string[] {
  const off = groundsOff(design);
  const next = off.includes(id) ? off.filter((one) => one !== id) : [...off, id];
  remember(OFF, { ...recall<Record<string, string[]>>(OFF), [design]: next });
  return next;
}
