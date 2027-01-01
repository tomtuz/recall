import { type CSSProperties, useEffect, useMemo, useReducer } from "react";
import { cardTuneAttrs } from "./cardTune.ts";
import {
  initialStudyLook,
  loadStudyLookForDesign,
  type StudyLookState,
  savedStudyFace,
} from "./components/studyLook.ts";
import { type FrontLook, initialFrontLook } from "./frontLook.ts";
import { loadFrontLook } from "./frontPresets.ts";
import { chosenGround, filePatch, type LayerView, projectThemes } from "./themeLayers.ts";
import {
  cleanThemePatch,
  isThemePage,
  loadThemePatch,
  pageSlot,
  type ThemeColors,
  type ThemePage,
  type ThemePatch,
  useThemePatch,
} from "./themePreferences.ts";
import type { ThemeAssignments } from "./themeSources.ts";
import { type Choices, layoutMixer } from "./themes/layouts.ts";
import { savedMixDefaults } from "./themes/mixDefaults.ts";
import { groundLeft, isGround, isNightGround } from "./themes/pageBackgrounds.ts";
import { isTheme, THEMES } from "./themes/themes.ts";

export * from "./themePreferences.ts";

export type ResolvedThemeSettings = {
  design: string;
  page: ThemePage;
  choices: Choices;
  front: FrontLook;
  study: StudyLookState;
  face: string;
  background: string;
  colors: ThemeColors;
  vars: CSSProperties;
  hasOverrides: boolean;
  ground?: string;
  ignoreCard?: boolean;
};

/** Unchanged roles stay entirely in CSS. A dark page can still contain light paper cards. */
export function themeColorVars(colors: ThemeColors, dark: boolean): CSSProperties {
  const vars: Record<string, string> = {};
  function pair(value: string, light: string, night: string) {
    return dark
      ? `light-dark(var(--rc-p-${light}), ${value})`
      : `light-dark(${value}, var(--rc-p-${night}))`;
  }
  if (colors.background)
    vars["--rc-bg"] = vars["--t-scene"] = pair(colors.background, "cream", "char-bg");
  if (colors.surface)
    vars["--rc-surface"] = vars["--t-bar"] = pair(colors.surface, "paper", "char-surface");
  if (colors.ink) vars["--rc-ink"] = vars["--t-head"] = pair(colors.ink, "bark", "char-ink");
  if (colors.muted) vars["--rc-ink-soft"] = pair(colors.muted, "olive", "char-muted");
  if (colors.line)
    vars["--rc-line"] = vars["--rc-control-line"] = pair(colors.line, "line", "char-line");
  if (colors.accent) {
    const tuning = cardTuneAttrs({ customColor: colors.accent });
    vars["--rc-strong"] = colors.accent;
    vars["--rc-on-strong"] = (tuning.vars as Record<string, string>)["--pg-ink"];
    vars["--rc-strong-hover"] =
      `color-mix(in srgb, ${colors.accent} 92%, ${tuning.darkSurface ? "black" : "white"})`;
  }
  return vars as CSSProperties;
}

function studyBackground(value: string) {
  return value === "plain" || value.startsWith("room:") ? value : `scene:${value}`;
}

/** A supplied draft replaces only its scope. Neither reading nor applying a preset writes anything. */
export function resolveThemeSettings(
  design: string,
  page: ThemePage,
  pagePatch?: ThemePatch,
  themePatch?: ThemePatch,
  trace?: ThemeAssignments,
  view: LayerView = {},
): ResolvedThemeSettings {
  if (!isTheme(design)) design = "night";
  if (!isThemePage(page)) page = "welcome";
  const hidden = view.hidden ?? {};
  const sharedTheme = hidden.sharedTheme
    ? {}
    : cleanThemePatch(view.sharedTheme ?? filePatch(projectThemes, design, "theme"));
  const sharedPage = hidden.sharedPage
    ? {}
    : cleanThemePatch(view.sharedPage ?? filePatch(projectThemes, design, page));
  const layers = [
    sharedTheme,
    sharedPage,
    hidden.theme
      ? {}
      : themePatch === undefined
        ? loadThemePatch(design, "theme")
        : cleanThemePatch(themePatch),
    hidden.page
      ? {}
      : pagePatch === undefined
        ? loadThemePatch(design, page)
        : cleanThemePatch(pagePatch),
  ];
  const choices: Choices = hidden.mix ? {} : layoutMixer(design, savedMixDefaults(design)).choices;
  const front = hidden.front ? initialFrontLook(design) : loadFrontLook(design);
  trace?.base(choices, front);
  const card: Partial<StudyLookState> = {};
  const colors: ThemeColors = {};
  const guest = pageSlot(page) === "welcome";
  const studying = page === "study" || page === "summary";
  let background = "";
  let everyone = "";
  let explicitFace: string | undefined;
  for (const [index, layer] of layers.entries()) {
    const scope = (["sharedTheme", "sharedPage", "theme", "page"] as const)[index];
    const mix = layer.choices ?? {};
    Object.assign(choices, mix);
    trace?.group(scope, "choices", mix);
    Object.assign(colors, layer.colors);
    trace?.group(scope, "colors", layer.colors);
    if (mix.welcome) {
      front.layout = "";
      trace?.assign(
        scope,
        "front.layout",
        "choices.welcome",
        "",
        "The welcome layout replaces the Front layout.",
      );
    }
    if (mix.header) {
      front.header = "";
      trace?.assign(
        scope,
        "front.header",
        "choices.header",
        "",
        "The page header replaces the Front header.",
      );
    }
    if (mix.front) {
      front.phone = "";
      trace?.assign(
        scope,
        "front.phone",
        "choices.front",
        "",
        "The phone layout replaces the Front phone setting.",
      );
    }
    Object.assign(front, layer.front);
    trace?.group(scope, "front", layer.front);
    if (mix.ratings) {
      delete card.ratings;
      trace?.assign(scope, "study.ratings", "choices.ratings", mix.ratings);
    }
    Object.assign(card, layer.study);
    trace?.group(scope, "study", layer.study);
    if (layer.study?.customColor) {
      card.surface = "";
      trace?.assign(
        scope,
        "study.surface",
        "study.customColor",
        "",
        "A custom color replaces the paper surface.",
      );
    } else if (layer.study?.surface) {
      card.customColor = "";
      trace?.assign(
        scope,
        "study.customColor",
        "study.surface",
        "",
        "The paper surface replaces the custom color.",
      );
    }
    if (mix.face) {
      explicitFace = mix.face;
      trace?.assign(scope, "face", "choices.face", explicitFace);
    }
    if (layer.face) {
      explicitFace = layer.face;
      trace?.assign(scope, "face", "face", explicitFace);
    }
    function setBackground(path: string, value: string) {
      background = value;
      trace?.assign(scope, "background", path, value);
    }
    if (mix.room) setBackground("choices.room", `room:${mix.room}`);
    if (guest && layer.front?.background) setBackground("front.background", layer.front.background);
    if (studying && mix.background)
      setBackground("choices.background", studyBackground(mix.background));
    if (studying && layer.study?.background)
      setBackground("study.background", studyBackground(layer.study.background));
    if (layer.background) setBackground("background", layer.background);
    if (index === 1) everyone = background; // the two shared layers come first
  }
  // Front borrows only the layout. Leaving a Mix welcome here would switch the whole theme first.
  if (guest && front.layout) delete choices.welcome;
  const linked = !hidden.link && isGround(design, groundLeft(design, view.looks?.nightBg));
  const picked = linked && background ? undefined : chosenGround(design, page, view);
  // "Default" is what everyone gets now, also after the project changed it
  const personal =
    picked === "default" && isGround(design, everyone.slice(7)) ? everyone.slice(7) : picked;
  const baseGround = background.startsWith("ground:") ? background.slice(7) : undefined;
  const ground = personal ?? (isGround(design, baseGround) ? baseGround : undefined);
  if (ground) {
    delete choices.room;
    delete choices.background;
    delete card.background;
    if (guest) front.background = "";
    background = ground === "default" ? everyone : "";
  }
  if (background) {
    if (background.startsWith("room:")) choices.room = background.slice(5);
    else delete choices.room;
    if (guest) front.background = background.startsWith("scene:") ? "plain" : background;
    if (studying) {
      if (background.startsWith("scene:")) choices.background = background.slice(6);
      else if (background === "plain") choices.background = "plain";
      else delete choices.background;
      delete card.background;
    }
  }
  if (studying && card.ratings !== undefined) {
    if (card.ratings && card.ratings !== "default") choices.ratings = card.ratings;
    else delete choices.ratings;
  }
  const inheritedStudy = hidden.card
    ? initialStudyLook(design)
    : loadStudyLookForDesign(design, true, choices);
  trace?.study(inheritedStudy);
  const study = { ...inheritedStudy, ...card };
  if (card.surface) study.customColor = "";
  if (card.customColor) study.surface = "";
  const face =
    explicitFace ?? (hidden.card ? (choices.face ?? "original") : savedStudyFace(design, choices));
  if (explicitFace === "original") delete choices.face;
  else if (explicitFace) choices.face = explicitFace;
  const dark = Boolean(
    choices.room ||
      background.startsWith("night:") ||
      isNightGround(ground) ||
      THEMES[design].scheme === "dark",
  );
  return {
    design,
    page,
    choices,
    front,
    study,
    face,
    background,
    ground,
    ignoreCard: !!hidden.card,
    colors,
    vars: themeColorVars(colors, dark),
    hasOverrides: Boolean(personal) || layers.some((layer) => Object.keys(layer).length > 0),
  };
}

// Existing editors keep ownership of their values. Re-resolve on their change notifications.
const legacyEvents = [
  "recall-page-background",
  "recall-project-themes",
  "recall-card-tune",
  "recall-card-size",
  "recall-card-style",
  "recall-mix-defaults",
  "recall-custom-templates",
  "storage",
];

export function useThemeSettings(
  design: string,
  page: ThemePage,
  legacyChoices?: Choices,
  looks?: Record<string, string | undefined>,
): ResolvedThemeSettings {
  const theme = useThemePatch(design, "theme");
  const current = useThemePatch(design, page);
  const [changes, refresh] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const events = [...legacyEvents, `recall-front-defaults-${design}`];
    for (const event of events) window.addEventListener(event, refresh);
    return () => {
      for (const event of events) window.removeEventListener(event, refresh);
    };
  }, [design]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Refresh after live Mix edits and existing editor saves.
  return useMemo(
    () => resolveThemeSettings(design, page, current, theme, undefined, { looks }),
    [design, page, current, theme, changes, legacyChoices, looks],
  );
}
