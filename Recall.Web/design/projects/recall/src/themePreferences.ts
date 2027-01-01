import { useMemo, useSyncExternalStore } from "react";
import { validSide } from "./cardSize.ts";
import { SHADOWS, SURFACES } from "./cardTune.ts";
import type { StudyLookState } from "./components/studyLook.ts";
import { FRONT_OPTIONS, type FrontLook, frontPresetKey } from "./frontLook.ts";
import { readRaw, storageKey, writeRaw } from "./persist.ts";
import { STUDY_BACKGROUNDS, validBackground, validFace, validRatings } from "./studyChoices.ts";
import { applyChanges, changesTo, valueAt } from "./themeLayers.ts";
import { type Choices, type Slot, validOption } from "./themes/layoutOptions.ts";
import { isGround } from "./themes/pageBackgrounds.ts";
import { TEMPLATES } from "./themes/rooms.ts";
import { isTheme } from "./themes/themes.ts";

// Review's page IDs distinguish public and private versions of the same route.
export const THEME_PAGE_LABELS = {
  welcome: "Welcome page",
  "log-in": "Log in",
  "sign-up": "Sign up",
  public: "Public library",
  "public-cards": "Public deck",
  dashboard: "Home",
  library: "Library",
  deck: "Open deck",
  cards: "List of cards",
  "others-cards": "Another's deck",
  study: "Study",
  stats: "Stats",
  "new-card": "New card",
  profile: "Profile",
  security: "Security",
  topics: "Topics",
  "edit-card": "Edit card",
  summary: "Session summary",
};
export type ThemePage = keyof typeof THEME_PAGE_LABELS;
export type ThemeScope = ThemePage | "theme";
export const THEME_PAGES = Object.keys(THEME_PAGE_LABELS) as ThemePage[];
export const isThemePage = (value: unknown): value is ThemePage =>
  typeof value === "string" && Object.hasOwn(THEME_PAGE_LABELS, value);

const slots: Record<ThemePage, Slot> = {
  welcome: "welcome",
  "log-in": "welcome",
  "sign-up": "welcome",
  public: "library",
  "public-cards": "topic",
  dashboard: "today",
  library: "library",
  deck: "deck",
  cards: "topic",
  "others-cards": "topic",
  study: "study",
  stats: "stats",
  "new-card": "editor",
  profile: "account",
  security: "account",
  topics: "topic",
  "edit-card": "editor",
  summary: "summary",
};
export const pageSlot = (page: ThemePage) => slots[page];

export const THEME_BACKGROUNDS = [
  ...FRONT_OPTIONS.background,
  ...STUDY_BACKGROUNDS.filter(({ id }) => id !== "plain").map(({ id, label }) => ({
    id: `scene:${id}`,
    label,
  })),
];
export const COLOR_ROLES = [
  { id: "background", label: "Background", variable: "--rc-bg" },
  { id: "surface", label: "Surface", variable: "--rc-surface" },
  { id: "ink", label: "Text", variable: "--rc-ink" },
  { id: "muted", label: "Secondary text", variable: "--rc-ink-soft" },
  { id: "accent", label: "Primary action", variable: "--rc-strong" },
  { id: "line", label: "Borders", variable: "--rc-line" },
] as const;
export type ColorRole = (typeof COLOR_ROLES)[number]["id"];
export type ThemeColors = Partial<Record<ColorRole, string>>;
export type ThemePatch = {
  choices?: Choices;
  background?: string;
  colors?: ThemeColors;
  front?: Partial<FrontLook>;
  study?: Partial<StudyLookState>;
  face?: string;
};
export type ThemePreset = { id: string; label: string; patch: ThemePatch };

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const hex = (value: unknown) => typeof value === "string" && /^#[a-f0-9]{6}$/i.test(value);
const option = (list: readonly { id: string }[], value: unknown) =>
  list.some(({ id }) => id === value);
const within = (value: unknown, min: number, max: number) =>
  typeof value === "number" && value >= min && value <= max;

function studyValue(key: string, value: unknown): boolean {
  switch (key) {
    case "background":
      return validBackground(value) !== undefined;
    case "ratings":
      return validRatings(value) !== undefined;
    case "template":
      return (
        value === "" ||
        option(TEMPLATES, value) ||
        (typeof value === "string" && /^custom:[\p{L}\p{M}\p{N}_.-]+$/u.test(value))
      );
    case "surface":
      return value === "" || option(SURFACES, value);
    case "customColor":
      return value === "" || hex(value);
    case "shadow":
      return value === "" || option(SHADOWS, value);
    case "shadowStrength":
      return within(value, 0, 150);
    case "padding":
      return value === null || within(value, 8, 40);
    case "radius":
      return value === null || within(value, 0, 28);
    case "width":
      return value === null || validSide(value, "w") === value;
    case "height":
      return value === null || validSide(value, "h") === value;
    default:
      return false;
  }
}

const groups = {
  choices: (key: string, value: unknown) => validOption(key as Slot, value),
  colors: (key: string, value: unknown) => option(COLOR_ROLES, key) && hex(value),
  front: (key: string, value: unknown) =>
    Object.hasOwn(FRONT_OPTIONS, key) &&
    (value === "" || option(FRONT_OPTIONS[key as keyof typeof FRONT_OPTIONS], value)),
  study: studyValue,
};

/** Skip malformed stored fields on read. Reject a bad edit as a whole before writing. */
export function cleanThemePatch(raw: unknown, strict?: false): ThemePatch;
export function cleanThemePatch(raw: unknown, strict: true): ThemePatch | null;
export function cleanThemePatch(raw: unknown, strict = false): ThemePatch | null {
  if (!record(raw)) return strict ? null : {};
  const result: ThemePatch = {};
  for (const [field, input] of Object.entries(raw)) {
    if (input === undefined) continue;
    if (
      field === "background" &&
      typeof input === "string" &&
      (input === "" ||
        option(THEME_BACKGROUNDS, input) ||
        (input.startsWith("ground:") &&
          ["night", "day"].some((id) => isGround(id, input.slice(7)))))
    ) {
      if (input) result.background = input;
    } else if (field === "face" && (input === "" || validFace(input))) {
      if (input) result.face = validFace(input);
    } else if (Object.hasOwn(groups, field) && record(input)) {
      const entries = [];
      for (const [key, value] of Object.entries(input)) {
        if (value === undefined || ((field === "front" || field === "study") && key === "design"))
          continue;
        if ((field === "choices" || field === "colors") && value === "") continue;
        if (groups[field as keyof typeof groups](key, value)) entries.push([key, value]);
        else if (strict) return null;
      }
      if (entries.length) (result as Record<string, unknown>)[field] = Object.fromEntries(entries);
    } else if (strict) return null;
  }
  return result;
}

const PRESETS = "theme-presets";
const CHANGE = "recall-theme-settings";
const scopeKey = (design: string, scope: ThemeScope) =>
  typeof design === "string" && isTheme(design) && (scope === "theme" || isThemePage(scope))
    ? `theme-settings-${design}-${scope}`
    : null;

function write(key: string, value: unknown): boolean {
  const raw = value === null ? null : JSON.stringify(value);
  if (!writeRaw(key, raw) || read(key) !== raw) return false;
  window.dispatchEvent(new Event(CHANGE));
  return true;
}

function read(key: string | null) {
  if (!key) return undefined;
  const entry = readRaw(key);
  if (entry.status === "error") return undefined;
  return entry.status === "ok" ? entry.value : null;
}
function parse(value: string | null | undefined): unknown {
  if (value == null) return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}
function subscribe(notify: () => void) {
  function external(event: StorageEvent) {
    if (!event.key || event.key.startsWith(storageKey("theme-"))) notify();
  }
  window.addEventListener(CHANGE, notify);
  window.addEventListener("storage", external);
  return () => {
    window.removeEventListener(CHANGE, notify);
    window.removeEventListener("storage", external);
  };
}
function useValue(key: string | null) {
  return useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
}
export function loadThemePatch(design: string, scope: ThemeScope): ThemePatch {
  return cleanThemePatch(parse(read(scopeKey(design, scope))));
}
export function useThemePatch(design: string, scope: ThemeScope): ThemePatch {
  const value = useValue(scopeKey(design, scope));
  return useMemo(() => cleanThemePatch(parse(value)), [value]);
}
export function saveThemePatch(design: string, scope: ThemeScope, patch: ThemePatch): boolean {
  const key = scopeKey(design, scope);
  const clean = cleanThemePatch(patch, true);
  if (!key || !clean || read(key) === undefined) return false;
  return write(key, Object.keys(clean).length ? clean : null);
}
export const resetThemePatch = (design: string, scope: ThemeScope) =>
  saveThemePatch(design, scope, {});

/** Re-read at Save, keep unrelated fields and refuse concurrent edits to the same value. */
export function saveChangedFields(
  design: string,
  scope: ThemeScope,
  base: ThemePatch,
  patch: ThemePatch,
) {
  const key = scopeKey(design, scope);
  if (!key) return false;
  const raw = parse(read(key));
  if (raw !== null && !record(raw)) return false;
  const changes = changesTo(base, patch);
  const stored = cleanThemePatch(raw);
  if (
    record(raw) &&
    changes.some(({ path }) => {
      const [key, sub] = path.split(".");
      return sub && Object.hasOwn(raw, key) && !record(raw[key]);
    })
  )
    return false;
  if (changes.some(({ path }) => valueAt(base, path) !== valueAt(stored, path))) return false;
  const next = applyChanges((raw ?? {}) as ThemePatch, changes);
  return write(key, Object.keys(next).length ? next : null);
}

// Keep unrecognized rows and fields intact when editing another preset.
function presets(raw: string | null | undefined) {
  const items = raw === null ? [] : parse(raw);
  if (!Array.isArray(items)) return null;
  const ids = new Set<string>();
  const names = new Set<string>();
  const valid = new Map<number, ThemePreset>();
  for (const [index, item] of items.entries()) {
    const name = frontPresetKey(item?.label);
    if (
      !name ||
      names.has(name) ||
      typeof item?.id !== "string" ||
      !/^[-.\p{L}\p{M}\p{N}_]+$/u.test(item.id) ||
      ids.has(item.id) ||
      !record(item.patch)
    )
      continue;
    names.add(name);
    ids.add(item.id);
    valid.set(index, {
      id: item.id,
      label: item.label.trim().normalize(),
      patch: cleanThemePatch(item.patch),
    });
  }
  return { items, valid };
}
const visiblePresets = (raw: string | null | undefined) =>
  Array.from(presets(raw)?.valid.values() ?? []);
export const loadThemePresets = () => visiblePresets(read(PRESETS));
export function useThemePresets() {
  const raw = useValue(PRESETS);
  return useMemo(() => visiblePresets(raw), [raw]);
}
export function saveThemePreset(name: string, patch: ThemePatch): string | null {
  const labelKey = frontPresetKey(name);
  const list = presets(read(PRESETS));
  const clean = cleanThemePatch(patch, true);
  if (!labelKey || !list || !clean) return null;
  const index = [...list.valid].find(([, item]) => frontPresetKey(item.label) === labelKey)?.[0];
  const stem = labelKey.replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "theme";
  let id = index === undefined ? stem : list.items[index].id;
  if (index === undefined) {
    const used = new Set(list.items.map((item) => item?.id));
    for (let n = 2; used.has(id); n++) id = `${stem}-${n}`;
  }
  list.items[index ?? list.items.length] = { id, label: name.trim().normalize(), patch: clean };
  return write(PRESETS, list.items) ? id : null;
}
export function deleteThemePreset(id: string): boolean {
  const list = presets(read(PRESETS));
  if (!list) return false;
  const index = [...list.valid].find(([, item]) => item.id === id)?.[0];
  if (index === undefined) return false;
  list.items.splice(index, 1);
  return write(PRESETS, list.items.length ? list.items : null);
}
