import { createContext, useContext, useMemo, useState, useSyncExternalStore } from "react";
import type { CardSize } from "../cardSize.ts";
import type { CardTune } from "../cardTune.ts";
import type { FrontLook } from "../frontLook.ts";
import type { RecallRoute } from "../route.ts";
import type { ResolvedThemeSettings } from "../themeSettings.ts";
import {
  type Choices,
  type Layout,
  type Slot,
  screens,
  slotForView,
  validOption,
} from "./layoutOptions.ts";
import { clearMixDefaults, MIX_SLOTS, setMixDefaults, useMixDefaults } from "./mixDefaults.ts";
import { definition } from "./projectThemes.ts";
import { TEMPLATE_SLOTS, templateIn, wearTemplate } from "./rooms.ts";
import { isTheme, lookOf, THEMES } from "./themes.ts";

export {
  type Choices,
  headerChoices,
  layoutOptions,
  type Slot,
  screens,
  slotForView,
  slotLabels,
  summaryChoices,
} from "./layoutOptions.ts";

const GILT_BG: Record<string, string> = {
  wine: "temples",
  charcoal: "charcoal",
  olive: "olive",
  books: "plain",
};

/** Built-in option id that "Theme default" resolves to for a given theme and Mix layouts slot. */
export function defaultOptionFor(
  slot: Slot,
  design: string,
  looks: Record<string, string | undefined> = {},
  chosen: { study?: string; face?: string } = {},
  mixed: Choices = {},
): string {
  if (!isTheme(design)) design = "night";
  const nativeStudy = lookOf(design, "study", looks, { study: chosen.study }) ?? "plain";
  const study = screens.study.find((option) => option.id === mixed.study);
  const studyLook = study?.id ?? nativeStudy;
  const studyDesign = study ? skinFor("study", study, design) : design;
  switch (slot) {
    case "room":
      return "";
    case "header":
      return definition(design)?.header ?? "painted";
    case "welcome":
      return THEMES[design]?.welcome ?? "pair";
    case "front":
      return "";
    case "today":
      return lookOf(design, "today", looks) ?? "arcade";
    case "library":
      if (looks.library === "books") return "books";
      return lookOf(design, "library", looks) ?? "list";
    case "stats":
    case "deck":
      return "painted";
    case "editor":
      return lookOf(design, "editor", looks) ?? "plain";
    case "study":
      return nativeStudy;
    case "background":
      if (studyLook === "temples") return definition(studyDesign)?.card.background ?? "temples";
      if (studyLook === "gilt")
        return definition(studyDesign)?.card.background ?? GILT_BG[studyDesign] ?? "plain";
      if (studyLook === "bookcloth") return "charcoal";
      if (studyLook === "cotton") return "olive";
      return "plain";
    case "face":
      if (validOption("face", chosen.face)) return chosen.face;
      if (studyLook === "books") return "books";
      return (
        { cotton: "olive", bookcloth: "charcoal", gilt: "wine" }[studyLook] ??
        definition(studyDesign)?.card.face ??
        "framed"
      );
    case "ratings":
      if (studyLook === "books") return "books";
      if (studyLook === "bookcloth") return "charcoal";
      if (studyLook === "cotton") return "olive";
      return studyLook === "gilt" ? "pills" : (definition(studyDesign)?.card.ratings ?? "boxes");
    case "summary":
      if (studyLook === "books") return "books";
      if (studyLook === "bookcloth") return "bookcloth";
      if (studyLook === "cotton") return "cotton";
      return definition(studyDesign)?.card.summary ?? "painted";
    case "topic":
    case "account":
      return design === "olive" ? "cotton" : design === "charcoal" ? "bookcloth" : "painted";
  }
}

export function skinFor(slot: Slot, layout: Layout, base: string) {
  const own =
    layout.keep ||
    layout.id === "painted" ||
    (slot === "library" && layout.id !== "books") ||
    (layout.look && THEMES[base]?.looks[slot]?.includes(layout.look));
  return own ? base : layout.skin;
}

type Resolved = {
  base: string;
  slot: ReturnType<typeof slotForView>;
  route: RecallRoute;
  layout?: Layout;
};

export function resolveScreen(route: RecallRoute, signedIn: boolean, choices: Choices): Resolved {
  const base = isTheme(route.looks.design) ? route.looks.design : "night";
  const slot = slotForView(route.view, signedIn);
  const linked = slot === "library" && route.looks.library === "books" ? "books" : undefined;
  const wanted = slot && validOption(slot, choices[slot]) ? choices[slot] : linked;
  const layout = slot && screens[slot]?.find((item) => item.id === wanted);
  // A deck borrows a window without discarding the library behind it.
  const behind =
    slot === "deck" && validOption("library", choices.library) && choices.library !== "books"
      ? choices.library
      : undefined;
  if (!layout) {
    if (!behind) return { base, slot, route };
    return { base, slot, route: { ...route, looks: { ...route.looks, library: behind } } };
  }
  const design = skinFor(slot, layout, base);
  const looks: RecallRoute["looks"] = { ...route.looks, design };
  if (behind) looks.library = behind;
  if (layout.look && THEMES[design]?.looks[slot]) looks[slot] = layout.look;
  return { base, slot, route: { ...route, looks }, layout };
}

// Preserve one draft per theme across remounts; empty strings mask saved overrides.
const previews = new Map<string, Choices>();
const empty: Choices = {};
let opened = "";
const panel = { open: false, section: "", scroll: 0 };
const listeners = new Set<() => void>();
function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

type Update = Choices | ((previous: Choices) => Choices);

function previewFor(base: string) {
  return previews.get(base) ?? empty;
}

export function layoutMixer(base: string, saved: Choices, preview: Choices = previewFor(base)) {
  const choices = { ...saved };
  for (const [key, value] of Object.entries(preview)) {
    const slot = key as Slot;
    if (value === "") delete choices[slot];
    else if (validOption(slot, value)) choices[slot] = value;
  }
  function setChoices(update: Update) {
    const next = typeof update === "function" ? update(previewFor(base)) : update;
    previews.set(base, next);
    for (const notify of listeners) notify();
  }
  function setSlot(slot: Slot, value: string) {
    if (!MIX_SLOTS.has(slot) || (value !== "" && !validOption(slot, value))) return;
    setChoices((previous) => {
      const next = { ...previous };
      if (value === (saved[slot] ?? "")) delete next[slot];
      else next[slot] = value;
      return next;
    });
  }
  function setTemplate(id: string) {
    const target = wearTemplate({}, id);
    if (id && !target.room) return;
    setChoices((previous) => {
      const next = { ...previous };
      for (const slot of TEMPLATE_SLOTS) {
        const value = target[slot] ?? "";
        if (value === (saved[slot] ?? "")) delete next[slot];
        else next[slot] = value;
      }
      return next;
    });
  }
  function resetSlots(slots: readonly Slot[]) {
    setChoices((previous) => {
      const next = { ...previous };
      for (const slot of slots) delete next[slot];
      return next;
    });
  }
  function saveSlots(slots: readonly Slot[], checked = true) {
    const patch = Object.fromEntries(
      slots.map((slot) => [slot, checked ? choices[slot] : undefined]),
    );
    if (!setMixDefaults(base, patch)) return false;
    if (checked) resetSlots(slots);
    else
      setChoices((previous) => {
        const next = { ...previous };
        for (const slot of slots) {
          if (choices[slot]) next[slot] = choices[slot];
          else delete next[slot];
        }
        return next;
      });
    return true;
  }
  function clearDefaults() {
    if (!clearMixDefaults(base)) return false;
    setChoices({});
    return true;
  }
  return {
    choices,
    saved,
    setChoices,
    setSlot,
    setTemplate,
    saveSlots,
    resetSlots,
    clearDefaults,
    saveDefault: (slot: Slot, checked: boolean) => saveSlots([slot], checked),
    saveTemplateDefault: (checked: boolean) => saveSlots(TEMPLATE_SLOTS, checked),
  };
}

type StudyPreviewSettings = {
  choices: Choices;
  tune: CardTune;
  size: CardSize;
};

type Sample = { openSettings: () => void } & (
  | StudyPreviewSettings
  | { front: FrontLook }
  | { settings: ResolvedThemeSettings }
);

export function resolvedLayout(route: RecallRoute, signedIn: boolean, choices: Choices) {
  const active = resolveScreen(route, signedIn, choices);
  const baseHeader =
    definition(active.base)?.header ??
    (active.base === "books"
      ? undefined
      : active.base === "charcoal"
        ? "bookcloth"
        : active.base === "olive"
          ? "cotton"
          : "painted");
  const header =
    choices.header ||
    ((active.layout && active.route.looks.design !== active.base) ||
    (definition(active.base) && baseHeader !== "painted")
      ? baseHeader
      : undefined);
  return { ...active, header };
}

export function useLayoutState(route: RecallRoute, signedIn: boolean, sample?: Sample) {
  const base = isTheme(route.looks.design) ? route.looks.design : "night";
  const studyPreview: StudyPreviewSettings | undefined =
    sample && "choices" in sample ? sample : undefined;
  if (!sample && opened !== route.key) {
    opened = route.key;
    const template = templateIn(route.key);
    if (template) previews.set(base, wearTemplate(previewFor(base), template));
  }
  const saved = useMixDefaults(base);
  const preview = useSyncExternalStore(subscribe, () => previewFor(base));
  const mixer = useMemo(() => layoutMixer(base, saved, preview), [base, saved, preview]);
  const choices = useMemo(
    () => (studyPreview ? { ...mixer.choices, ...studyPreview.choices } : mixer.choices),
    [mixer.choices, studyPreview],
  );
  const [dirty, setDirty] = useState(false);
  const active = useMemo(
    () => resolvedLayout(route, signedIn, choices),
    [route, signedIn, choices],
  );
  return {
    ...active,
    appearance: undefined as ResolvedThemeSettings | undefined,
    ...mixer,
    choices,
    studyPreview,
    sample,
    panel,
    dirty,
    setDirty,
    original: route,
  };
}
type LayoutState = ReturnType<typeof useLayoutState>;

/** Clears a saved default background/room when the user explicitly chose a page background. */
export function withoutSavedBackground(layouts: LayoutState): LayoutState {
  const { appearance, saved, studyPreview } = layouts;
  const drop = (choices: Choices) => {
    const next = { ...choices };
    const old = (slot: Slot, id: string) =>
      choices[slot] === saved[slot] || id === appearance?.background;
    if (old("room", `room:${choices.room}`)) delete next.room;
    if (old("background", `scene:${choices.background}`)) delete next.background;
    return next;
  };
  return {
    ...layouts,
    choices: drop(layouts.choices),
    studyPreview: studyPreview && { ...studyPreview, choices: drop(studyPreview.choices) },
    appearance: appearance && { ...appearance, background: "" },
  };
}

export const LayoutContext = createContext<ReturnType<typeof useLayoutState> | null>(null);
export const useLayouts = () => useContext(LayoutContext);
/** The same for a page that is only ever drawn inside them. */
export function useOpenLayouts() {
  const layouts = useLayouts();
  if (!layouts) throw new Error("A page was drawn outside its layouts.");
  return layouts;
}
