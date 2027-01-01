import type { RecallRoute } from "./route.ts";

export const NOT_FOUND = "not-found";

const VIEWS = new Set(
  "today library course topics topic add study study-ask stats profile security".split(" "),
);
if (import.meta.env.DEV) for (const view of ["sounds", "card-sheet"]) VIEWS.add(view);

/** An address that names no page of Recall opens the page that says so. The guest's first page had
 *  an address of its own once: it is the start page now, for everybody. */
export const knownPage = (route: RecallRoute): RecallRoute => {
  if (route.view === "welcome") return { ...route, view: "today" };
  return VIEWS.has(route.view) ? route : { ...route, view: NOT_FOUND };
};
