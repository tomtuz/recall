import {
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { useListPosition } from "../listVisit.ts";
import styles from "./ScrollArea.module.css";

const LEAST = 32; // the thumb never gets too small to grab
const AFTER = 700; // ms a phone's thumb stays once the content stands still
const HOLD = 150; // ms without a move, and a glide from before is over
const SCROLL_KEYS = new Set(["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "]);

/** Says on the area what is hidden (`data-scrolls`, `data-above`, `data-below`) and keeps the
 *  thumb at its place; `data-moving` while a finger's scroll goes on (a phone's thumb shows then). Written to the elements, not to state: a scroll draws nothing anew. */
function useThumb(
  area: RefObject<HTMLDivElement | null>,
  view: RefObject<HTMLDivElement | null>,
  thumb: RefObject<HTMLSpanElement | null>,
  lastScrollTop: RefObject<number>,
  maybeScrolled: RefObject<boolean>,
  heldUntil: RefObject<number>,
) {
  const [scrolls, setScrolls] = useState(false);
  // layout: let go together with the elements
  useLayoutEffect(() => {
    const box = view.current;
    if (!box) return undefined;
    let canScroll = false;
    let height = -1;
    let offset = -1;
    const place = () => {
      if (!thumb.current || !area.current) return;
      const { scrollTop, scrollHeight, clientHeight } = box;
      const hidden = scrollHeight - clientHeight;
      // Only what goes on fades out. Read the foot before touching the thumb or masks.
      const foot = box.querySelector("[data-page-end]")?.getBoundingClientRect();
      const ends = foot && foot.top < box.getBoundingClientRect().bottom;
      lastScrollTop.current = scrollTop;
      maybeScrolled.current = false;
      const size = Math.max(LEAST, (clientHeight / Math.max(1, scrollHeight)) * clientHeight);
      const at = hidden > 0 ? (scrollTop / hidden) * (clientHeight - size) : 0;
      if (height !== size) thumb.current.style.height = `${size}px`;
      if (offset !== at) thumb.current.style.transform = `translateY(${at}px)`;
      height = size;
      offset = at;
      area.current.toggleAttribute("data-above", scrollTop > 1);
      area.current.toggleAttribute("data-below", !ends && scrollTop < hidden - 1);
      const overflowing = hidden > 1;
      if (canScroll !== overflowing) {
        canScroll = overflowing;
        setScrolls(canScroll);
      }
    };
    // only what somebody scrolls shows it, not a page put back at its place
    let byHand = false;
    let rest: ReturnType<typeof setTimeout> | undefined;
    const still = () => {
      byHand = false;
      area.current?.removeAttribute("data-moving");
    };
    const moved = () => {
      // a glide from before the reset goes on by itself: it ends at the top
      if (box.scrollTop > 0 && performance.now() < heldUntil.current) {
        heldUntil.current = performance.now() + HOLD;
        box.scrollTop = 0;
      }
      place();
      if (!byHand) return;
      area.current?.toggleAttribute("data-moving", true);
      clearTimeout(rest);
      rest = setTimeout(still, AFTER);
    };
    const markWheel = (event: WheelEvent) => {
      heldUntil.current = 0;
      byHand = canScroll;
      if (canScroll && event.deltaY > 0) maybeScrolled.current = true;
    };
    const markTouch = () => {
      heldUntil.current = 0;
      byHand = canScroll;
      if (canScroll) maybeScrolled.current = true;
    };
    const markKey = (event: KeyboardEvent) => {
      if (!canScroll || !SCROLL_KEYS.has(event.key)) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      heldUntil.current = 0;
      maybeScrolled.current = true;
    };
    let frame: number | undefined;
    let placed = false;
    // Told first once the browser has laid the page out, still before it is painted. Measured at
    // once, the whole new page would be laid out in the middle of a page change.
    const sizes = new ResizeObserver(() => {
      if (!placed) {
        placed = true;
        flushSync(place);
        return;
      }
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        place();
      });
    });
    sizes.observe(box);
    if (box.firstElementChild) sizes.observe(box.firstElementChild);
    box.addEventListener("scroll", moved, { passive: true });
    box.addEventListener("wheel", markWheel, { passive: true });
    box.addEventListener("touchmove", markTouch, { passive: true });
    box.addEventListener("keydown", markKey, { passive: true });
    return () => {
      sizes.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
      clearTimeout(rest);
      box.removeEventListener("scroll", moved);
      box.removeEventListener("wheel", markWheel);
      box.removeEventListener("touchmove", markTouch);
      box.removeEventListener("keydown", markKey);
    };
  }, [area, view, thumb, lastScrollTop, maybeScrolled, heldUntil]);
  return scrolls;
}

type ScrollAreaProps = {
  label?: string;
  fit?: boolean | "wide";
  reset?: unknown;
  restore?: string;
  className?: string;
  contentClassName?: string;
  children?: ReactNode;
};

/** A part of the page that scrolls by itself, so the page never does. Its thumb lies over the
 *  edge in the theme's colour and takes no room: nothing moves when it comes or goes.
 *  fit: what is inside has a list of its own and is as tall as the area; "wide": only where
 *  there is room for that, on a phone all of it scrolls as one. reset: another value
 *  starts at the top again. */
export default function ScrollArea({
  label = undefined,
  fit = false,
  reset = undefined,
  restore = undefined,
  className = "",
  contentClassName = "",
  children,
}: ScrollAreaProps) {
  const area = useRef<HTMLDivElement | null>(null);
  const view = useRef<HTMLDivElement | null>(null);
  const thumb = useRef<HTMLSpanElement | null>(null);
  const lastScrollTop = useRef(0);
  const maybeScrolled = useRef(false);
  const heldUntil = useRef(0);
  const scrolls = useThumb(area, view, thumb, lastScrollTop, maybeScrolled, heldUntil);

  const last = useRef(reset);
  useListPosition(view, restore, reset, heldUntil, last);
  useEffect(() => {
    if (last.current === reset) return;
    last.current = reset;
    // Skip forced layout flush when cached state says we are already at the top with no pending scroll input.
    if ((lastScrollTop.current === 0 && !maybeScrolled.current) || !view.current) return;
    view.current.scrollTop = 0;
    heldUntil.current = performance.now() + HOLD;
    lastScrollTop.current = 0;
    maybeScrolled.current = false;
  }, [reset]);

  const drag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const box = view.current;
    const grip = thumb.current;
    if (!box || !grip) return;
    const track = event.currentTarget;
    const { top } = track.getBoundingClientRect();
    const size = grip.offsetHeight;
    const grabbed = event.target === grip;
    const held = grabbed ? event.clientY - grip.getBoundingClientRect().top : size / 2;
    const follow = (e: PointerEvent | ReactPointerEvent) => {
      const room = box.clientHeight - size;
      if (room <= 0) return;
      const hidden = box.scrollHeight - box.clientHeight;
      const next = Math.max(0, Math.min(hidden, ((e.clientY - top - held) / room) * hidden));
      heldUntil.current = 0;
      box.scrollTop = next;
      lastScrollTop.current = next;
      maybeScrolled.current = false;
    };
    follow(event);
    track.setPointerCapture(event.pointerId);
    track.addEventListener("pointermove", follow);
    track.addEventListener(
      "lostpointercapture",
      () => track.removeEventListener("pointermove", follow),
      { once: true },
    );
  };
  return (
    <div
      ref={area}
      className={`${styles.area} ${className}`.trim()}
      data-scrolls={scrolls || undefined}
    >
      <div
        ref={view}
        className={styles.view}
        data-scroll-view=""
        data-list={restore}
        // the arrow keys scroll it, once there is something to scroll
        tabIndex={scrolls ? 0 : undefined}
        {...(label && { role: "region", "aria-label": label })}
      >
        <div
          className={`${styles.content} ${contentClassName}`.trim()}
          data-fit={fit === true ? "always" : fit || undefined}
        >
          {children}
        </div>
      </div>
      <div className={styles.track} aria-hidden="true" onPointerDown={drag}>
        <span ref={thumb} className={styles.thumb} />
      </div>
    </div>
  );
}
