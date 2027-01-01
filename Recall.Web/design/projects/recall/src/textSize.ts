import { useSyncExternalStore } from "react";
import { recall, remember } from "./persist.ts";
import softly from "./softly.ts";

/** How large the reader wants Recall's letters; kept in this browser. The numbers behind each,
 *  smaller on a phone, are in textSize.module.css. */
export const TEXT_SIZES = [
  { value: "small", label: "Small" },
  { value: "usual", label: "Usual" },
  { value: "large", label: "Large" },
  { value: "largest", label: "Largest" },
];

const KEY = "text-size";
let held: string | undefined;
const listeners = new Set<() => void>();

function current(): string {
  if (held === undefined) {
    const kept = recall(KEY);
    held = TEXT_SIZES.some(({ value }) => value === kept) ? (kept as string) : "usual";
  }
  return held;
}

function subscribe(update: () => void) {
  listeners.add(update);
  return () => {
    listeners.delete(update);
  };
}

export const useTextSize = () => useSyncExternalStore(subscribe, current, () => "usual");

/** Worn at once everywhere; false when this browser cannot keep it past a reload. */
export function saveTextSize(size: string): boolean {
  const kept = remember(KEY, size === "usual" ? null : size);
  softly(() => {
    held = size;
    for (const update of listeners) update();
  });
  return kept;
}
