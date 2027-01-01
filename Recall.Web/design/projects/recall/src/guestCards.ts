// How far somebody without an account is with the public decks. It stays in this browser, apart
// from the decks: the cards themselves keep the progress of their owner.
import { useMemo, useSyncExternalStore } from "react";
import type { Card } from "./cardProtocol.ts";
import { readStored, remember, storageKey } from "./persist.ts";
import type { StoreState } from "./store.ts";
import { dayKey } from "./studyDays.ts";

type Kept = [state: string, interval: number, reps: number, answered: string];
type GuestCards = Record<string, Kept>;

const NAME = "guest-cards";
const CHANGED = "recall-guest-cards";
const NONE: GuestCards = {};
const STATES = new Set(["Learning", "Relearning", "Review"]);
let read: GuestCards | null = null; // the last answer, until something changes

const count = (value: unknown) => Number.isInteger(value) && (value as number) >= 0;
const isKept = (value: unknown): value is Kept =>
  Array.isArray(value) &&
  value.length === 4 &&
  STATES.has(value[0]) &&
  count(value[1]) &&
  count(value[2]) &&
  /^\d{4}-\d\d-\d\d$/.test(value[3]);

/** null when the entry is there but cannot be read, and then nothing is written. */
function all(): GuestCards | null {
  const stored = readStored<GuestCards>(NAME);
  if (stored.status === "missing") return NONE;
  if (stored.status === "error") return null;
  const { value } = stored;
  const fine =
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every(isKept);
  return fine ? value : null;
}

function changed() {
  read = null;
  if (typeof window.dispatchEvent === "function") window.dispatchEvent(new Event(CHANGED));
}

const noon = (key: string) => new Date(`${key}T12:00:00`).getTime();

/** The card as this guest knows it: new until answered here. */
export function forGuest(card: Card, kept: Kept | undefined, now = new Date()): Card {
  if (!kept) return { ...card, state: "New", intervalDays: 0, dueInDays: null, reps: 0 };
  const [state, intervalDays, reps, answered] = kept;
  const passed = Math.round((noon(dayKey(now)) - noon(answered)) / 864e5);
  return { ...card, state, intervalDays, dueInDays: Math.max(0, intervalDays - passed), reps };
}

/** Keeps a card as it stands after an answer. */
export function keepForGuest(card: Card, now = new Date()): boolean {
  const kept = all();
  if (!kept) return false;
  const entry: Kept = [card.state, card.intervalDays, card.reps, dayKey(now)];
  if (!remember(NAME, { ...kept, [card.id]: entry })) return false;
  changed();
  return true;
}

/** Goes with the sample data. */
export function forgetGuestCards(): void {
  remember(NAME, null);
  changed();
}

export function guestCards(): GuestCards {
  read ??= all() ?? NONE;
  return read;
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

/** What the pages read: the state itself for a learner, the guest's own progress for a guest. */
export function useSeenState(state: StoreState, guest: boolean): StoreState {
  const kept = useSyncExternalStore(subscribe, guestCards);
  return useMemo(
    () =>
      guest ? { ...state, cards: state.cards.map((card) => forGuest(card, kept[card.id])) } : state,
    [state, guest, kept],
  );
}
