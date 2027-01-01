// What the review tries on every theme at once: how the name is written and which mentor thinks
// along. Kept in this browser; read wherever the mark or the mentor is drawn.
import { useSyncExternalStore } from "react";
import { MENTOR_OPTIONS } from "./mentors.ts";
import { recall, remember } from "./persist.ts";

interface Brand {
  wordmark: string;
  mentor: string;
}

export const WORDMARKS = [
  { value: "end", label: "Dot at the end, on the line", short: "End" },
  { value: "both", label: "Two dots over the ll", short: "Two dots" },
  { value: "plain", label: "No dot", short: "No dot" },
];

const FIRST: Brand = { wordmark: WORDMARKS[0].value, mentor: "none" };
const allowed: Record<keyof Brand, string[]> = {
  wordmark: WORDMARKS.map((o) => o.value),
  mentor: MENTOR_OPTIONS.map((o) => o.value),
};
const kept: Partial<Brand> = recall("brand") ?? {};
const first = (key: keyof Brand) => {
  const was = kept[key];
  if (was !== undefined && allowed[key].includes(was)) return was;
  // a mentor who left the app leaves the place to the theme's own
  return key === "mentor" && was ? "own" : FIRST[key];
};
let brand: Brand = { wordmark: first("wordmark"), mentor: first("mentor") };
const listeners = new Set<() => void>();

export function setBrand(patch: Partial<Brand>) {
  brand = { ...brand, ...patch };
  remember("brand", brand);
  for (const tell of listeners) tell();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useBrand = () => useSyncExternalStore(subscribe, () => brand);
