import { recall, remember } from "./persist.ts";
import { activeTheme, isActiveTheme, isTheme } from "./themes/themes.ts";

export type HeaderDefaults = {
  standard: string;
  light: string;
};

const key = "headerDefaults";
const changed = "recall-defaults-changed";
/** What Recall opens in until somebody chooses, on a light device too. */
const OPENS_IN = "night";
const scheme = "(prefers-color-scheme: light)";
export const isHeaderDefault = isActiveTheme;

export function savedHeaderDefaults(value: unknown = recall(key)): Partial<HeaderDefaults> | null {
  if (!value || typeof value !== "object") return null;
  const standard = "standard" in value ? activeTheme(value.standard) : undefined;
  const light = "light" in value ? activeTheme(value.light) : undefined;
  return standard || light ? { standard, light } : null;
}

export function headerDefaults(): HeaderDefaults {
  const original = activeTheme(recall("design"));
  const pair = savedHeaderDefaults();
  return {
    standard: pair?.standard ?? original ?? OPENS_IN,
    light: pair?.light ?? pair?.standard ?? original ?? OPENS_IN,
  };
}

export function resolveDesign(explicit?: string | null, defaults?: HeaderDefaults): string {
  if (explicit && isTheme(explicit)) return explicit;
  const instead = activeTheme(explicit);
  if (instead) return instead;
  const pair = defaults ?? headerDefaults();
  return globalThis.matchMedia?.(scheme).matches ? pair.light : pair.standard;
}

export function saveDefaults(pair: HeaderDefaults | null): boolean {
  if (pair !== null && (!isHeaderDefault(pair.standard) || !isHeaderDefault(pair.light))) {
    return false;
  }
  if (!remember(key, pair)) return false;
  const stored = savedHeaderDefaults();
  if (pair ? stored?.standard !== pair.standard || stored.light !== pair.light : stored)
    return false;
  window.dispatchEvent(new Event(changed));
  return true;
}

// Watch system color-scheme changes and cross-tab storage updates.
export function watchDefaults(refresh: () => void): () => void {
  const media = window.matchMedia(scheme);
  const storage = ({ key: storageKey }: StorageEvent) => {
    if (
      !storageKey ||
      storageKey === "recall-lab:v1:design" ||
      storageKey === "recall-lab:v1:headerDefaults"
    ) {
      refresh();
    }
  };
  window.addEventListener(changed, refresh);
  window.addEventListener("storage", storage);
  media.addEventListener("change", refresh);
  return () => {
    window.removeEventListener(changed, refresh);
    window.removeEventListener("storage", storage);
    media.removeEventListener("change", refresh);
  };
}
