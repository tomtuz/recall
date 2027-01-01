import { recall } from "./persist.ts";
import { isKept } from "./removed.ts";
import { isSignUpOpen } from "./signUp.ts";
import { type Choices, headerChoices, screens } from "./themes/layouts.ts";
import { savedMixDefaults } from "./themes/mixDefaults.ts";
import { groundLabel, groundOf } from "./themes/pageBackgrounds.ts";
import { ROOMS } from "./themes/rooms.ts";
import { isTheme, THEMES } from "./themes/themes.ts";

type Option = { id: string; label: string };
const layouts = ["colonnade", "pair", "harbour", "coast", "bay"];

// Keep this module usable without loading the portrait and background image bundles.
export const FRONT_OPTIONS = {
  layout: layouts.flatMap((id) => screens.welcome.filter((item) => item.id === id)),
  header: headerChoices,
  logo: [
    { id: "end", label: "Dot at the end" },
    { id: "both", label: "Two dots" },
    { id: "plain", label: "No dot" },
  ],
  background: [
    { id: "plain", label: "Plain" },
    ...ROOMS.map(({ id, label }) => ({ id: `room:${id}`, label })),
    { id: "night:plaster-arch", label: "Amber Arch" },
    { id: "night:oil-terrace", label: "Olive Terrace" },
    { id: "night:gouache-harbour", label: "Harbour" },
  ].filter(({ id }) => !id.startsWith("night:") || isKept("ground", id.slice(6))),
  illustration: [
    { id: "on", label: "Show illustration" },
    { id: "off", label: "Hide illustration" },
  ],
  actions: [
    { id: "signup", label: "Emphasize sign up" },
    { id: "login", label: "Emphasize log in" },
    { id: "equal", label: "Equal emphasis" },
  ],
  phone: [
    { id: "screens", label: "Two screens" },
    { id: "long", label: "One long page" },
  ],
} satisfies Record<string, Option[]>;

export type FrontField = keyof typeof FRONT_OPTIONS;

/** What the settings offer for a field: no emphasis on signing up while nobody can. */
export const frontOptions = (field: FrontField): Option[] =>
  FRONT_OPTIONS[field].filter(({ id }) => field !== "actions" || isSignUpOpen() || id === "login");
export const FRONT_FIELDS = Object.keys(FRONT_OPTIONS) as FrontField[];
export type FrontLook = { design: string } & Record<FrontField, string>;
export type FrontPreset = { id: string; label: string; look: FrontLook };

/** Builds an initial front-page look; empty fields inherit active theme defaults. */
export function initialFrontLook(design = "night"): FrontLook {
  return {
    design: typeof design === "string" && isTheme(design) ? design : "night",
    layout: "",
    header: "",
    logo: "",
    background: "",
    illustration: "",
    actions: "",
    phone: "",
  };
}

export function cleanFrontLook(design: string, raw: unknown): FrontLook {
  const look = initialFrontLook(design);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return look;
  for (const field of FRONT_FIELDS) {
    const value = (raw as Record<string, unknown>)[field];
    if (typeof value === "string" && FRONT_OPTIONS[field].some(({ id }) => id === value))
      look[field] = value;
  }
  return look;
}

export function applyFrontPreset(current: FrontLook, preset: FrontPreset): FrontLook {
  return cleanFrontLook(current.design, preset.look);
}

export function frontPresetKey(name: string): string {
  return typeof name === "string" ? name.trim().normalize().toLowerCase() : "";
}

export function frontDefaultLabels(
  look: FrontLook,
  choices: Choices = savedMixDefaults(look.design),
  wordmark = recall<{ wordmark?: string }>("brand")?.wordmark,
  link?: string,
): Record<FrontField, string> {
  const layout =
    screens.welcome.find(({ id }) => id === choices.welcome) ??
    screens.welcome.find(({ id }) => id === THEMES[look.design]?.welcome);
  const room = ROOMS.find(({ id }) => id === choices.room);
  const own = groundOf(look.design, "front", undefined, link);
  return {
    layout: layout?.label ?? "Colonnade",
    header: headerChoices.find(({ id }) => id === choices.header)?.label ?? "Painted",
    logo:
      FRONT_OPTIONS.logo.find(({ id }) => id === wordmark)?.label ?? FRONT_OPTIONS.logo[0].label,
    background:
      room?.label ?? groundLabel(look.design, own) ?? THEMES[look.design]?.name ?? "Night",
    illustration:
      (look.layout || layout?.id) === "harbour" ||
      ((look.layout || layout?.id) === "pair" && look.design !== "books")
        ? "No illustration"
        : "Show illustration",
    actions: frontOptions("actions")[0].label,
    phone:
      FRONT_OPTIONS.phone.find(({ id }) => id === choices.front)?.label ??
      FRONT_OPTIONS.phone[0].label,
  };
}
