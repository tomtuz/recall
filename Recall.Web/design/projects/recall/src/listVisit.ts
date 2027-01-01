import { createContext, type RefObject, useContext, useLayoutEffect, useMemo } from "react";

let serial = 0;
type Place = { top: number; reset: unknown };
type Visit = {
  route: string;
  places: Map<string, Place>;
  drawn: Map<string, number>;
  keep: () => void;
};

export const ListVisit = createContext<Visit | null>(null);

// The history entry gets only an identifier, once the user scrolls. A new visit to
// the same course has a new entry. Position data never outlives the signed-in viewer.
export function useListVisit(route: string, viewer: string | number | undefined) {
  const cache = useMemo(() => ({ viewer, entries: new Map<string, Visit>() }), [viewer]);
  return useMemo(() => {
    const { entries } = cache;
    const saved = entries.get(history.state?.recallList);
    if (saved?.route === route) return saved;
    const hash = location.hash;
    let registered = false;
    const visit: Visit = {
      route,
      places: new Map(),
      drawn: new Map(),
      keep() {
        if (registered || hash !== location.hash) return;
        registered = true;
        const id = `${performance.timeOrigin}/${++serial}`;
        try {
          history.replaceState({ ...history.state, recallList: id }, "");
        } catch {
          return; // A restricted or rate-limited history must not break scrolling.
        }
        entries.set(id, visit);
        if (entries.size > 64) entries.delete(entries.keys().next().value ?? "");
      },
    };
    return visit;
  }, [cache, route]);
}

export function useListPosition(
  view: RefObject<HTMLElement | null>,
  name: string | undefined,
  reset: unknown,
  heldUntil: RefObject<number>,
  last: RefObject<unknown>,
) {
  const visit = useContext(ListVisit);
  useLayoutEffect(() => {
    const box = view.current;
    if (!name || !visit || !box || box.closest("[data-beside]")) return;
    let active = true;
    const place = visit.places.get(name);
    if (place && place.reset === reset && place.top > 0) {
      // The parent dialog opens in its layout effect. Its list has no height until then.
      heldUntil.current = 0;
      last.current = reset;
      queueMicrotask(() => {
        if (active) box.scrollTop = place.top;
      });
    }
    const save = () => {
      if (box.scrollTop > 0) visit.keep();
      visit.places.set(name, { top: box.scrollTop, reset });
    };
    box.addEventListener("scroll", save, { passive: true });
    return () => {
      active = false;
      box.removeEventListener("scroll", save);
    };
  }, [view, name, reset, visit, heldUntil, last]);
}
