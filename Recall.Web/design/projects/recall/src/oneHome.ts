// Today and Library are one page, "Home", for a learner who is logged in, in every theme.
// The way back is here and nowhere else: …&home=two shows the two pages in this tab, home=one ends it.
import { useMemo } from "react";
import type { RecallRoute } from "./route.ts";

const NAME = "recall-home";

/** Whether the two pages are one now. */
export function oneHome(): boolean {
  const query = new URLSearchParams(globalThis.location?.hash.split("?")[1] ?? "");
  const asked = query.get("home");
  try {
    if (asked) sessionStorage.setItem(NAME, asked);
    return (asked ?? sessionStorage.getItem(NAME)) !== "two";
  } catch {
    return asked !== "two"; // no storage: only where the address says so
  }
}

/** The address as the pages read it: the library's own addresses open the one page. */
export function useHomeRoute(route: RecallRoute, signedIn: boolean): RecallRoute {
  const merged = signedIn && route.view === "library" && oneHome();
  return useMemo(() => (merged ? { ...route, view: "today" } : route), [merged, route]);
}

/** Home itself, or a deck's window over it. */
export const atHome = (view: string, user: unknown): boolean =>
  Boolean(user) && (view === "today" || view === "course") && oneHome();

/** What the page with the list of courses is called. */
export const listName = (user: unknown): string => (user && oneHome() ? "Home" : "Library");
