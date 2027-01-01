import { type RefObject, useLayoutEffect, useRef } from "react";
import { go } from "../route.ts";
import { type SwipePage, swipeTo } from "../swipePages.ts";
import { scrollsAside } from "./useSwipeAway.ts";

const TURN = 10; // px a finger goes before its direction counts
const EDGE = 24; // Safari owns back and forward gestures that start here
const PART = 0.25; // of the width: let go past it and the page turns
const FLICK = 0.4; // px per ms: a quick one turns sooner
const COVER = 90; // ms the copy that slid in stays over its real page: a phone shows that one unpainted
const LATE = 1500; // ms: a page that never came gives the old one back
const OUT: KeyframeAnimationOptions = { duration: 130, easing: "ease-out", fill: "forwards" };
const IN = { duration: 260, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };
// starts 2.5 times as fast as its average: a page let go of runs on at the finger's own speed
const ON = { easing: "cubic-bezier(0.2, 0.5, 0.3, 1)", fill: "forwards" as const };
const START = 2.5;
const OWN =
  "dialog, input, textarea, select, video, audio, iframe, [role='slider'], [role='menu'], [contenteditable='true'], [data-no-swipe]";
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function safariHistory() {
  const { userAgent: ua, maxTouchPoints } = navigator;
  const ios = /iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  return (
    ios &&
    /Version\/.*Safari\//.test(ua) &&
    !(navigator as Navigator & { standalone?: boolean }).standalone &&
    !matchMedia("(display-mode: standalone)").matches
  );
}

type Touch = {
  x: number;
  y: number;
  /** where the page stood when the finger came: not in its place if it was still sliding */
  base: number;
  /** it stopped a sliding page: that was no press on what lies under it */
  caught?: boolean;
  dx: number;
  way: number;
  path: [number, number][];
};
/** The pages lie side by side and move as one row: `at` is the page `dx` counts from. It is ahead
 *  of the open page from the moment one is let go of until that one has come. Kept here while
 *  another bar may be drawn for it. */
// asked: the page whose address was asked for last, which may come while the finger is further on
let turning: { to: string; from: number; asked?: string; slide?: Slide } | null = null;
let landed = -Infinity;
/** A finger brought the page that is being put in place: its mark came along and does not slide
 *  over a second time (useSlide). */
export const byFinger = () => turning !== null;
/** A finger's page got its address a moment ago: news of that, not of somebody going elsewhere. */
export const justTurned = () => performance.now() - landed < 600;
type Slide = { runs: Animation[]; dx: number; end: number };

/** The mark goes along. Set on the two that may wear it, not on the row, which would restyle it all. */
function pull(row: HTMLElement, x: string) {
  for (const tab of row.querySelectorAll<HTMLElement>("[data-slide]"))
    if (x && tab.matches("[aria-current], [data-current]")) tab.style.setProperty("--pull", x);
    else if (tab.style.length) tab.style.removeProperty("--pull");
}

/** The row as it stands with nothing under a finger. */
function rest(row: HTMLElement) {
  pull(row, "");
  row.style.removeProperty("--gap");
  row.style.removeProperty("--turn");
  delete row.dataset.pull;
  delete row.dataset.turning;
}

/** A hidden empty slot cannot animate on the compositor and makes every slide tick restyle. */
const parts = (page: Element) => {
  const main = page.querySelector<HTMLElement>("main");
  const slot = page.querySelector<HTMLElement>("[data-thumb-slot]");
  return [...(main ? [main] : []), ...(slot?.firstElementChild ? [slot] : [])];
};

/** The page drawn beside this one (PagesBeside), once it is there. */
function drawn(page: Element, view?: string) {
  const beside = page.querySelector<HTMLElement>(`[data-beside] > [data-page="${view}"]`);
  return beside?.querySelector("main") ? beside : null;
}

type Place = [el: HTMLElement, x: (dx: number) => number];
let moved: Place[] = []; // what stands out of its place now

/** Only what is not in `next` goes back: cleared and set anew, a page is styled twice. */
function settle(next: Place[] = []) {
  const stay = new Set(next.map(([el]) => el));
  for (const [el] of moved) if (!stay.has(el)) el.style.transform = "";
  moved = next;
}

/** The page that came is there: its copy stays over it until that one is painted too. */
function uncover() {
  const copies = moved.filter(([el]) => el.closest("[data-beside]"));
  settle(copies);
  window.setTimeout(() => moved === copies && settle(), COVER);
}

const stopAll = (runs: Animation[] = []) => {
  for (const run of runs) run.cancel();
};

/** Where a page let go of stands at this moment. */
function reached({ runs, dx, end }: Slide) {
  const done = runs[0]?.effect?.getComputedTiming().progress ?? 1;
  return dx + (end - dx) * done;
}

const QUIET = { preventScroll: true };
/** Takes the focus off what has it in a page that leaves, and says what that was. */
function letGo(page: Element | null) {
  const held = document.activeElement;
  if (!held || !page?.contains(held)) return null;
  (held as HTMLElement).blur();
  return held;
}

const shift = (x: number) => `translate3d(${x}px, 0, 0)`;

/** Lets a finger move the page to the one beside it in the bottom row: the content follows over the
 *  background that stays, the page beside it follows (where it is drawn already), the row's mark
 *  goes along, and it either turns or comes back. A page still sliding can be caught again. */
export default function usePageSwipe(
  nav: RefObject<HTMLElement | null>,
  { pages, current, on }: { pages: SwipePage[]; current: string; on: boolean },
) {
  const latest = useRef({ pages, current });
  const again = useRef<(() => boolean) | null>(null); // puts everything back under the finger
  useLayoutEffect(() => {
    latest.current = { pages, current };
  });

  useLayoutEffect(() => {
    if (!turning) return;
    const { to, asked, from, slide } = turning;
    if (to !== current && asked === current && again.current?.()) return;
    turning = null;
    const row = nav.current;
    if (again.current?.()) return;
    stopAll(slide?.runs);
    if (from) settle();
    else uncover();
    if (row) {
      rest(row);
      // The mark arrived with the page. Switch the tab ink in the same paint, then allow tap fades.
      row.dataset.landed = "";
      requestAnimationFrame(() => requestAnimationFrame(() => delete row.dataset.landed));
    }
    if (still() || !from) return;
    row?.parentElement
      ?.querySelector("main")
      ?.animate([{ transform: `translateX(${from}px)` }, { transform: "none" }], IN);
  }, [nav, current]);

  useLayoutEffect(() => {
    const row = nav.current;
    const page = row?.parentElement;
    if (!on || !page) return undefined;
    const edges = safariHistory();
    let from: Touch | null = null;
    let returning: Animation[] = [];
    // told by the browser once it knows: asked for under a finger, it works the page out anew
    let [width, step] = [0, 0];
    const size = () => {
      width = page.clientWidth;
      step = row.querySelector<HTMLElement>("[data-slide]")?.offsetWidth ?? 0;
    };
    if (turning) size();
    const sizes = new ResizeObserver(size);
    sizes.observe(row);
    const main = () => page.querySelector<HTMLElement>("main");
    const index = (id: string) => latest.current.pages.findIndex((item) => item.id === id);
    /** The page a finger moves: the open one, or the one that is on its way. */
    const at = () => index(turning?.to ?? latest.current.current);
    const next = (dx: number) => swipeTo(latest.current.pages, at(), dx < 0 ? 1 : -1);
    /** How far the mark is from the open page's own place, in tabs. Round the end it runs back. */
    const mark = (dx: number) => {
      const { pages: all, current: open } = latest.current;
      const place = at() - (width ? dx / width : 0); // not measured yet: it stays
      const [a, b] = [0, 1].map((by) => {
        const to = swipeTo(all, at(), Math.floor(place) - at() + by);
        return to ? all.indexOf(to) : 0;
      });
      return a + (b - a) * (place - Math.floor(place)) - index(open);
    };

    /** Everything in sight between two places, and where it stands with the finger at `dx`. The
     *  open page is there itself, the others as they were drawn beside it. Those come with their
     *  content; the wall in them goes back as far, so it never leaves its place. */
    const places = (...between: number[]) => {
      const all: Place[] = [];
      const count = latest.current.pages.length;
      latest.current.pages.forEach((item, i) => {
        const on = (i - at() + count) % count; // so many pages on, or round the other end
        const side = [on, on - count].find((n) =>
          between.some((dx) => Math.abs(n * width + dx) < width),
        );
        if (side === undefined) return;
        const x = (dx: number) => side * width + dx;
        if (item.id === latest.current.current) {
          for (const el of parts(page)) all.push([el, x]);
          return;
        }
        const beside = drawn(page, item.view);
        const wall = beside?.firstElementChild as HTMLElement | undefined;
        if (!beside || !wall) return;
        all.push([beside, x], [wall, (dx) => -x(dx)]);
        for (const el of parts(wall)) all.push([el, x]);
      });
      // the open page out of sight, while the one that came is still being made
      if (!all.some(([el]) => el === main()))
        for (const el of parts(page)) all.push([el, () => width * 2]);
      return all;
    };
    const show = (dx: number) => {
      const away = dx !== 0 || at() !== index(latest.current.current);
      settle(away ? places(dx) : []);
      if (!away) return rest(row);
      for (const [el, x] of moved) el.style.transform = shift(x(dx));
      pull(row, `${mark(dx) * step}px`);
      if (turning?.from) return undefined;
      if (turning || drawn(page, next(dx)?.view)) return delete row.dataset.pull;
      row.style.setProperty("--gap", `${Math.abs(dx)}px`);
      row.dataset.pull = dx > 0 ? "before" : "after";
      return undefined;
    };
    // Scroll each prepared layer instead of restyling it on each move. A window is three
    // widths across. Put its child in the middle once, then change only the scroll offset.
    const marker = row.querySelector<HTMLElement>("[data-swipe-mark]");
    let frame = 0;
    let following: { side: number; layers: Place[]; origin: number; slope: number } | null = null;
    const stopTracking = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      if (!following) return;
      for (const [el] of following.layers) {
        if (el.parentElement) el.parentElement.scrollLeft = 0;
      }
      for (const [el] of following.layers) el.style.transform = "";
      delete row.dataset.follow;
      following = null;
    };
    const follow = () => {
      frame = 0;
      if (!from) return;
      const { dx } = from;
      const side = Math.sign(dx);
      if (following?.side !== side) stopTracking();
      if (!marker || !side || !step || turning) return show(dx);
      if (!following) {
        const layers = places(side);
        // The small gallery, a still loading page or another layout uses the usual transforms.
        if (
          !drawn(page, next(dx)?.view) ||
          !layers.every(([el]) =>
            el.parentElement?.matches(
              '[data-swipe-window=""], [data-swipe-window="tools"], [data-beside], [data-page]',
            ),
          )
        )
          return show(dx);
        settle();
        rest(row);
        following = {
          side,
          layers,
          origin: width - at() * step,
          slope: (mark(side * width) * step) / (side * width),
        };
        row.dataset.follow = "";
        for (const [el] of layers) el.style.transform = shift(width);
      }
      for (const [el, x] of following.layers) {
        if (el.parentElement) el.parentElement.scrollLeft = width - x(dx);
      }
      marker.scrollLeft = following.origin - following.slope * dx;
      return undefined;
    };
    /** Everything in sight goes on from `dx` to `to` together. */
    const run = (dx: number, to: number, timing: KeyframeAnimationOptions) =>
      still()
        ? []
        : places(dx, to).map(([el, x]) =>
            el.animate([{ transform: shift(x(dx)) }, { transform: shift(x(to)) }], timing),
          );
    /** The page that is on its way slides in from `dx`, then its address is asked for. */
    const arrive = (dx: number, timing: KeyframeAnimationOptions, view: string, from = 0) => {
      const turn = turning;
      if (!turn) return;
      const tracked = !!following;
      stopTracking();
      const runs = run(dx, 0, timing);
      const tab =
        tracked &&
        runs.length &&
        row.querySelector("[data-slide][aria-current], [data-slide][data-current]");
      if (tab) {
        const offset = (x: number) => ({ translate: `${mark(x) * step}px 0` });
        runs.push(tab.animate([offset(dx), offset(0)], { ...timing, pseudoElement: "::before" }));
      }
      turn.from = from;
      turn.slide = { runs, dx, end: 0 };
      row.dataset.turning = tracked ? "scroll" : "";
      if (!tracked) row.style.setProperty("--turn", `${timing.duration}ms`);
      show(0);
      let held: Element | null = null;
      const over = () => {
        if (document.activeElement === document.body) (held as HTMLElement)?.focus(QUIET);
        if (turning !== turn || turn.slide?.runs !== runs) return;
        turning = null;
        stopAll(runs);
        show(0);
      };
      const there = () => {
        if (turning !== turn || turn.slide?.runs !== runs) return;
        const open = turn.to === latest.current.current; // back where the finger began
        if (!open || turn.asked) {
          landed = performance.now();
          // the heading that has the focus goes with its page: taken out so, all is laid out twice
          held = letGo(main());
          go(view);
        }
        turn.asked = turn.to;
        if (open) over();
        else window.setTimeout(over, LATE);
      };
      if (runs[0]) runs[0].onfinish = there;
      else there();
    };
    const back = (dx: number) => {
      stopTracking();
      const view = turning && latest.current.pages[at()]?.view;
      if (view) return arrive(dx, { ...ON, duration: 200 }, view);
      const runs = dx ? run(dx, 0, { ...IN, fill: "forwards" }) : [];
      returning = runs;
      show(0);
      // the page beside is out of sight again only once it has gone back
      if (runs[0]) runs[0].onfinish = () => stopAll(runs);
      return undefined;
    };
    const leave = (dx: number, speed: number, to: SwipePage, side: number) => {
      const far = Math.abs(dx - side * width);
      const duration = Math.max(150, Math.min(300, (far * START) / Math.max(0.1, Math.abs(speed))));
      turning = { to: to.id, from: 0, asked: turning?.asked };
      // counted from the page that comes, it still has the rest of the width to go
      if (to.id === latest.current.current || drawn(page, to.view))
        return arrive(dx - side * width, { ...ON, duration }, to.view);
      return arrive(dx - side * width, OUT, to.view, -side * width);
    };
    const start = (e: TouchEvent) => {
      if (from) back(from.dx); // a second finger: they want to zoom
      from = null;
      if (e.touches.length !== 1) return;
      const { clientX: x, clientY: y } = e.touches[0];
      if (edges && (x <= EDGE || x >= window.innerWidth - EDGE)) return;
      const target = e.target as Element;
      const el = main();
      if (turning) {
        // still sliding, or there and being made: the finger has it from where it stands
        const { slide } = turning;
        if (!slide || turning.from || row.contains(target) || target.closest(OWN)) return;
        let dx = reached(slide);
        // counted from the page that is mostly in sight: else quick ones run ahead of what is seen
        const nearer = Math.abs(dx) > width / 2 && next(dx);
        if (nearer) {
          turning.to = nearer.id;
          dx -= Math.sign(dx) * width;
        }
        stopAll(slide.runs);
        slide.runs = [];
        delete row.dataset.turning;
        from = { x, y, base: dx, caught: true, dx, way: 0, path: [[e.timeStamp, x]] };
        show(dx);
        return;
      }
      stopAll(returning);
      if (!el?.contains(target) || target.closest(OWN) || scrollsAside(target, el)) return;
      from = { x, y, base: 0, dx: 0, way: 0, path: [[e.timeStamp, x]] };
    };
    const move = (e: TouchEvent) => {
      if (!from) return;
      if (e.defaultPrevented) {
        back(from.dx); // a card under the finger has a swipe of its own (useSwipeAway)
        from = null;
        return;
      }
      const { clientX, clientY } = e.touches[0];
      const [dx, dy] = [clientX - from.x, clientY - from.y];
      if (!from.way) {
        if (Math.hypot(dx, dy) < TURN) return;
        if (Math.abs(dx) < Math.abs(dy) * 1.3 || document.getSelection()?.type === "Range") {
          if (turning || from.base) back(from.dx);
          else settle(); // it scrolls the page itself, not a copy left over it
          from = null;
          return;
        }
        from.way = Math.sign(dx) * TURN;
      }
      if (e.cancelable) e.preventDefault();
      from.dx = Math.max(-width, Math.min(width, from.base + dx - from.way)); // a page at a time
      if (!next(from.dx)) from.dx *= 0.2; // no other page: it gives a little and returns
      from.path = [...from.path.slice(-5), [e.timeStamp, clientX]];
      if (!frame) frame = requestAnimationFrame(follow);
    };
    const end = (e: TouchEvent) => {
      const touch = from;
      from = null;
      if (!touch) return;
      if (touch.caught && e.cancelable) e.preventDefault();
      if (!touch.way || !touch.path.length) {
        if (turning || touch.base) back(touch.dx); // it was only stopped: it goes on
        return;
      }
      const [t, x] = touch.path[0];
      const speed = ((touch.path.at(-1)?.[1] ?? x) - x) / Math.max(1, e.timeStamp - t);
      const far = Math.abs(touch.dx) > width * PART;
      const own = touch.dx - touch.base; // the way this finger went
      const flicked = Math.abs(speed) > FLICK && speed * own > 0 && Math.abs(own) > 24;
      const way = flicked ? own : touch.dx; // each flick is a page, also from half way
      const to = next(way);
      if (to && e.type === "touchend" && (far || flicked))
        leave(touch.dx, speed, to, Math.sign(way));
      else back(touch.dx);
    };
    again.current = () => {
      stopTracking();
      if (!from && !turning) return false;
      show(from?.dx ?? 0); // sliding on to a page further: this one stays out of sight
      return true;
    };
    page.addEventListener("touchstart", start, { passive: true });
    page.addEventListener("touchmove", move, { passive: false });
    page.addEventListener("touchend", end);
    page.addEventListener("touchcancel", end);
    return () => {
      again.current = null;
      sizes.disconnect();
      stopTracking();
      if (from) show(0);
      page.removeEventListener("touchstart", start);
      page.removeEventListener("touchmove", move);
      page.removeEventListener("touchend", end);
      page.removeEventListener("touchcancel", end);
    };
  }, [nav, on]);
}
