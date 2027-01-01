// Mobile bottom navigation: settings and Stats behind one button beside the pages, with swipe
// navigation between pages. The four-tab bar remains selectable via &nav=tabs (&nav=swipe reverts).
import { useSyncExternalStore } from "react";
import { recall, remember } from "./persist.ts";
import useTabs from "./useTabs.ts";

export type PhoneNav = "tabs" | "swipe";
const NAME = "phone-row"; // "phone-nav" held the trial's choices, which no longer count
const listeners = new Set<() => void>();
const known = (value: unknown): PhoneNav => (value === "tabs" ? "tabs" : "swipe");

function asked(): string | null {
  return new URLSearchParams(globalThis.location?.hash.split("?")[1] ?? "").get("nav");
}

let now = known(asked() ?? recall(NAME));
if (asked()) remember(NAME, now);

export function setPhoneNav(value: PhoneNav): void {
  now = value;
  remember(NAME, value);
  for (const tell of listeners) tell();
}

function subscribe(listener: () => void) {
  const follow = () => {
    const link = asked();
    if (link && known(link) !== now) setPhoneNav(known(link));
  };
  listeners.add(listener);
  window.addEventListener("hashchange", follow);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("hashchange", follow);
  };
}

export const usePhoneNav = (): PhoneNav =>
  useSyncExternalStore(
    subscribe,
    () => now,
    () => "swipe",
  );

/** The row with a menu is drawn, and swiping works: not the older row, and a phone held upright. */
export function useSwipeNav(): boolean {
  const chosen = usePhoneNav() === "swipe";
  return useTabs() && chosen;
}
