// Per-theme card appearance tuning (surface color, radius, shadow, padding) and custom templates.
import { type CSSProperties, useSyncExternalStore } from "react";
import { validSide } from "./cardSize.ts";
import { readRaw, remember, storageKey } from "./persist.ts";
import { validBackground, validFace, validRatings } from "./studyChoices.ts";
import { isTheme } from "./themes/themes.ts";

export type CardTune = {
  template?: string; // identity only, saved defaults always hold their own values
  surface?: string; // preset id ("ivory" | "paper" | "cotton" | "parchment" | "charcoal" | "midnight")
  customColor?: string; // hex color "#rrggbb"
  radius?: number; // px (0..28)
  shadow?: string; // "none" | "soft" | "medium" | "deep" | "glow"
  shadowStrength?: number; // 0..150 (%)
  padding?: number; // px (8..40)
};

export type CustomTemplate = {
  id: string;
  label: string;
  face?: string;
  background?: string; // "" | bg id | "room:<id>"
  ratings?: string;
  tune?: CardTune;
  width?: number;
  height?: number;
};

export type SurfacePreset = {
  id: string;
  label: string;
  paper: string;
  edge: string;
  ink: string;
  dark?: boolean;
};

export const SURFACES: SurfacePreset[] = [
  { id: "ivory", label: "Warm ivory", paper: "#f7f0e0", edge: "#d5c3a1", ink: "#241a15" },
  { id: "paper", label: "Crisp paper", paper: "#fffef9", edge: "#ddd5c4", ink: "#1f1b18" },
  { id: "cotton", label: "Cotton", paper: "#f3efe4", edge: "#cfc5ae", ink: "#26231c" },
  { id: "parchment", label: "Parchment", paper: "#efe3ca", edge: "#c7b18a", ink: "#2c1e12" },
  {
    id: "charcoal",
    label: "Charcoal",
    paper: "#1d1e22",
    edge: "#393b42",
    ink: "#ece7dc",
    dark: true,
  },
  {
    id: "midnight",
    label: "Midnight",
    paper: "#221d29",
    edge: "#473c54",
    ink: "#f2ece2",
    dark: true,
  },
];

export const SHADOWS = [
  { id: "none", label: "None" },
  { id: "soft", label: "Soft" },
  { id: "medium", label: "Medium" },
  { id: "deep", label: "Deep" },
  { id: "glow", label: "Warm lift" },
] as const;

const TUNE_KEY = "card-tune";
const TUNE_EVENT = "recall-card-tune";
const TPL_KEY = "custom-templates";
const TPL_EVENT = "recall-custom-templates";
const EMPTY_TUNE: CardTune = {};
const EMPTY_TPLS: CustomTemplate[] = [];

type TuneMap = Record<string, CardTune>;
const HEX_RE = /^#[0-9a-f]{6}$/i;
const SAFE_ID = /^[\p{L}\p{M}\p{N}_.-]+$/u;

function luminance(hex: string): number {
  const channel = (offset: number) => {
    const s = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

// WCAG G18. At the crossover, black or white still gives at least 4.5:1.
function readableInk(background: number, preferred: string, fallback: string) {
  const text = luminance(preferred);
  const ratio = (Math.max(background, text) + 0.05) / (Math.min(background, text) + 0.05);
  return ratio >= 4.5 ? preferred : fallback;
}

function cleanTune(raw: unknown): CardTune {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const out: CardTune = {};
  if (typeof obj.surface === "string" && SURFACES.some((s) => s.id === obj.surface))
    out.surface = obj.surface;
  if (typeof obj.customColor === "string" && HEX_RE.test(obj.customColor))
    out.customColor = obj.customColor.toLowerCase();
  if (out.customColor) delete out.surface;
  if (typeof obj.radius === "number" && obj.radius >= 0 && obj.radius <= 28)
    out.radius = obj.radius;
  if (typeof obj.shadow === "string" && SHADOWS.some((s) => s.id === obj.shadow))
    out.shadow = obj.shadow;
  if (
    typeof obj.shadowStrength === "number" &&
    obj.shadowStrength >= 0 &&
    obj.shadowStrength <= 150
  )
    out.shadowStrength = obj.shadowStrength;
  if (typeof obj.padding === "number" && obj.padding >= 8 && obj.padding <= 40)
    out.padding = obj.padding;
  return out;
}

// Keep React snapshots stable while the stored bytes match, even across unmounts.
// A blocked or corrupt read must not turn a later edit into an empty replacement.
function snapshot<T>(key: string, clean: (value: unknown) => T | null, empty: T) {
  let previous: string | null;
  let cached: T | null;
  return () => {
    const read = readRaw(key);
    if (read.status === "error") return null;
    const raw = read.status === "missing" ? null : read.value;
    if (previous !== raw) {
      previous = raw;
      try {
        cached = raw === null ? empty : clean(JSON.parse(raw));
      } catch {
        cached = null;
      }
    }
    return cached;
  };
}

function subscribe(key: string, event: string) {
  return (notify: () => void) => {
    const onStorage = (change: StorageEvent) => {
      if (!change.key || change.key === storageKey(key)) notify();
    };
    window.addEventListener(event, notify);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(event, notify);
      window.removeEventListener("storage", onStorage);
    };
  };
}

const subscribeTune = subscribe(TUNE_KEY, TUNE_EVENT);
const subscribeTemplates = subscribe(TPL_KEY, TPL_EVENT);

function cleanTunes(stored: unknown): TuneMap | null {
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return null;
  const next: TuneMap = {};
  for (const [design, entry] of Object.entries(stored)) {
    if (!isTheme(design)) continue;
    const cleaned = cleanTune(entry);
    if (typeof entry?.template === "string" && SAFE_ID.test(entry.template.replace(/^custom:/, "")))
      cleaned.template = entry.template;
    if (Object.keys(cleaned).length) next[design] = cleaned;
  }
  return next;
}

const readTunes = snapshot<TuneMap>(TUNE_KEY, cleanTunes, {});

export function savedCardTune(design: string): CardTune {
  return isTheme(design) ? (readTunes()?.[design] ?? EMPTY_TUNE) : EMPTY_TUNE;
}

export function setCardTune(design: string, tune: CardTune | null, pending?: Set<string>): boolean {
  const all = readTunes();
  if (!all || !isTheme(design)) return false;
  const cleaned = cleanTunes({ [design]: tune });
  const next = { ...all };
  if (cleaned?.[design]) next[design] = cleaned[design];
  else delete next[design];
  if (pending && JSON.stringify(all[design]) === JSON.stringify(next[design])) return true;
  if (!remember(TUNE_KEY, Object.keys(next).length ? next : null)) return false;
  if (pending) pending.add(TUNE_EVENT);
  else window.dispatchEvent(new Event(TUNE_EVENT));
  return true;
}

export function useCardTune(design?: string): CardTune {
  return useSyncExternalStore(subscribeTune, () => (design ? savedCardTune(design) : EMPTY_TUNE));
}

export function cleanTemplate(item: CustomTemplate): CustomTemplate | null {
  if (
    typeof item?.id !== "string" ||
    !SAFE_ID.test(item.id) ||
    typeof item.label !== "string" ||
    !item.label.trim()
  )
    return null;
  return {
    id: item.id,
    label: item.label.trim(),
    face: validFace(item.face),
    background: validBackground(item.background),
    ratings: validRatings(item.ratings),
    tune: item.tune ? cleanTune(item.tune) : undefined,
    width: validSide(item.width, "w"),
    height: validSide(item.height, "h"),
  };
}

function cleanTemplates(stored: unknown): CustomTemplate[] | null {
  if (!Array.isArray(stored)) return null;
  const byId = new Map<string, CustomTemplate>();
  for (const item of stored) {
    const template = cleanTemplate(item);
    if (template) byId.set(template.id, template);
  }
  return [...byId.values()];
}

const readTemplates = snapshot(TPL_KEY, cleanTemplates, EMPTY_TPLS);

export function savedCustomTemplates(): CustomTemplate[] {
  return readTemplates() ?? EMPTY_TPLS;
}

function writeTemplates(next: CustomTemplate[]): boolean {
  if (!remember(TPL_KEY, next.length ? next : null)) return false;
  window.dispatchEvent(new Event(TPL_EVENT));
  return true;
}

export function saveCustomTemplate(template: CustomTemplate): boolean {
  const saved = readTemplates();
  const cleaned = cleanTemplate(template);
  if (!saved || !cleaned) return false;
  const next = [...saved];
  const index = saved.findIndex((item) => item.id === cleaned.id);
  if (index < 0) next.push(cleaned);
  else next[index] = cleaned;
  return writeTemplates(next);
}

export function deleteCustomTemplate(id: string): boolean {
  const saved = readTemplates();
  if (!saved) return false;
  const next = saved.filter((item) => item.id !== id);
  return next.length !== saved.length && writeTemplates(next);
}

export function useCustomTemplates(): CustomTemplate[] {
  return useSyncExternalStore(subscribeTemplates, savedCustomTemplates);
}

export function shadowValue(preset?: string, strength = 100): string | undefined {
  if (!preset) return undefined;
  if (preset === "none" || strength <= 0) return "none";
  const a = (base: number) => Math.min(0.95, Math.max(0, +(base * (strength / 100)).toFixed(3)));
  switch (preset) {
    case "soft":
      return `0 8px 22px -10px rgb(20 14 8 / ${a(0.28)}), 0 1px 3px rgb(20 14 8 / ${a(0.14)})`;
    case "medium":
      return `0 18px 38px -14px rgb(18 12 6 / ${a(0.42)}), 0 3px 10px -4px rgb(18 12 6 / ${a(0.2)})`;
    case "deep":
      return `0 28px 60px -16px rgb(10 6 3 / ${a(0.62)}), 0 8px 22px -8px rgb(10 6 3 / ${a(0.32)})`;
    case "glow":
      return `0 0 0 1px rgb(212 180 118 / ${a(0.42)}), 0 22px 46px -14px rgb(34 22 8 / ${a(0.48)})`;
    default:
      return undefined;
  }
}

export function cardTuneAttrs(tune: CardTune): {
  vars: CSSProperties;
  hasSurface: boolean;
  darkSurface: boolean;
  hasRadius: boolean;
  hasShadow: boolean;
  hasPad: boolean;
} {
  const vars: Record<string, string> = {};
  const custom = tune.customColor && HEX_RE.test(tune.customColor) ? tune.customColor : undefined;
  const preset = custom ? undefined : SURFACES.find((item) => item.id === tune.surface);
  const paper = custom ?? preset?.paper;
  const hasSurface = Boolean(paper);
  let darkSurface = false;
  if (paper) {
    const light = luminance(paper);
    darkSurface = light < 0.179;
    const ink = readableInk(
      light,
      preset?.ink ?? (darkSurface ? "#f2ece2" : "#241a15"),
      darkSurface ? "#ffffff" : "#000000",
    );
    vars["--pg-surface"] = paper;
    vars["--pg-edge"] =
      preset?.edge ?? (darkSurface ? "rgb(255 255 255 / 18%)" : "rgb(36 26 21 / 18%)");
    vars["--pg-ink"] = ink;
    vars["--pg-muted"] = readableInk(light, darkSurface ? "#c9c1b6" : "#635949", ink);
    vars["--pg-accent"] = readableInk(light, darkSurface ? "#e8c68a" : "#7e4024", ink);
    const texture = preset?.dark ? "charcoal" : preset?.id === "cotton" ? "cotton" : "ivory";
    vars["--pg-pattern"] =
      !preset || preset.id === "paper" ? "none" : `var(--pg-texture-${texture}, none)`;
    vars["--pg-pattern-size"] = "cover";
  }

  const hasRadius = typeof tune.radius === "number";
  if (hasRadius) vars["--pg-radius"] = `${tune.radius}px`;

  const sh = shadowValue(tune.shadow, tune.shadowStrength ?? 100);
  const hasShadow = Boolean(sh);
  if (sh) vars["--pg-shadow"] = sh;

  const hasPad = typeof tune.padding === "number";
  if (hasPad) vars["--pg-pad"] = `${tune.padding}px`;

  return {
    vars: vars as CSSProperties,
    hasSurface,
    darkSurface,
    hasRadius,
    hasShadow,
    hasPad,
  };
}
