// Built-in themes: each defines layout defaults across views (`welcome` = guest landing page).
// a page can wear another of the looks the theme allows: #/recall?design=night&study=plain.
import { isKept } from "../removed.ts";
import { OLD_THEMES } from "./oldThemes.ts";
import { projectFile } from "./projectThemes.ts";
export type ThemeDefinition = {
  name: string;
  scheme: "dark" | "light";
  welcome: string;
  looks: Record<string, string[]>;
};

/** A theme without the study pages that are left out of the app (removed.ts). */
function offered(id: "night" | "day"): ThemeDefinition {
  const theme = projectFile.themes[id] as ThemeDefinition;
  const study = theme.looks.study.filter((look) => isKept("template", `${id}-${look}`));
  return study.length === theme.looks.study.length
    ? theme
    : { ...theme, looks: { ...theme.looks, study } };
}

export const THEMES: Record<string, ThemeDefinition> = {
  night: offered("night"),
  day: offered("day"),
  ...OLD_THEMES,
};

export const LOOK_NAMES: Record<string, string> = {
  bookcloth: "Bookcloth",
  cotton: "Cotton paper",
  slipcases: "Slipcases",
  arcade: "Arcade",
  shelf: "Books",
  harbour: "Harbour",
  arches: "Arches",
  panel: "Panel",
  bay: "Arch by the sea",
  fanned: "Loose decks",
  tidy: "Tidy decks",
  list: "List",
  temples: "Temples",
  plain: "Plain",
  gilt: "Gilt edge",
  olive: "Olive branch",
  temple: "Temple",
};

// which page's look an address shows
export const PAGE_OF: Record<string, string> = {
  today: "today",
  library: "library",
  course: "library",
  topics: "library",
  topic: "library",
  study: "study",
  "study-ask": "study", // before its cards (screens/StudyAsk.tsx)
  add: "editor",
  stats: "stats", // the same in every theme: no looks to choose from
};
export const PAGE_NAMES: Record<string, string> = {
  today: "Home",
  library: "Library",
  study: "Study",
  editor: "New card",
};

export const isTheme = (id?: string | null): id is string => Object.hasOwn(THEMES, id ?? "");

export const DESIGNS = Object.entries(THEMES).map(([value, { name }]) => ({ value, label: name }));

// Existing links and mixed layouts can still resolve every registered theme.
export const isActiveTheme = (id: unknown): id is "night" | "day" => id === "night" || id === "day";
/** What opens where an old theme was chosen: Day for the light one. */
const STANDS_IN: Record<string, "night" | "day"> = {
  books: "night",
  charcoal: "night",
  olive: "night",
  wine: "day",
};
/** The theme a kept choice opens now; undefined for a word that never was one. */
export const activeTheme = (id: unknown): "night" | "day" | undefined => {
  if (isActiveTheme(id)) return id;
  return typeof id === "string" && Object.hasOwn(STANDS_IN, id) ? STANDS_IN[id] : undefined;
};
export const REVIEW_DESIGNS = DESIGNS.filter(({ value }) => isActiveTheme(value));

/** The look a page wears: the address's when the theme allows it, else the one the learner
 *  chose (`chosen`, from the profile), else the theme's own. */
export function lookOf(
  theme: string,
  page: string,
  looks: Record<string, string | undefined> = {},
  chosen: Record<string, string | undefined> = {},
): string | undefined {
  const allowed = THEMES[theme]?.looks[page];
  return [looks[page], chosen[page]].find((id) => id && allowed?.includes(id)) ?? allowed?.[0];
}
