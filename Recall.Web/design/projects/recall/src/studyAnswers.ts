// Which card was answered when, and how: what a day on the stats page is made of. An entry of its own
// in this browser beside the day counts (studyDays.ts), which go back further and stay the truth.
import { useSyncExternalStore } from "react";
import { readStored, remember, storageKey } from "./persist.ts";
import { RATINGS } from "./ratings.ts";

export type StudyAnswer = [card: number, rating: number, at: number];

const NAME = "study-answers";
const CHANGED = "recall-study-answers";
const KEEP = 6000; // of each learner: some three months of 60 a day
const NONE: StudyAnswer[] = [];

const isAnswer = (value: unknown): value is StudyAnswer =>
  Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);

type Stored = Record<string, StudyAnswer[]>;
let read: { viewer: number; answers: StudyAnswer[] } | null = null;

/** Everybody's answers; null when they are there but cannot be read, and then nothing is written. */
function all(): Stored | null {
  const stored = readStored<Stored>(NAME);
  if (stored.status === "missing") return {};
  if (stored.status === "error") return null;
  const { value } = stored;
  const fine =
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((list) => Array.isArray(list) && list.every(isAnswer));
  return fine ? value : null;
}

function changed() {
  read = null;
  if (typeof window.dispatchEvent === "function") window.dispatchEvent(new Event(CHANGED));
}

export function keepAnswer(viewer: number, card: number, rating: string, now = new Date()): void {
  const everybody = all();
  const mark = RATINGS.findIndex(({ id }) => id === rating);
  if (!everybody || mark < 0) return;
  const mine: StudyAnswer[] = [...(everybody[viewer] ?? NONE), [card, mark, now.getTime()]];
  if (remember(NAME, { ...everybody, [viewer]: mine.slice(-KEEP) })) changed();
}

/** Goes with the sample data. */
export function forgetAnswers(): void {
  remember(NAME, null);
  changed();
}

function studyAnswers(viewer: number): StudyAnswer[] {
  if (read?.viewer !== viewer) read = { viewer, answers: all()?.[viewer] ?? NONE };
  return read.answers;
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

export const useStudyAnswers = (viewer: number | undefined): StudyAnswer[] =>
  useSyncExternalStore(subscribe, () => (viewer === undefined ? NONE : studyAnswers(viewer)));
