// Hash-based routing under #/recall?view=...&course=...&topic=... without an external router.
import { startTransition, useEffect, useState } from "react";
import { resolveDesign, watchDefaults } from "./headerDefaults.ts";
import { remember } from "./persist.ts";
import softly from "./softly.ts";

const BASE = "#/recall";
// a painted theme, its choice for each page and the fonts travel along with every link
const LOOKS = ["design", "fonts", "today", "library", "study", "editor", "nightBg"];

const LOOK_PARAMS = new RegExp(`\\b(${LOOKS.join("|")})=[^&]*`, "g");

/** Two addresses of one page, whatever looks they name. */
export const samePage = (a: string, b: string): boolean => {
  const page = (url: string) => url.split("#")[1]?.replace(LOOK_PARAMS, "").replace(/[?&]+/g, "&");
  return page(a) === page(b);
};

export type RecallRoute = {
  view: string;
  course: number | null;
  topic: number | null;
  card: number | null;
  find: string | null;
  /** a deck only looked through: no ratings, nothing kept */
  only?: boolean;
  looks: Record<string, string | undefined>;
  key: string;
};

type RouteParams = Record<string, string | number | null | undefined>;

function looksNow(): Record<string, string> {
  const p = new URLSearchParams(globalThis.location?.hash.split("?")[1] ?? "");
  return Object.fromEntries(
    LOOKS.filter((key) => p.get(key)).map((key) => [key, p.get(key) ?? ""]),
  );
}

export function href(view: string, params: RouteParams = {}): string {
  const query = new URLSearchParams({
    ...looksNow(),
    view,
    ...Object.fromEntries(
      Object.entries(params)
        .filter(([, v]) => v != null)
        .map(([k, v]) => [k, String(v)]),
    ),
  });
  return `${BASE}?${query}`;
}

function read(): RecallRoute {
  const [, search = ""] = window.location.hash.split("?");
  const p = new URLSearchParams(search);
  const num = (key: string) => Number(p.get(key)) || null;
  const looks: Record<string, string | undefined> = looksNow();
  looks.design = resolveDesign(looks.design);
  return {
    view: p.get("view") || "today",
    course: num("course"),
    topic: num("topic"),
    card: num("card"),
    find: p.get("find"),
    only: p.get("only") === "look",
    looks,
    key: window.location.hash,
  };
}

/** Studying a deck without rating it, to see what cards it has. */
export const lookHref = (course: number | string) => href("study", { course, only: "look" });

export function useRecallRoute(): RecallRoute {
  const [route, setRoute] = useState(read);
  useEffect(
    () =>
      watchDefaults(() => {
        const next = read();
        setRoute((current) => (current.looks.design === next.looks.design ? current : next));
      }),
    [],
  );
  useEffect(() => {
    // a screen that loads on demand replaces the current one once it is here
    const onChange = (event: HashChangeEvent) => {
      const next = read();
      // the same page in another theme or font fades over; another page brings its own entrance
      if (next.looks.design && samePage(event.oldURL, event.newURL)) softly(() => setRoute(next));
      else startTransition(() => setRoute(next));
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

export const go = (view: string, params?: RouteParams | false | null): void => {
  window.location.hash = href(view, params || {}).slice(1);
};

/** The account a link asks for (…&as=moderator), once: it is taken out of the address. */
export function takeAccount(): string | null {
  const [path, search = ""] = window.location.hash.split("?");
  const query = new URLSearchParams(search);
  const as = query.get("as");
  if (!as) return null;
  query.delete("as");
  window.history.replaceState(window.history.state, "", `${path}?${query}`);
  return as;
}

/** Shows the same page in other looks: `looks` are the design, the fonts and the choice for each
 *  page; one without a value is left out. With the settings open on a phone the address changes in
 *  place: a new step would end their own step for Back, and they would close (useSettingsWindow.ts). */
export function wear(looks: Record<string, string | undefined>): void {
  const query = new URLSearchParams(window.location.hash.split("?")[1] ?? "");
  for (const key of LOOKS) query.delete(key);
  const worn = Object.entries(looks).filter((pair): pair is [string, string] => Boolean(pair[1]));
  const next = new URLSearchParams([...worn, ...query]);
  if (!window.history.state?.recallSettings) {
    window.location.hash = `${BASE}?${next}`;
    return;
  }
  const oldURL = window.location.href;
  window.history.replaceState(
    window.history.state,
    "",
    `${window.location.hash.split("?")[0]}?${next}`,
  );
  const newURL = window.location.href;
  if (newURL !== oldURL)
    window.dispatchEvent(new HashChangeEvent("hashchange", { oldURL, newURL }));
}

/** The same page in another theme, kept for the next visit. Returns whether it could be kept. */
export function wearDesign(design: string): boolean {
  const kept = remember("design", design);
  wear({ design });
  return kept;
}
