import { type RefObject, useLayoutEffect, useRef } from "react";
import { byFinger } from "./usePageSwipe.ts";

const KEPT = 30;
const left = new Map<string, unknown>(); // where each mark stood, kept while its page changes under it
const still = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Moves `element` (or its pseudo-element) from an offset to its own place. */
function glide(
  element: Element | null | undefined,
  x: number,
  y: number,
  scale = 1,
  pseudoElement: string | undefined = undefined,
) {
  if (!element?.animate || still()) return;
  const easing = getComputedStyle(element).getPropertyValue("--rc-ease").trim() || "ease-out";
  element.animate(
    [
      { translate: `${x}px ${y}px`, scale: `${scale} 1`, transformOrigin: "0 0" },
      { translate: "0 0", scale: "1 1", transformOrigin: "0 0" },
    ],
    { duration: 300, easing, pseudoElement },
  );
}

let gone: { width?: number; height?: number; at: number } = { at: Number.NEGATIVE_INFINITY }; // the size of the card that just left, for the next one

/** Lets `ref` grow or shrink to a new height within a moment of `key` changing, instead of jumping
 *  there. `inner` is the part that scrolls: it shows no scrollbar on the way. */
export function useGrow(
  ref: RefObject<HTMLElement | null>,
  inner: RefObject<HTMLElement | null>,
  key: unknown,
) {
  const since = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key says when the content changed.
  useLayoutEffect(() => {
    since.current = performance.now();
  }, [key]);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const previous = performance.now() - gone.at < 200 ? gone : undefined;
    let width: number | undefined;
    let height = 0;
    let growing: Animation | null = null;
    let resume = 0;
    // a drawing in the answer arrives a little later than its words: watch the size itself
    const sizes = new ResizeObserver(([entry]) => {
      // Reading offsetWidth at mount lays out the whole page before its pictures have their refs.
      if (width === undefined) {
        width = Math.round(entry.borderBoxSize[0].inlineSize);
        if (previous?.width !== undefined && Math.abs(previous.width - width) < 2)
          height = previous.height ?? 0;
      }
      const from = height;
      height = Math.round(entry.borderBoxSize[0].blockSize);
      const soon = performance.now() - since.current < 600;
      if (/running|paused/.test(growing?.playState ?? "") || !from || !soon || still()) return;
      if (Math.abs(from - height) < 2) return;
      const easing = getComputedStyle(element).getPropertyValue("--rc-ease").trim() || "ease-out";
      const timing = { duration: 320, easing };
      // The first animation frame changes the observed height immediately in WebKit.
      // Resume measurement on the next frame to avoid triggering the same delivery loop.
      sizes.unobserve(element);
      resume = requestAnimationFrame(() => sizes.observe(element));
      growing = element.animate([{ height: `${from}px` }, { height: `${height}px` }], timing);
      inner.current?.animate([{ overflow: "hidden" }, { overflow: "hidden" }], timing);
      height = from;
    });
    sizes.observe(element);
    return () => {
      cancelAnimationFrame(resume);
      sizes.disconnect();
      gone = { width, height, at: performance.now() };
    };
  }, [ref, inner]);
}

const FAR = 160; // a line from further away only fades in on the last stretch

/** Lets the lines of a list glide to their new places when it is sorted, narrowed or loses one;
 *  a new line comes in after the one above it. Lines carry `data-line={id}`. The list's first lines
 *  just stand there, and lines out of sight never move: every moving line costs a layer. */
export function useLines(list: RefObject<HTMLElement | null>) {
  const places = useRef(new Map<string | undefined, number>());
  // a list in a dialog has no places until that opens, and other ones after a resize
  useLayoutEffect(() => {
    const box = list.current;
    if (!box) return undefined;
    const sizes = new ResizeObserver(() => {
      if (!list.current?.offsetHeight) return;
      for (const el of list.current.children) {
        const html = el as HTMLElement;
        places.current.set(html.dataset.line, html.offsetTop);
      }
    });
    sizes.observe(box);
    return () => sizes.disconnect();
  }, [list]);
  useLayoutEffect(() => {
    const box = list.current;
    if (!box) return;
    const was = places.current;
    const now = new Map<string | undefined, number>();
    let fresh = 0;
    // read every place first: a started movement would not change offsetTop, but a layout costs
    const lines = [...box.children].map((el) => {
      const html = el as HTMLElement;
      return [html, html.dataset.line, html.offsetTop] as const;
    });
    if (box.offsetHeight) for (const [, id, top] of lines) now.set(id, top);
    places.current = now;
    if (!was.size || still() || !lines[0]?.[0].animate) return;
    const view = box.closest("[data-scroll-view]") ?? box;
    const above = view.scrollTop - FAR;
    const below = view.scrollTop + view.clientHeight;
    const easing = getComputedStyle(box).getPropertyValue("--rc-ease").trim();
    for (const [el, id, top] of lines) {
      const by = was.has(id) ? (was.get(id) ?? top) - top : null;
      if (by === 0 || top < above || top > below) continue;
      const from =
        by === null
          ? { opacity: 0, transform: "translateY(0.75rem)" }
          : {
              opacity: Math.abs(by) > FAR ? 0 : 1,
              transform: `translateY(${Math.max(-FAR, Math.min(FAR, by))}px)`,
            };
      el.animate([from, { opacity: 1, transform: "none" }], {
        duration: 260,
        delay: by === null ? Math.min(fresh++, 10) * 14 : 0,
        easing: easing || "ease-out",
        fill: "backwards",
      });
    }
  });
}

/** Slides the chosen item's mark (its pseudo-element) over from the last choice. Items carry
 *  `data-slide={id}`; `name` is the memory shared by a bar that is drawn anew on each page. */
export default function useSlide(
  root: RefObject<HTMLElement | null>,
  name: string,
  id: unknown,
  pseudo = "::after",
) {
  useLayoutEffect(() => {
    const item = (of: unknown) =>
      root.current?.querySelector(`[data-slide="${CSS.escape(String(of))}"]`);
    const was = left.get(name);
    left.delete(name);
    // after a swipe the mark stands there already: measured then, the whole new page is laid out
    const from = was !== undefined && was !== id && !byFinger() ? item(was) : null;
    const to = from && item(id);
    if (to) {
      const a = from.getBoundingClientRect();
      const b = to.getBoundingClientRect();
      // a hidden bar has no size, and nothing to show
      if (b.width) glide(to, a.left - b.left, a.top - b.top, a.width / b.width, pseudo);
    }
    return () => {
      left.set(name, id);
      // most names are one row's own: gone with it, never asked for again
      if (left.size > KEPT) left.delete(left.keys().next().value ?? "");
    };
  }, [root, name, id, pseudo]);
}
