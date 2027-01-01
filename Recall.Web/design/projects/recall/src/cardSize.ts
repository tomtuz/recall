// The width and height the owner gives a card, for each theme and place, in this browser. A side
// that was never set keeps the size the theme gives it.
import { useSyncExternalStore } from "react";
import { readStored, remember, storageKey } from "./persist.ts";

export type CardSize = { w?: number; h?: number }; // px
export type CardPlace = "welcome" | "study";
type Sizes = Record<string, CardSize>;

const NAME = "card-size";
const CHANGED = "recall-card-size";
const NONE: Sizes = {};
// below 328 the button under a two-line question no longer fits
export const LIMITS = { w: [320, 960], h: [328, 640] } as const;

let kept: Sizes | null = null;
const at = (design: string, place: CardPlace) => `${design}/${place}`;

export function validSide(value: unknown, side: "w" | "h"): number | undefined {
  if (typeof value !== "number") return undefined;
  const [min, max] = LIMITS[side];
  // Clamp legacy height values between 320 and the Study minimum (328).
  if (side === "h" && value >= 320 && value < min) return min;
  return value >= min && value <= max ? value : undefined;
}
const clean = (size: CardSize | null): CardSize => ({
  w: validSide(size?.w, "w"),
  h: validSide(size?.h, "h"),
});

function sizes(): Sizes {
  if (kept) return kept;
  const read = readStored<Sizes>(NAME);
  if (read.status === "error") return NONE;
  const stored = read.status === "ok" ? read.value : null;
  kept =
    stored && typeof stored === "object" && !Array.isArray(stored)
      ? Object.fromEntries(Object.entries(stored).map(([key, size]) => [key, clean(size)]))
      : NONE;
  return kept;
}

/** Sets one side or both; null takes the theme's own size again. */
export function setCardSize(
  design: string,
  place: CardPlace,
  size: CardSize | null,
  pending?: Set<string>,
): boolean {
  const { [at(design, place)]: before, ...others } = sizes();
  if (!kept) return false;
  const next = size ? { ...others, [at(design, place)]: clean({ ...before, ...size }) } : others;
  if (pending && JSON.stringify(before) === JSON.stringify(next[at(design, place)])) return true;
  if (!remember(NAME, Object.keys(next).length ? next : null)) return false;
  kept = next;
  if (pending) pending.add(CHANGED);
  else window.dispatchEvent(new Event(CHANGED));
  return true;
}

function subscribe(update: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key === storageKey(NAME)) {
      kept = null;
      update();
    }
  };
  window.addEventListener(CHANGED, update);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGED, update);
    window.removeEventListener("storage", onStorage);
  };
}

export const useCardSize = (design: string, place: CardPlace | null): CardSize | undefined =>
  useSyncExternalStore(subscribe, () => (place ? sizes()[at(design, place)] : undefined));
