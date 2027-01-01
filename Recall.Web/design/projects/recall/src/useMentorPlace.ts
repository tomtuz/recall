// Where the mentor lies: a free part of each page (mentorSpot.ts) until somebody drags it; then
// there, on every page, kept in this browser as a share of the window. docked: an icon that
// always keeps to the left or the right edge, a little of it past the edge.
import { type RefObject, useCallback, useLayoutEffect, useRef, useState } from "react";
import { freeEdge, freeSpot, inTheWay, riseOf, sideOf, taken, unsettled } from "./mentorSpot.ts";
import { recall, remember } from "./persist.ts";

const EDGE = 8;
const TUCKED = -3;
const AGAIN = 50; // ms between two looks at a page that is still loading
const PATIENCE = 30; // looks to wait for its pictures
const AFTER = 450; // ms after a press, when an answer or the next card stands
const POP: Keyframe[] = [
  { opacity: 0, scale: 0.7 },
  { opacity: 1, scale: 1 },
];
const hold = (value: number, room: number, edge = EDGE) =>
  Math.min(Math.max(edge, value), Math.max(edge, room - edge));

type Point = [number, number];
type Side = ReturnType<typeof sideOf>;
type Rise = ReturnType<typeof riseOf>;

export default function useMentorPlace(
  root: RefObject<HTMLElement | null>,
  page: string,
  on: boolean,
  docked = false,
) {
  const key = docked ? "mentor-side" : "mentor-at";
  const edge = docked ? TUCKED : EDGE;
  const [kept, setKept] = useState<Point | null>(() => (on ? recall<Point | null>(key) : null));
  const [lies, setLies] = useState<{ at: Point; side: Side; rise: Rise } | null>(null);
  const at = lies?.at ?? null;
  const [dragging, setDragging] = useState(false);
  const dragged = useRef(false);
  const gliding = useRef(false);
  const last = useRef<Point | null>(null);
  const letGo = useRef<(() => void) | null>(null); // ends a drag without keeping its place
  useLayoutEffect(() => () => letGo.current?.(), []);

  const room = useCallback(() => {
    const el = root.current;
    const w = el?.offsetWidth ?? 0;
    const h = el?.offsetHeight ?? 0;
    const tabs =
      el?.closest("[data-palette]")?.querySelector<HTMLElement>("[data-tabs]")?.offsetHeight ?? 0;
    return { w, h, x: innerWidth - w, y: innerHeight - h - tabs };
  }, [root]);
  const put = useCallback(
    (x: number, y: number) => {
      const { x: right, y: bottom, w, h } = room();
      const next: Point = [hold(x, right, edge), hold(y, bottom)];
      // measured here, never while drawing: that lays out the whole page each time
      setLies({ at: next, side: sideOf(next[0], w), rise: riseOf(next[1], h) });
    },
    [room, edge],
  );
  const keep = useCallback(
    (x: number, y: number) => {
      const { x: right, y: bottom } = room();
      // a window smaller than the mentor has no share to keep
      const across = right > 0 ? hold(x, right) / right : 0;
      const down = bottom > 0 ? hold(y, bottom) / bottom : 0;
      const share: Point = [docked ? Math.round(across) : across, down];
      setKept(share);
      remember(key, share);
    },
    [room, docked, key],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: another page has another free part.
  useLayoutEffect(() => {
    if (!on) return undefined;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let looks = 0;
    const settle = () => {
      if (!active || !root.current) return;
      const { w, h, x, y } = room();
      // docked at the far side: past the edge, put() holds it
      if (kept) return put(kept[0] * (docked ? 2 : 1) * x, kept[1] * y);
      const look = root.current.closest("[data-palette]");
      if (!look) return undefined;
      const drawn = look.querySelector("main :is(h1, h2, button)");
      if (!drawn || look.querySelector("main [aria-busy='true']")) return later();
      if (looks++ < PATIENCE && unsettled(look)) return later();
      const bar = look.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
      const top = bar < innerHeight / 3 ? bar : 0;
      if (docked) return put(edge, freeEdge(taken(look), w, h, top));
      const spot = freeSpot(taken(look), w, h, top);
      return put(spot.x, spot.y);
    };
    const later = () => {
      if (!active) return;
      clearTimeout(timer);
      timer = setTimeout(settle, AGAIN);
    };
    // on a phone a press may bring buttons to where it lies: then it makes room
    const pressed = () => {
      if (!active) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        const here = root.current;
        if (!active || !here || kept || document.querySelector("dialog:modal")) return;
        const palette = here.closest("[data-palette]");
        if (!palette) return;
        const found = taken(palette);
        if (!inTheWay(found, here.getBoundingClientRect())) return;
        gliding.current = true;
        settle();
      }, AFTER);
    };
    // its first place is looked for after the page is drawn: measuring it sooner lays it out twice
    let first = 0;
    if (last.current) settle();
    else
      first = requestAnimationFrame(() => {
        timer = setTimeout(settle);
      });
    window.addEventListener("resize", later);
    if (docked) document.addEventListener("click", pressed);
    // Swiping Study navigation into view shifts the buttons without a click or window resize.
    const tabs = docked && root.current?.closest("[data-palette]")?.querySelector("[data-tabs]");
    const observer =
      tabs && typeof ResizeObserver !== "undefined" ? new ResizeObserver(later) : null;
    if (tabs) observer?.observe(tabs);
    return () => {
      active = false;
      observer?.disconnect();
      cancelAnimationFrame(first);
      clearTimeout(timer);
      window.removeEventListener("resize", later);
      document.removeEventListener("click", pressed);
    };
  }, [on, page, kept, room, put, root, docked, edge]);

  useLayoutEffect(() => {
    if (!at || !root.current) return;
    const el = root.current;
    const from = last.current;
    last.current = at;
    el.style.transition = gliding.current ? "" : "none";
    el.style.translate = `${at[0]}px ${at[1]}px`;
    // a new place on another page: it appears there, it never crosses the screen
    const far = from && Math.hypot(at[0] - from[0], at[1] - from[1]) > 60;
    if (
      far &&
      !gliding.current &&
      !dragged.current &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      el.animate(POP, { duration: 240, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
    gliding.current = false;
  }, [at, root]);

  function grab(event: React.PointerEvent<HTMLElement>) {
    if (!on || event.button !== 0 || !root.current) return;
    dragged.current = false;
    const grip = event.currentTarget;
    const box = root.current.getBoundingClientRect();
    const from: Point = [box.left - event.clientX, box.top - event.clientY];
    const [x0, y0] = [event.clientX, event.clientY];
    let lastPt: Point = [x0, y0];
    let still: ReturnType<typeof setTimeout> | undefined;
    const swing = (deg: number) => root.current?.style.setProperty("--swing", `${deg}deg`);
    const follow = (e: PointerEvent) => {
      if (!dragged.current && Math.hypot(e.clientX - x0, e.clientY - y0) < 5) return;
      if (!dragged.current) {
        dragged.current = true;
        try {
          grip.setPointerCapture(event.pointerId);
        } catch {
          // the pointer is gone already: the window still hears the moves
        }
        setDragging(true);
      }
      swing(Math.max(-13, Math.min(13, (e.clientX - lastPt[0]) * 1.1)));
      clearTimeout(still);
      still = setTimeout(() => swing(0), 90);
      lastPt = [e.clientX, e.clientY];
      put(from[0] + lastPt[0], from[1] + lastPt[1]);
    };
    const end = () => {
      letGo.current = null;
      window.removeEventListener("pointermove", follow);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      clearTimeout(still);
    };
    const stop = () => {
      end();
      if (!dragged.current) return;
      setDragging(false);
      gliding.current = docked; // it slides to the nearer edge
      keep(from[0] + lastPt[0], from[1] + lastPt[1]);
    };
    letGo.current?.();
    letGo.current = end;
    window.addEventListener("pointermove", follow);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }

  function nudge(event: React.KeyboardEvent<HTMLElement>) {
    const step: Record<string, Point> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const by = step[event.key];
    if (!by || !at) return;
    event.preventDefault();
    gliding.current = true;
    keep(at[0] + by[0] * (docked ? innerWidth : 24), at[1] + by[1] * 24);
  }

  return {
    ready: Boolean(at),
    dragging,
    grab,
    nudge,
    moved: Boolean(kept),
    // the click that ends a drag is not a press
    wasDragged: () => {
      const was = dragged.current;
      dragged.current = false;
      return was;
    },
    home: () => {
      gliding.current = true;
      setKept(null);
      remember(key, null);
    },
    side: lies?.side ?? "right",
    rise: lies?.rise ?? "up",
  };
}
