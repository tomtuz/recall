// A session that ran out leaves the page as it is, with everything typed in it, and asks for the
// password over it (LoginAgain.tsx). Only in memory: a reload, a log-out or another account ends it.
import { useSyncExternalStore } from "react";
import { keepCursor } from "./cursorBack.ts";

export const LOG_IN = "Your session ended. Log in, then save again.";

type State = "" | "asking" | "leaving" | "blocked";
let now: State = "";
const listeners = new Set<() => void>();
const set = (next: State) => {
  if (next === now) return;
  now = next;
  for (const tell of listeners) tell();
};

export const hasEnded = () => now !== "";
export const storageBlocked = () => now === "blocked";
export const blockStorage = () => set("blocked");
export const sessionEnds = () => {
  if (now) return;
  keepCursor();
  set("asking");
};
export const sessionBack = () => now === "asking" && set("");
// Only a new document can display another account, even if its first read is slow.
export const leaveAccount = () => !storageBlocked() && set("leaving");

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const useAsking = () => useSyncExternalStore(subscribe, () => now === "asking");
export const useSessionState = () => useSyncExternalStore(subscribe, () => now);

/** In the browser's storage while a session has run out: the other tabs then know that nobody logged
 *  out, and keep their page too. */
export const EXPIRED = "recall.session.expired";
export function markExpired(yes: boolean) {
  try {
    if (yes) localStorage.setItem(EXPIRED, "1");
    else localStorage.removeItem(EXPIRED);
  } catch {
    /* storage blocked: there is no other tab to tell */
  }
}
export function isExpired() {
  try {
    return localStorage.getItem(EXPIRED) !== null;
  } catch {
    return true;
  }
}
