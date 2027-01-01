import { type RefObject, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ListVisit } from "../listVisit.ts";

const STEP = 20; // lines
const AHEAD = 300; // px below the view that are drawn already

function scrollRootOf(el: Element | null): Element | null {
  for (let at = el?.parentElement; at; at = at.parentElement) {
    if (!at.matches("[data-scroll-view], [data-sheet], dialog")) continue;
    if (
      /(auto|scroll)/.test(getComputedStyle(at).overflowY) &&
      at.scrollHeight > at.clientHeight + 1
    )
      return at;
  }
  return null;
}

/** Draws a long list as far as it is scrolled: `[count, rest]`, the lines to draw now and the ref
 *  of an empty element after them that keeps the room of the others. */
export default function useMore<T extends HTMLElement = HTMLDivElement>(
  total: number,
  active = true,
  list?: string,
): [number, RefObject<T | null>] {
  const visit = useContext(ListVisit);
  const [loaded, setCount] = useState(STEP);
  const count = Math.max(loaded, (list && visit?.drawn.get(list)) || STEP);
  useLayoutEffect(() => {
    if (list && active) visit?.drawn.set(list, count);
  }, [visit, list, count, active]);
  const rest = useRef<T | null>(null);
  // a new observer reports at once, so a jump far down goes on until the view is filled
  useEffect(() => {
    if (!active || count >= total || typeof IntersectionObserver === "undefined") return undefined;
    if (rest.current?.closest("[data-beside]")) return undefined;
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        const { top, height } = entry.boundingClientRect;
        if (!entry.rootBounds || height <= 0) return;
        // how far the view reaches into the empty room, in lines
        const into = ((entry.rootBounds.bottom - top) / height) * (total - count);
        setCount((current) => Math.max(count, current) + Math.max(STEP, Math.ceil(into)));
      },
      { root: scrollRootOf(rest.current), rootMargin: `0px 0px ${AHEAD}px` },
    );
    if (rest.current) near.observe(rest.current);
    return () => near.disconnect();
  }, [active, count, total]);
  return [Math.min(count, total), rest];
}

/** Measures rendered row pitch before the spacer so placeholder height matches phone and PC. */
export function useRestHeight(
  rest: RefObject<HTMLElement | null>,
  drawn: number,
  remaining: number,
  fallbackRem: number,
  active = true,
): string {
  const [pitch, setPitch] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = rest.current;
    if (!active || !el || remaining <= 0 || drawn < 2 || el.closest("[data-beside]"))
      return undefined;
    const measure = () => {
      const prev = el.previousElementSibling;
      const list = prev?.tagName === "UL" ? prev : el.parentElement;
      const first = list?.firstElementChild;
      if (!list || !first || first === el) return;
      const end =
        prev?.tagName === "UL"
          ? prev.getBoundingClientRect().bottom
          : el.getBoundingClientRect().top;
      const span = end - first.getBoundingClientRect().top;
      if (span > 0) setPitch(span / drawn);
    };
    measure();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (ro && el.parentElement) ro.observe(el.parentElement);
    return () => ro?.disconnect();
  }, [active, drawn, remaining, rest]);
  if (remaining <= 0) return "0px";
  return pitch ? `${Math.round(remaining * pitch)}px` : `${remaining * fallbackRem}rem`;
}
