import { useCallback, useMemo, useSyncExternalStore } from "react";
import {
  cleanFrontLook,
  FRONT_FIELDS,
  type FrontLook,
  type FrontPreset,
  frontPresetKey,
  initialFrontLook,
} from "./frontLook.ts";
import { readRaw, remember, storageKey } from "./persist.ts";
import { isTheme } from "./themes/themes.ts";

const PRESETS = "front-presets";
const defaultsKey = (design: string) => `front-defaults-${design}`;
const validDesign = (design: string) => typeof design === "string" && isTheme(design);

// Each edit changes one Recall storage entry. Failed writes never notify.
function write(key: string, value: unknown): boolean {
  if (!remember(key, value)) return false;
  window.dispatchEvent(new Event(`recall-${key}`));
  return true;
}

function raw(key: string): string | null | undefined {
  const result = readRaw(key);
  if (result.status === "error") return undefined;
  return result.status === "missing" ? null : result.value;
}

function parse(value: string | null | undefined): unknown {
  if (value == null) return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

// The stored string is React's stable snapshot. Re-read after remounts and storage clears.
function useFrontValue(key: string) {
  const subscribe = useCallback(
    (update: () => void) => {
      const changed = (event: StorageEvent) => {
        if (event.key === null || event.key === storageKey(key)) update();
      };
      window.addEventListener(`recall-${key}`, update);
      window.addEventListener("storage", changed);
      return () => {
        window.removeEventListener(`recall-${key}`, update);
        window.removeEventListener("storage", changed);
      };
    },
    [key],
  );
  return useSyncExternalStore(
    subscribe,
    () => raw(key),
    () => null,
  );
}

export function loadFrontLook(design: string): FrontLook {
  const id = initialFrontLook(design).design;
  return cleanFrontLook(id, parse(raw(defaultsKey(id))));
}

export function useFrontLook(design: string): FrontLook {
  const id = initialFrontLook(design).design;
  const value = useFrontValue(defaultsKey(id));
  return useMemo(() => cleanFrontLook(id, parse(value)), [id, value]);
}

function validLook(look: FrontLook): boolean {
  if (!validDesign(look?.design)) return false;
  const cleaned = cleanFrontLook(look.design, look);
  return FRONT_FIELDS.every((field) => look[field] === cleaned[field]);
}

export function resetFrontDefaults(design: string): boolean {
  return validDesign(design) && write(defaultsKey(design), null);
}

export function saveFrontDefaults(look: FrontLook): boolean {
  if (!validLook(look)) return false;
  const fields = FRONT_FIELDS.filter((field) => look[field]);
  if (!fields.length) return resetFrontDefaults(look.design);
  return write(
    defaultsKey(look.design),
    Object.fromEntries(fields.map((field) => [field, look[field]])),
  );
}

function presets(value: string | null | undefined): FrontPreset[] | null {
  if (value === null) return [];
  const items = parse(value);
  if (!Array.isArray(items)) return null;
  const ids = new Set<string>();
  const names = new Set<string>();
  const result: FrontPreset[] = [];
  for (const item of items) {
    const name = frontPresetKey(item?.label);
    if (
      !name ||
      names.has(name) ||
      !validDesign(item.look?.design) ||
      typeof item.id !== "string" ||
      !/^[\p{L}\p{M}\p{N}_.-]+$/u.test(item.id) ||
      ids.has(item.id)
    )
      continue;
    ids.add(item.id);
    names.add(name);
    result.push({
      id: item.id,
      label: item.label.trim().normalize(),
      look: cleanFrontLook(item.look.design, item.look),
    });
  }
  return result;
}

export function loadFrontPresets(): FrontPreset[] {
  return presets(raw(PRESETS)) ?? [];
}

export function useFrontPresets(): FrontPreset[] {
  const value = useFrontValue(PRESETS);
  return useMemo(() => presets(value) ?? [], [value]);
}

/** Reusing a normalized name updates it in place. Different names may have the same slug. */
export function saveFrontPreset(name: string, look: FrontLook): string | null {
  const key = frontPresetKey(name);
  const list = presets(raw(PRESETS));
  if (!list || !key || !validLook(look)) return null;
  const index = list.findIndex((item) => frontPresetKey(item.label) === key);
  const stem = key.replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "front";
  let id = list[index]?.id ?? stem;
  if (index < 0) {
    const used = new Set(list.map((item) => item.id));
    for (let n = 2; used.has(id); n++) id = `${stem}-${n}`;
  }
  list[index < 0 ? list.length : index] = {
    id,
    label: name.trim().normalize(),
    look: cleanFrontLook(look.design, look),
  };
  return write(PRESETS, list) ? id : null;
}

export function deleteFrontPreset(id: string): boolean {
  const list = presets(raw(PRESETS));
  if (!list) return false;
  const next = list.filter((item) => item.id !== id);
  return next.length !== list.length && write(PRESETS, next.length ? next : null);
}
