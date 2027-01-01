import { isKept } from "../removed.ts";
import { STUDY_BACKGROUNDS, STUDY_RATINGS } from "../studyChoices.ts";
import { CARD_STYLES } from "./cardStyles.ts";
import { ROOMS } from "./rooms.ts";
import { isTheme, LOOK_NAMES, THEMES } from "./themes.ts";

/** keep: the page wears the theme it is in, when that is one of the painted ones. */
export type Layout = { id: string; label: string; skin: string; look?: string; keep?: boolean };
const books = { id: "books", label: "Painted Books", skin: "books" };
const charcoal = { id: "bookcloth", label: "Charcoal", skin: "charcoal", look: "bookcloth" };
const olive = { id: "cotton", label: "Olive", skin: "olive", look: "cotton" };
const painted = { id: "painted", label: "Painted", skin: "day" };
/** Only what a theme of this build can draw: the app has no old themes. */
const drawable = <Item extends { skin: string }>(items: Item[]) =>
  items.filter(({ skin }) => isTheme(skin));
const shells = drawable([books, painted, charcoal, olive]);

// Each shared layout has a native fallback for designs that lack its art or CSS tokens.
function layouts(page: string) {
  const choices = new Map<string, Layout>(drawable([books]).map((one) => [one.id, one]));
  for (const [skin, theme] of Object.entries(THEMES)) {
    for (const look of theme.looks[page]) {
      if (!choices.has(look)) choices.set(look, { id: look, label: LOOK_NAMES[look], skin, look });
    }
  }
  return [...choices.values()];
}

const libraryView = (look: string): Layout => ({
  id: look,
  label: LOOK_NAMES[look],
  skin: "night",
  look,
});

export const screens: Record<string, Layout[]> = {
  welcome: drawable<Layout>([
    { id: "bay", label: "Arch by the sea", skin: "day" },
    books,
    { id: "pair", label: "Card beside", skin: "day", keep: true },
    ...Object.entries(THEMES)
      .filter(([, t]) => t.welcome !== "pair")
      .map(([skin, t]) => ({
        id: t.welcome,
        label: t.welcome[0].toUpperCase() + t.welcome.slice(1),
        skin,
      })),
    { id: "ruin", label: "Ruin", skin: "wine" },
    { id: "shelf", label: "Bookshelf", skin: "day" },
    { id: "curiosity", label: "Curiosity cards", skin: "night", keep: true },
    charcoal,
    olive,
  ]),
  today: layouts("today"),
  library: drawable([...["list", "cotton"].map(libraryView), books]),
  deck: shells,
  editor: layouts("editor"),
  study: layouts("study"),
  topic: shells,
  stats: shells,
  account: shells,
};
export const summaryChoices = shells;
export const headerChoices = [
  ...shells,
  { id: "pill", label: "Island" },
  { id: "island", label: "Rounded island" },
];

export const slotLabels = {
  room: "Room",
  header: "Header",
  welcome: "Welcome page",
  front: "Front page on a phone",
  today: "Dashboard layout",
  library: "Library layout",
  deck: "Opened deck",
  topic: "Topics and cards",
  editor: "Card editor",
  study: "Study layout",
  background: "Study background",
  face: "Study card",
  ratings: "Rating buttons",
  summary: "Session summary",
  stats: "Progress",
  account: "Account layout",
};

export type Slot = keyof typeof slotLabels;
export type Choices = Partial<Record<Slot, string>>;

export const layoutOptions: Record<Slot, { id: string; label: string }[]> = {
  welcome: screens.welcome,
  today: screens.today,
  library: screens.library,
  deck: screens.deck,
  topic: screens.topic,
  editor: screens.editor,
  study: screens.study,
  stats: screens.stats,
  account: screens.account,
  room: ROOMS,
  header: headerChoices,
  front: [{ id: "long", label: "One long page" }],
  background: [...STUDY_BACKGROUNDS],
  ratings: [...STUDY_RATINGS],
  face: [
    { id: "books", label: "Painted Books" },
    { id: "charcoal", label: "Charcoal" },
    { id: "olive", label: "Olive cotton" },
    { id: "night", label: "Night paper" },
    { id: "wine", label: "Wine gilt" },
    { id: "cloth", label: "Cloth back" },
    { id: "ivory", label: "Ivory cotton" },
    ...CARD_STYLES.filter(({ id }) => id !== "olive").map(({ id, name }) => ({
      id,
      label: id === "framed" ? "Day framed" : name,
    })),
  ].filter(({ id }) => isKept("card", id)),
  summary: summaryChoices,
};

export function validOption(slot: Slot, value: unknown): value is string {
  return Object.hasOwn(layoutOptions, slot) && layoutOptions[slot].some(({ id }) => id === value);
}

export function slotForView(view: string, signedIn: boolean): Slot | undefined {
  switch (view) {
    case "today":
      return signedIn ? "today" : "welcome";
    case "library":
      return "library";
    case "course":
      return "deck";
    case "topic":
    case "topics":
      return "topic";
    case "add":
      return "editor";
    case "study":
      return "study";
    case "stats":
      return "stats";
    case "profile":
    case "security":
      return "account";
    default:
      return undefined;
  }
}
