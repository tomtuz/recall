import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";

const TURN = 8; // px a finger goes before its direction counts
const PART = 0.28; // of the width: let go past it and the card leaves
const FLICK = 0.45; // px per ms: a quick one leaves sooner
const TAP = 450; // ms
const MOST = 250; // elements: copying a larger card stalls mobile GPUs
const OWN =
  "a, button, input, textarea, select, summary, video, audio, iframe, [role='button'], [role='radio'], [contenteditable='true']";
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const DESKTOP = "(width > 40rem) and (height > 30rem)";
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** True when a desktop click landed on a native scrollbar track rather than card content. */
function onScrollbar(e: MouseEvent) {
  const el = e.target;
  if (!(el instanceof HTMLElement)) return false;
  const rect = el.getBoundingClientRect();
  const hasV = el.scrollHeight > el.clientHeight + 1 && el.offsetWidth > el.clientWidth;
  const hasH = el.scrollWidth > el.clientWidth + 1 && el.offsetHeight > el.clientHeight;
  if (hasV && e.clientX >= rect.left + el.clientLeft + el.clientWidth) return true;
  if (hasH && e.clientY >= rect.top + el.clientTop + el.clientHeight) return true;
  return false;
}

/** Something between the finger and the card that scrolls to the side by itself: code, a table. */
export function scrollsAside(el: Element | null, root: Element) {
  for (let at = el; at && at !== root; at = at.parentElement)
    if (at.scrollWidth > at.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(at).overflowX))
      return true;
  return false;
}

/** A picture of the card, laid exactly over it: it flies out while the next card stands there. */
function pictureOf(card: HTMLElement) {
  if (card.getElementsByTagName("*").length > MOST || card.querySelectorAll("img").length >= 4)
    return null;
  const ghost = card.cloneNode(true) as HTMLElement;
  for (const el of ghost.querySelectorAll("[id]")) el.removeAttribute("id");
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  Object.assign(ghost.style, {
    position: "absolute",
    zIndex: "3",
    boxSizing: "border-box",
    left: `${card.offsetLeft}px`,
    top: `${card.offsetTop}px`,
    width: `${card.offsetWidth}px`,
    height: `${card.offsetHeight}px`,
    margin: "0",
    pointerEvents: "none",
  });
  return ghost;
}

/** Where the cards beside it wait in the same place (CardSlots): the place of the one shown. */
const slotIn = (box: HTMLElement) =>
  box.querySelector<HTMLElement>(":scope > [data-slot]:not([data-wait])");
const cardIn = (box: HTMLElement) => (slotIn(box) ?? box).firstElementChild as HTMLElement | null;
/** The composited layer moved during a drag: the slot itself in CardSlots (already GPU-promoted),
 *  or the card directly when used standalone. */
const layerIn = (box: HTMLElement) => slotIn(box) ?? cardIn(box);
const cardBounds = (box: HTMLElement): HTMLElement | null => {
  const inner = cardIn(box);
  if (!inner) return null;
  return inner.tagName === "ARTICLE"
    ? inner
    : (inner.querySelector<HTMLElement>("article") ?? inner);
};
const isRevealed = (bounds: Element) =>
  Boolean(bounds.querySelector("[data-answer-start], [aria-label='Hide the answer']"));

/** Entrances that would only hold back what is already there. */
const settle = (el: Element | null) => {
  for (const run of el?.getAnimations({ subtree: true }) ?? []) run.cancel();
};

type SwipeOptions = {
  onAway?: () => void;
  onBack?: (() => void) | null;
  onTap?: ((at: Element) => void) | null;
  enabled?: boolean;
};

type TouchState = {
  x: number;
  y: number;
  at: number;
  dx: number;
  free: boolean;
  own: boolean;
  aside?: number;
  width?: number;
  path: Array<[number, number]>;
};

/** Lets a finger push the first child of `root` off to a side: it follows, and either leaves
 *  (onAway) or comes back. The next card is there the moment it is let go. With onBack the right side is the way back to the card before, null
 *  while there is none. onTap: a short touch that hit nothing of its own. */
export default function useSwipeAway(
  root: RefObject<HTMLElement | null>,
  { onAway, onBack, onTap, enabled = true }: SwipeOptions,
) {
  const latest = useRef<SwipeOptions>({});
  useLayoutEffect(() => {
    latest.current = { onAway, onBack, onTap, enabled };
  }, [onAway, onBack, onTap, enabled]);
  useEffect(() => {
    const box = root.current;
    if (!box) return undefined;
    let from: TouchState | null = null; // the touch: where, when, whether it goes sideways
    let tapped = 0;
    const leads = (dx: number) =>
      dx > 0 && latest.current.onBack !== undefined ? latest.current.onBack : latest.current.onAway;
    let words: HTMLElement[] = [];
    let lastFar = -1;
    let near: Element | null = null; // the card it goes to, already drawn: seen under this one
    const setWordProgress = (dx: number, width: number) => {
      if (!words.length) return;
      const far = dx ? Math.min(1, Math.abs(dx) / (width * PART)) : 0;
      const snapped = Math.round(far * 50) / 50;
      if (snapped === lastFar && dx !== 0) return;
      lastFar = snapped;
      const side = dx > 0 ? "right" : "left";
      const opacity = dx ? String(Math.max(0, Math.min(1, snapped * 1.4 - 0.4))) : "";
      const scale = dx
        ? `scale3d(${(0.85 + snapped * 0.15).toFixed(3)}, ${(0.85 + snapped * 0.15).toFixed(3)}, 1)`
        : "";
      for (const word of words) {
        if (!dx || word.dataset.on === side) {
          word.style.opacity = opacity;
          word.style.transform = scale;
        } else if (word.style.opacity) {
          word.style.opacity = "";
          word.style.transform = "";
        }
      }
    };
    const peek = (dx: number) => {
      const goes = dx ? leads(dx) : null;
      const side = goes === latest.current.onAway ? "after" : "before";
      const to = goes && box.querySelector(`:scope > [data-wait="${side}"]:not([data-stale])`);
      const next = to?.firstElementChild ? to : null;
      if (next === near) return;
      near?.removeAttribute("data-near");
      next?.setAttribute("data-near", "");
      near = next;
    };
    let land: (() => void) | null = null; // ends at once what still flies
    let flying: Animation | null = null;
    const fly = (el: Element, to: string, options: KeyframeAnimationOptions, end: () => void) => {
      const from = (el as HTMLElement).style.transform || "translate3d(0, 0, 0)";
      const run = el.animate([{ transform: from }, { transform: to }], options);
      const over = () => {
        if (land !== over) return;
        land = null;
        flying = null;
        run.cancel();
        end();
      };
      land = over;
      flying = run;
      run.onfinish = over;
    };
    // Each move updates only GPU-composited transform/opacity on existing layers: zero layout,
    // zero custom-property invalidation, and no mid-gesture layer promotion/demotion.
    const show = (dx: number, width = 1) => {
      const layer = layerIn(box);
      if (!layer) return;
      layer.style.transform = dx
        ? `translate3d(${dx}px, 0, 0) rotate(${(dx * 0.02).toFixed(2)}deg)`
        : "";
      setWordProgress(dx, width);
      const side = dx > 0 ? "right" : "left";
      if (box.dataset.side !== side) box.dataset.side = side;
      if (dx) peek(dx);
    };
    const back = (dx: number) => {
      const layer = layerIn(box);
      if (layer && dx && !still()) {
        setWordProgress(0, 1);
        fly(
          layer,
          "translate3d(0, 0, 0)",
          { duration: 240, easing: EASE, fill: "forwards" },
          () => {
            layer.style.transform = "";
            peek(0);
          },
        );
      } else {
        peek(0);
        show(0);
      }
    };
    const leave = (dx: number) => {
      const layer = layerIn(box);
      const card = cardIn(box);
      if (!layer || !card) return;
      const out = `translate3d(${Math.sign(dx) * (innerWidth + 40)}px, 0, 0) rotate(${Math.sign(dx) * 9}deg)`;
      const away: KeyframeAnimationOptions = {
        duration: 180,
        easing: "ease-out",
        fill: "forwards",
      };
      if (near && !still()) {
        // The next card is already painted underneath; finish the compositor fly-out first so
        // React's state update never stalls mid-flight (a new touch still lands it immediately).
        const slot = slotIn(box);
        const go = leads(dx);
        let turned = false;
        const turn = () => {
          if (turned) return;
          turned = true;
          flushSync(() => go?.());
          layer.style.transform = "";
          if (slot) delete slot.dataset.out;
          peek(0);
        };
        if (slot) slot.dataset.out = "";
        setWordProgress(0, 1);
        fly(layer, out, away, turn);
        return;
      }
      const from = layer.style.transform || "translate3d(0, 0, 0)";
      const ghost = still() ? null : pictureOf(card);
      const read = card.querySelector("[data-more]")?.scrollTop;
      show(0);
      if (ghost) box.append(ghost);
      flushSync(() => leads(dx)?.());
      settle(cardIn(box));
      if (!ghost) return;
      settle(ghost);
      const text = read ? ghost.querySelector("[data-more]") : null;
      if (read && text) text.scrollTop = read;
      const going = ghost.animate([{ transform: from }, { transform: out }], away);
      going.onfinish = () => ghost.remove();
      going.oncancel = () => ghost.remove();
    };
    const start = (e: TouchEvent) => {
      if (from) {
        back(from.dx); // a second finger: they want to zoom
        from = null;
        return;
      }
      land?.();
      tapped = 0; // its click was taken by something else
      const { clientX: x, clientY: y } = e.touches[0];
      if (e.touches.length > 1 || !latest.current.enabled || !cardIn(box)) return;
      const target = e.target as Element;
      const free = !scrollsAside(target, box);
      from = { x, y, at: e.timeStamp, dx: 0, free, own: !!target.closest(OWN), path: [] };
    };
    const move = (e: TouchEvent) => {
      if (!from) return;
      const { clientX, clientY } = e.touches[0];
      const [dx, dy] = [clientX - from.x, clientY - from.y];
      if (!from.aside) {
        const card = cardIn(box);
        if (Math.hypot(dx, dy) < TURN) return;
        const picking = document.getSelection()?.type === "Range";
        if (!card || !from.free || picking || Math.abs(dx) < Math.abs(dy) * 1.2) {
          from = null;
          return;
        }
        from.aside = Math.sign(dx) * TURN;
        box.dataset.finger = ""; // no keyboard is used: its mark would leave with the card and come back
        from.width = card.offsetWidth;
        words = [...box.querySelectorAll<HTMLElement>(":scope > [data-on]")];
      }
      if (e.cancelable) e.preventDefault();
      from.dx = dx - from.aside;
      if (!leads(from.dx)) from.dx *= 0.22; // nothing on that side: it gives a little and returns
      from.path = [...from.path.slice(-5), [e.timeStamp, clientX]];
      show(from.dx, from.width);
    };
    const end = (e: TouchEvent) => {
      const touch = from;
      from = null;
      if (!touch) return;
      if (!touch.aside) {
        if (e.type === "touchend" && !touch.own && e.timeStamp - touch.at < TAP)
          tapped = e.timeStamp;
        return;
      }
      const [t, x] = touch.path[0];
      const [, last] = touch.path[touch.path.length - 1];
      const speed = (last - x) / Math.max(1, e.timeStamp - t);
      const far = Math.abs(touch.dx) > (touch.width ?? 0) * PART;
      const flicked = Math.abs(speed) > FLICK && speed * touch.dx > 0;
      if (e.type === "touchend" && (far || flicked) && Math.abs(touch.dx) > 24 && leads(touch.dx))
        leave(touch.dx);
      else back(touch.dx);
    };
    // the click that follows a tap: acting on the touch itself would press what comes under it.
    // On desktop viewports, clicking anywhere within an unrevealed card's bounds also reveals it.
    let press: { x: number; y: number; hadRange: boolean } | null = null;
    const mouseDown = (e: MouseEvent) => {
      if (e.button !== 0) {
        press = null;
        return;
      }
      press = {
        x: e.clientX,
        y: e.clientY,
        hadRange: document.getSelection()?.type === "Range",
      };
    };
    const click = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (tapped && e.timeStamp - tapped < 700) {
        tapped = 0;
        press = null;
        if (target) latest.current.onTap?.(target);
        return;
      }
      tapped = 0;
      const down = press;
      press = null;
      if (
        !target ||
        !latest.current.enabled ||
        !latest.current.onTap ||
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      )
        return;
      if (!matchMedia(DESKTOP).matches) return;
      if (down && (down.hadRange || Math.hypot(e.clientX - down.x, e.clientY - down.y) >= TURN))
        return;
      if (document.getSelection()?.type === "Range") return;
      if (target.closest(OWN) || onScrollbar(e)) return;
      const bounds = cardBounds(box);
      if (!bounds?.contains(target) || isRevealed(bounds)) return;
      latest.current.onTap(target);
    };
    // with a finger for a pointer nobody has used a key yet: no mark until one is pressed
    if (matchMedia("(hover: none) and (pointer: coarse)").matches) box.dataset.finger = "";
    const key = () => delete box.dataset.finger;
    addEventListener("keydown", key, true);
    box.addEventListener("touchstart", start, { passive: true });
    box.addEventListener("touchmove", move, { passive: false });
    box.addEventListener("touchend", end);
    box.addEventListener("touchcancel", end);
    box.addEventListener("mousedown", mouseDown);
    box.addEventListener("click", click);
    return () => {
      land = null; // the page is left: nothing more turns
      flying?.cancel();
      removeEventListener("keydown", key, true);
      box.removeEventListener("touchstart", start);
      box.removeEventListener("touchmove", move);
      box.removeEventListener("touchend", end);
      box.removeEventListener("touchcancel", end);
      box.removeEventListener("mousedown", mouseDown);
      box.removeEventListener("click", click);
    };
  }, [root]);
}
