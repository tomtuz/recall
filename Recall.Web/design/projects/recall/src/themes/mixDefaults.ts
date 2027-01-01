// Per-theme Mix layouts defaults saved in this browser. Each theme keeps its own
// saved overrides so mixing a background, card style or header on Day does not alter Night.
import { useSyncExternalStore } from "react";
import { readRaw, readStored, remember, storageKey } from "../persist.ts";
import { type Choices, type Slot, slotLabels, validOption } from "./layoutOptions.ts";
import { isTheme } from "./themes.ts";

const NAME = "mix-defaults";
const CHANGED = "recall-mix-defaults";
const EMPTY: Choices = {};
export const MIX_SLOTS = new Set(Object.keys(slotLabels) as Slot[]);

const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const knownTheme = (design: string) => typeof design === "string" && isTheme(design);

function cleanChoices(raw: unknown): Choices {
  if (!record(raw)) return EMPTY;
  const next: Choices = {};
  for (const slot of MIX_SLOTS) {
    const value = raw[slot];
    if (validOption(slot, value)) next[slot] = value;
  }
  return next;
}

// Cache snapshots only while the stored string matches, including across unmounted tabs.
let previous: string | null = null;
const cache = new Map<string, Choices>();
export function savedMixDefaults(design: string): Choices {
  if (!knownTheme(design)) return EMPTY;
  const read = readRaw(NAME);
  if (read.status !== "ok") return EMPTY;
  if (previous !== read.value) {
    previous = read.value;
    cache.clear();
    try {
      const stored: unknown = JSON.parse(read.value);
      if (record(stored)) {
        for (const [theme, entry] of Object.entries(stored))
          if (knownTheme(theme)) cache.set(theme, cleanChoices(entry));
      }
    } catch {
      return EMPTY;
    }
  }
  return cache.get(design) ?? EMPTY;
}

/** Patch the original object so another page's unknown or retired values survive. */
export function setMixDefaults(
  design: string,
  patch: Partial<Record<Slot, string | undefined>>,
  pending?: Set<string>,
): boolean {
  if (!knownTheme(design) || !record(patch)) return false;
  const read = readStored(NAME);
  if (read.status === "error") return false;
  const stored = read.status === "ok" ? read.value : {};
  if (!record(stored)) return false;
  const entry = stored[design];
  if (entry !== undefined && !record(entry)) return false;
  const next = { ...(record(entry) ? entry : {}) };
  let changed = false;
  for (const [key, value] of Object.entries(patch)) {
    const slot = key as Slot;
    if (!MIX_SLOTS.has(slot)) return false;
    if (value === undefined || value === "") {
      if (!Object.hasOwn(next, slot)) continue;
      delete next[slot];
    } else {
      if (!validOption(slot, value)) return false;
      if (value === next[slot]) continue;
      next[slot] = value;
    }
    changed = true;
  }
  if (!changed) return true;
  if (Object.keys(next).length) stored[design] = next;
  else delete stored[design];
  if (!remember(NAME, Object.keys(stored).length ? stored : null)) return false;
  if (pending) pending.add(CHANGED);
  else window.dispatchEvent(new Event(CHANGED));
  return true;
}

/** Saves or clears one Mix layouts slot as the default for a theme. */
export function setMixDefault(design: string, slot: Slot, value: string | undefined): boolean {
  return setMixDefaults(design, { [slot]: value });
}

/** Clears all saved Mix layouts defaults for a theme. */
export function clearMixDefaults(design: string): boolean {
  return setMixDefaults(
    design,
    Object.fromEntries([...MIX_SLOTS].map((slot) => [slot, undefined])),
  );
}

function subscribe(notify: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key === storageKey(NAME)) {
      notify();
    }
  };
  window.addEventListener(CHANGED, notify);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGED, notify);
    window.removeEventListener("storage", onStorage);
  };
}

/** Reactive saved Mix layouts defaults for the active theme. */
export function useMixDefaults(design: string): Choices {
  return useSyncExternalStore(subscribe, () => savedMixDefaults(design));
}
