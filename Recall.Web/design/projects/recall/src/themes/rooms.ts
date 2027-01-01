import type { Choices } from "./layoutOptions.ts";

/** The dark walls a whole page can stand in front of, header included (components/Room.tsx). */
export const ROOMS = [
  { id: "pomegranate", label: "Pomegranate branch" },
  { id: "olive-stairs", label: "Olive branches and stairs" },
  { id: "lemon-almond", label: "Lemon and almond" },
  { id: "travertine", label: "Travertine and olive" },
  { id: "lemon-plaster", label: "Lemon on plaster" },
  { id: "nocturne", label: "Lantern nocturne" },
];

const shared = { header: "pill", welcome: "curiosity", face: "ivory", ratings: "dots" };
type Template = { id: string; label: string; choices: Choices };

/** The saved templates: each only fills the choices, and every one can be changed after. */
export const TEMPLATES: Template[] = [
  { id: "granate", label: "Granate", choices: { ...shared, room: "pomegranate" } },
  {
    id: "basic",
    label: "Basic",
    choices: { ...shared, room: "olive-stairs", ratings: "hairline" },
  },
  {
    id: "lemon-almond",
    label: "Stairs, lemon and almond",
    choices: { ...shared, room: "lemon-almond" },
  },
  {
    id: "travertine",
    label: "Travertine rays, olive",
    choices: { ...shared, room: "travertine" },
  },
  {
    id: "lemon-plaster",
    label: "Plaster rays, lemon",
    choices: { ...shared, room: "lemon-plaster" },
  },
  {
    id: "light-rays",
    label: "Light rays, olive and stairs",
    choices: { ...shared, room: "olive-stairs" },
  },
  { id: "nocturne", label: "Warm lantern nocturne", choices: { ...shared, room: "nocturne" } },
];

export const TEMPLATE_SLOTS = ["room", "header", "welcome", "face", "ratings"] as const;

/** Which template the choices are now; "" once one of them was changed. */
export const templateOf = (choices: Choices) =>
  TEMPLATES.find((t) => TEMPLATE_SLOTS.every((slot) => t.choices[slot] === choices[slot]))?.id ??
  "";

/** The choices with a template put on, or taken off (""); what a template does not set stays. */
export function wearTemplate(choices: Choices, id: string): Choices {
  const template = TEMPLATES.find((t) => t.id === id);
  if (id !== "" && !template) return choices;
  const next = { ...choices };
  for (const slot of TEMPLATE_SLOTS) delete next[slot];
  return { ...next, ...template?.choices };
}

/** The template a link opens with: …&template=granate. */
export const templateIn = (address: string) =>
  TEMPLATES.find((t) => t.id === new URLSearchParams(address.split("?").at(-1)).get("template"))
    ?.id;
