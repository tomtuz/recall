// How many cards each learner answered on each day, and how many of those they remembered. One
// small entry of its own in this browser: the cards and their schedule know nothing of it.
import { useSyncExternalStore } from "react";
import { readStored, remember, storageKey } from "./persist.ts";

export type StudyDays = Record<string, [answered: number, remembered: number]>;

const NAME = "study-days";
const CHANGED = "recall-study-days";
const KEEP = 400; // days of each learner
const NONE: StudyDays = {};

/** The learner's own calendar day, not the one in Greenwich. */
export const dayKey = (date: Date): string =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");

const count = (value: unknown) => Number.isInteger(value) && (value as number) >= 0;
const isDays = (value: unknown): value is StudyDays =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every((day) => Array.isArray(day) && day.length === 2 && day.every(count));

type Stored = Record<string, StudyDays>;
let read: { viewer: number; days: StudyDays } | null = null; // the last answer, until something changes

/** Everybody's days; null when they are there but cannot be read, and then nothing is written. */
function all(): Stored | null {
  const stored = readStored<Stored>(NAME);
  if (stored.status === "missing") return {};
  if (stored.status === "error") return null;
  const { value } = stored;
  const fine =
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every(isDays);
  return fine ? value : null;
}

function changed() {
  read = null;
  if (typeof window.dispatchEvent === "function") window.dispatchEvent(new Event(CHANGED));
}

/** One more card answered today. */
export function countAnswer(viewer: number, rating: string, now = new Date()): boolean {
  const everybody = all();
  if (!everybody) return false;
  const today = dayKey(now);
  const mine = everybody[viewer] ?? NONE;
  const [answered, remembered] = mine[today] ?? [0, 0];
  const next: StudyDays = {
    ...mine,
    [today]: [answered + 1, remembered + (rating === "again" ? 0 : 1)],
  };
  const kept = Object.fromEntries(
    Object.entries(next)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-KEEP),
  );
  if (!remember(NAME, { ...everybody, [viewer]: kept })) return false;
  changed();
  return true;
}

/** Goes with the sample data. */
export function forgetDays(): void {
  remember(NAME, null);
  changed();
}

export function studyDays(viewer: number): StudyDays {
  if (read?.viewer !== viewer) read = { viewer, days: all()?.[viewer] ?? NONE };
  return read.days;
}

function subscribe(update: () => void) {
  const other = (event: StorageEvent) => {
    if (event.key !== null && event.key !== storageKey(NAME)) return;
    read = null;
    update();
  };
  window.addEventListener(CHANGED, update);
  window.addEventListener("storage", other);
  return () => {
    window.removeEventListener(CHANGED, update);
    window.removeEventListener("storage", other);
  };
}

export const useStudyDays = (viewer: number | undefined): StudyDays =>
  useSyncExternalStore(subscribe, () => (viewer === undefined ? NONE : studyDays(viewer)));
