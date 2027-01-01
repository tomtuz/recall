import type { CSSProperties } from "react";
import { type CardSize, setCardSize, validSide } from "../cardSize.ts";
import {
  type CardTune,
  type CustomTemplate,
  cardTuneAttrs,
  cleanTemplate,
  SHADOWS,
  SURFACES,
  saveCustomTemplate,
  savedCardTune,
  savedCustomTemplates,
  setCardTune,
  shadowValue,
} from "../cardTune.ts";
import { readStored, recall } from "../persist.ts";
import {
  STUDY_BACKGROUNDS,
  STUDY_RATINGS,
  validBackground,
  validFace,
  validRatings,
} from "../studyChoices.ts";
import { deckStyle } from "../themes/cardStyles.ts";
import {
  type Choices,
  defaultOptionFor,
  layoutMixer,
  screens,
  skinFor,
} from "../themes/layouts.ts";
import { savedMixDefaults, setMixDefaults } from "../themes/mixDefaults.ts";
import { definition } from "../themes/projectThemes.ts";
import { TEMPLATES } from "../themes/rooms.ts";
import { isTheme, LOOK_NAMES, lookOf, THEMES } from "../themes/themes.ts";

export { SHADOWS, STUDY_BACKGROUNDS, STUDY_RATINGS, SURFACES };

const keysOf = <T extends object>(value: T) => Object.keys(value) as (keyof T)[];
export type StudyLookState = {
  design: string;
  template: string; // "" | built-in template id | "custom:<id>"
  background: string; // "" = theme default | bg id | "room:<id>"
  ratings: string; // "" = off | "default" | rating id
  surface: string; // "" = theme default | surface preset id
  customColor: string; // "" or "#rrggbb"
  radius: number | null; // px
  shadow: string; // "" = theme default | shadow id
  shadowStrength: number; // 0..150 (%)
  width: number | null; // px
  height: number | null; // px
  padding: number | null; // px
};

const BASE_SCENE: Record<string, string> = {
  wine: "temples",
  books: "sides",
};

const studyMix = (design: string) => layoutMixer(design, savedMixDefaults(design)).choices;

/** A borrowed Study screen reads the paper and size of its own theme. */
export function studySkinFor(design: string, mix = studyMix(design)) {
  const layout = screens.study.find((item) => item.id === mix.study);
  return layout ? skinFor("study", layout, design) : design;
}

/** The original choice still respects a deck's own paper. */
export function originalStudyFace(
  design: string,
  course: unknown,
  looks?: Record<string, string | undefined>,
) {
  const { study: layout } = studyMix(design);
  const study = recall<Record<string, string> | null>("study-looks")?.[design];
  return deckStyle(course) ?? defaultOptionFor("face", design, looks, { study }, { study: layout });
}

/** Read the same Mix choices, card tuning and dimensions as the active Study page. */
export function loadStudyLookForDesign(
  design: string,
  showRatings = true,
  choices?: Choices,
): StudyLookState {
  const safeDesign = Object.hasOwn(THEMES, design) ? design : "night";
  const mix = choices ?? studyMix(safeDesign);
  const skin = studySkinFor(safeDesign, mix);
  const tune = savedCardTune(skin);
  const sizes = recall<Record<string, { w?: number; h?: number }> | null>("card-size");
  const size = sizes?.[`${skin}/study`];
  const bg = validBackground(`room:${mix.room}`) ?? validBackground(mix.background) ?? "";
  const template = tune.template ?? "";
  const known = template.startsWith("custom:")
    ? savedCustomTemplates().some((item) => item.id === template.slice(7))
    : TEMPLATES.some((item) => item.id === template);
  return {
    design: safeDesign,
    template: known ? template : "",
    background: bg,
    ratings: validRatings(mix.ratings) ?? (showRatings ? "default" : ""),
    surface: tune.surface ?? "",
    customColor: tune.customColor ?? "",
    radius: typeof tune.radius === "number" ? tune.radius : null,
    shadow: tune.shadow ?? "",
    shadowStrength: typeof tune.shadowStrength === "number" ? tune.shadowStrength : 100,
    width: validSide(size?.w, "w") ?? null,
    height: validSide(size?.h, "h") ?? null,
    padding: typeof tune.padding === "number" ? tune.padding : null,
  };
}

export function initialStudyLook(design: string, showRatings = true): StudyLookState {
  return {
    design: Object.hasOwn(THEMES, design) ? design : "night",
    template: "",
    background: "",
    ratings: showRatings ? "default" : "",
    surface: "",
    customColor: "",
    radius: null,
    shadow: "",
    shadowStrength: 100,
    width: null,
    height: null,
    padding: null,
  };
}

export function extractCardTune(look: StudyLookState): CardTune {
  const out: CardTune = {};
  if (look.customColor) out.customColor = look.customColor;
  else if (look.surface) out.surface = look.surface;
  if (look.radius !== null) out.radius = look.radius;
  if (look.shadow) {
    out.shadow = look.shadow;
    out.shadowStrength = look.shadowStrength;
  }
  if (look.padding !== null) out.padding = look.padding;
  return out;
}

export function savedStudyFace(design: string, choices?: Choices): string {
  if (!isTheme(design)) return "original";
  const mix = choices ?? studyMix(design);
  return (
    validFace(mix.face) ?? validFace(recall(`face-${studySkinFor(design, mix)}`)) ?? "original"
  );
}

export function saveNamedTemplate(name: string, look: StudyLookState, face: string): string | null {
  const label = name.trim().normalize();
  if (!label || !validFace(face)) return null;
  const list = savedCustomTemplates();
  const existing = list.find(
    (item) => item.label.normalize().toLowerCase() === label.toLowerCase(),
  );
  const stem =
    label
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "") || "tpl";
  let id = existing?.id ?? stem;
  if (!existing) {
    const used = new Set(list.map((item) => item.id));
    for (let n = 2; used.has(id); n++) id = `${stem}-${n}`;
  }
  const ok = saveCustomTemplate({
    id,
    label,
    face,
    background: look.background,
    ratings: look.ratings,
    tune: extractCardTune(look),
    width: look.width ?? undefined,
    height: look.height ?? undefined,
  });
  return ok ? `custom:${id}` : null;
}

function readMap<T>(name: string): Record<string, T> | null {
  const stored = readStored<Record<string, T>>(name);
  if (stored.status === "missing") return {};
  if (
    stored.status === "error" ||
    !stored.value ||
    typeof stored.value !== "object" ||
    Array.isArray(stored.value)
  )
    return null;
  return stored.value;
}

type SaveFace = (design: string, face: string) => boolean;

export function saveStudyDefaults(look: StudyLookState, face: string, saveFace: SaveFace): boolean {
  return saveStudyDefaultsResult(look, face, saveFace) === "saved";
}

/** Defer same-tab notifications until each change has been saved or restored. */
export function saveStudyDefaultsResult(
  look: StudyLookState,
  face: string,
  saveFace: SaveFace,
  expectedSkin = studySkinFor(look.design),
): "saved" | "failed" | "partial" {
  const { design } = look;
  const background = validBackground(look.background);
  const ratings = validRatings(look.ratings);
  if (!isTheme(design) || !validFace(face) || background === undefined || ratings === undefined)
    return "failed";
  const skin = studySkinFor(design);
  if (skin !== expectedSkin) return "failed";
  const key = `${skin}/study`;
  const sizes = readMap<CardSize>("card-size");
  if (!sizes || !readMap("mix-defaults") || readStored(`face-${skin}`).status === "error")
    return "failed";

  const previous = savedMixDefaults(design);
  const oldTune = savedCardTune(skin);
  const oldSize = sizes[key];
  const tune = extractCardTune(look);
  if (look.template) tune.template = look.template;
  const pending = new Set<string>();
  const restored = new Set<string>();
  if (!setCardTune(skin, tune, pending)) return "failed";
  const room = background.startsWith("room:") ? background.slice(5) : undefined;
  const mixed = setMixDefaults(
    design,
    {
      face: undefined, // Mix has priority over the per-theme face.
      room,
      background: room ? undefined : background || undefined,
      ratings: ratings && ratings !== "default" ? ratings : undefined,
    },
    pending,
  );
  const w = validSide(look.width, "w");
  const h = validSide(look.height, "h");
  const sized = mixed && setCardSize(skin, "study", w || h ? { w, h } : null, pending);
  // saveFace announces immediately on success, so it must run last.
  const saved = sized && saveFace(skin, face);
  if (!saved) {
    if (sized)
      setCardSize(skin, "study", oldSize ? { w: oldSize.w, h: oldSize.h } : null, restored);
    if (mixed)
      setMixDefaults(
        design,
        {
          face: previous.face,
          room: previous.room,
          background: previous.background,
          ratings: previous.ratings,
        },
        restored,
      );
    setCardTune(skin, oldTune, restored);
  }
  for (const name of pending) {
    if (!restored.has(name)) window.dispatchEvent(new Event(name));
  }
  if (saved) return "saved";
  return restored.size === pending.size ? "failed" : "partial";
}

export function applyTemplateToLook(
  current: StudyLookState,
  templateId: string,
  customTemplates: CustomTemplate[] = [],
): { look: StudyLookState; face?: string } {
  if (!templateId) {
    return {
      look: {
        ...current,
        template: "",
        background: current.background.startsWith("room:") ? "" : current.background,
      },
      face: "original",
    };
  }
  if (templateId.startsWith("custom:")) {
    const id = templateId.slice(7);
    const selected = customTemplates.find((item) => item?.id === id);
    const custom = selected && cleanTemplate(selected);
    if (!custom) return { look: { ...current, template: "" } };
    return {
      look: {
        ...current,
        template: templateId,
        background: custom.background ?? "",
        ratings: custom.ratings ?? current.ratings,
        surface: custom.tune?.surface ?? "",
        customColor: custom.tune?.customColor ?? "",
        radius: typeof custom.tune?.radius === "number" ? custom.tune.radius : null,
        shadow: custom.tune?.shadow ?? "",
        shadowStrength: custom.tune?.shadowStrength ?? 100,
        padding: typeof custom.tune?.padding === "number" ? custom.tune.padding : null,
        width: typeof custom.width === "number" ? custom.width : null,
        height: typeof custom.height === "number" ? custom.height : null,
      },
      face: custom.face ?? "original",
    };
  }
  const tpl = TEMPLATES.find((t) => t.id === templateId);
  if (!tpl) return { look: { ...current, template: "" } };
  return {
    look: {
      ...current,
      template: templateId,
      background: tpl.choices.room ? `room:${tpl.choices.room}` : current.background,
      ratings: tpl.choices.ratings ?? current.ratings,
    },
    face: tpl.choices.face,
  };
}

export function isTemplateModified(
  look: StudyLookState,
  face: string,
  templates: CustomTemplate[] = [],
): boolean {
  if (!look.template) return false;
  const base = applyTemplateToLook(initialStudyLook(look.design), look.template, templates);
  return base.face !== face || keysOf(base.look).some((key) => base.look[key] !== look[key]);
}

export function resolveStudyScene(
  design = "",
  look = "",
  background = "",
): { room?: string; sceneArt?: string } {
  const chosen = validBackground(background);
  if (chosen?.startsWith("room:")) return { room: chosen.slice(5) };
  if (chosen) return { sceneArt: `mix-${chosen}` };
  const art = definition(design)?.card.background;
  if (art && (look === "temples" || look === "gilt"))
    return { sceneArt: art === "night" || art === "temples" ? "temples" : `mix-${art}` };
  if (look === "temples") return { sceneArt: look };
  if (look === "gilt" && Object.hasOwn(BASE_SCENE, design)) return { sceneArt: BASE_SCENE[design] };
  return {};
}

export function resolvePreviewScene(
  design: string,
  background: string,
  looks?: Record<string, string | undefined>,
): { room?: string; sceneArt?: string } {
  const savedStudy = recall<Record<string, string> | null>("study-looks")?.[design];
  const studyLook = lookOf(design, "study", looks, { study: savedStudy }) ?? "plain";
  return resolveStudyScene(design, studyLook, background);
}

export function defaultStudyTemplateName(
  design: string,
  looks?: Record<string, string | undefined>,
): string {
  const savedStudy = recall<Record<string, string> | null>("study-looks")?.[design];
  const id = lookOf(design, "study", looks, { study: savedStudy }) ?? "plain";
  return LOOK_NAMES[id] ?? id;
}

export function defaultBackgroundInfo(
  design: string,
  looks?: Record<string, string | undefined>,
): { id: string; label: string } {
  const savedStudy = recall<Record<string, string> | null>("study-looks")?.[design];
  const id = defaultOptionFor("background", design, looks, { study: savedStudy }, studyMix(design));
  const label = STUDY_BACKGROUNDS.find((b) => b.id === id)?.label ?? id;
  return { id, label };
}

export function defaultRatingsInfo(
  design: string,
  looks?: Record<string, string | undefined>,
): { id: string; label: string } {
  const savedStudy = recall<Record<string, string> | null>("study-looks")?.[design];
  const id = defaultOptionFor("ratings", design, looks, { study: savedStudy }, studyMix(design));
  const label = STUDY_RATINGS.find((r) => r.id === id)?.label ?? id;
  return { id, label };
}

export function hasLookTweaks(look: StudyLookState): boolean {
  return Boolean(
    look.template ||
      look.background ||
      (look.ratings && look.ratings !== "default") ||
      look.surface ||
      look.customColor ||
      look.radius !== null ||
      look.shadow ||
      look.width !== null ||
      look.height !== null ||
      look.padding !== null,
  );
}

export function studyLookStyle(look: StudyLookState): {
  vars: CSSProperties;
  hasSurface: boolean;
  darkSurface: boolean;
  hasRadius: boolean;
  hasShadow: boolean;
  hasPad: boolean;
} {
  const base = cardTuneAttrs(extractCardTune(look));
  const vars: Record<string, string> = { ...(base.vars as Record<string, string>) };
  if (look.width !== null) {
    vars["--pg-width"] = `${look.width}px`;
    vars["--own-card-w"] = `${look.width}px`;
  }
  if (look.height !== null) {
    vars["--pg-height"] = `${look.height}px`;
    vars["--own-card-h"] = `${look.height}px`;
  }
  return { ...base, vars: vars as CSSProperties };
}

export function formatLookCss(look: StudyLookState, faceId: string): string {
  const lines = [`/* Recall study look · theme: ${look.design}, card: ${faceId} */`];
  if (look.template) lines.push(`/* template: ${look.template} */`);
  if (look.background) lines.push(`/* background: ${look.background} */`);
  if (look.ratings) lines.push(`/* ratings: ${look.ratings} */`);
  if (look.customColor) {
    lines.push(`--t-paper: ${look.customColor};`);
  } else {
    const surface = SURFACES.find((item) => item.id === look.surface);
    if (surface) {
      lines.push(`--t-paper: ${surface.paper};`);
      lines.push(`--t-paper-edge: ${surface.edge};`);
    }
  }
  if (look.radius !== null) lines.push(`border-radius: ${look.radius}px;`);
  const sh = shadowValue(look.shadow, look.shadowStrength);
  if (sh) lines.push(`box-shadow: ${sh};`);
  if (look.width !== null) lines.push(`--own-card-w: ${look.width}px;`);
  if (look.height !== null) lines.push(`--own-card-h: ${look.height}px;`);
  if (look.padding !== null) lines.push(`padding: ${look.padding}px;`);
  return lines.join("\n");
}
