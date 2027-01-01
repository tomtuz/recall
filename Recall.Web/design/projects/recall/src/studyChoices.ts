import { isKept } from "./removed.ts";
import { CARD_STYLES } from "./themes/cardStyles.ts";
import { ROOMS } from "./themes/rooms.ts";
import { isTheme } from "./themes/themes.ts";

/** Charcoal's and Olive's own, only where those themes are. */
const drawable = <Item extends { id: string }>(items: readonly Item[]) =>
  items.filter(({ id }) => !["charcoal", "olive"].includes(id) || isTheme(id));

export const STUDY_BACKGROUNDS = drawable([
  { id: "plain", label: "Plain" },
  { id: "temples", label: "Temples" },
  { id: "night", label: "Night shore" },
  { id: "wine", label: "Wine desk" },
  { id: "charcoal", label: "Bookcloth" },
  { id: "olive", label: "Olive linen" },
] as const);

export const STUDY_RATINGS = drawable([
  { id: "books", label: "Books · Faces" },
  { id: "boxes", label: "Boxes" },
  { id: "pills", label: "Pills" },
  { id: "colours", label: "Colours" },
  { id: "dots", label: "Dots" },
  { id: "hairline", label: "Hairlines" },
  { id: "charcoal", label: "Charcoal" },
  { id: "olive", label: "Olive" },
] as const);

const FACE_IDS = new Set([
  "original",
  ...["books", "charcoal", "olive", "night", "wine", "cloth", "ivory"].filter((id) =>
    isKept("card", id),
  ),
  ...CARD_STYLES.map(({ id }) => id),
]);

export function validFace(value: unknown): string | undefined {
  return typeof value === "string" && FACE_IDS.has(value) ? value : undefined;
}

export function validBackground(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  if (value === "" || STUDY_BACKGROUNDS.some(({ id }) => id === value)) return value;
  return ROOMS.some(({ id }) => `room:${id}` === value) ? value : undefined;
}

export function validRatings(value: unknown): string | undefined {
  if (value === "" || value === "default") return value;
  return STUDY_RATINGS.find(({ id }) => id === value)?.id;
}
