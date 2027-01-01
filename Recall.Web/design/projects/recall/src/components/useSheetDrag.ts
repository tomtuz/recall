import { type RefObject, useEffect, useEffectEvent } from "react";

const PHONE = "(max-width: 40rem) and (min-height: 26rem)"; // as in Dialog.module.css
const SLOP = 6; // px before it counts as a pull
const FLICK = 0.45; // px per ms: a quick one goes on by itself
const AWAY = 0.22; // of its height: let go lower than that and it closes
const BODY_FLICK = 48; // allow short swipes on controls without dismissing the sheet
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
// what keeps a finger for itself: typing, sliding, an open menu (and touch-action: none)
const OWN =
  'textarea, select, input:not([type="radio"], [type="checkbox"]), [contenteditable], [role="slider"], [role="menu"], [popover]';
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The parts that scroll up and down between a finger and its window; null where the finger belongs
 *  to something else: a field, a slider, a row that goes sideways. */
function scrollersAt(target: Element, box: Element): HTMLElement[] | null {
  if (target.closest(OWN)) return null;
  const found: HTMLElement[] = [];
  for (
    let el: HTMLElement | null = target as HTMLElement;
    el && el !== box;
    el = el.parentElement
  ) {
    const { overflowX, overflowY, touchAction } = getComputedStyle(el);
    if (touchAction === "none") return null;
    if (/auto|scroll/.test(overflowX) && el.scrollWidth > el.clientWidth + 1) return null;
    if (/auto|scroll/.test(overflowY)) found.push(el);
  }
  return found;
}

type SheetDrag = {
  on: boolean;
  /** its content pulls it down too, once that stands at its top */
  body?: boolean;
  onClose: () => void;
  /** it can also stand tall (`data-tall`): told whenever that changes */
  onTall?: (tall: boolean) => void;
};

type Metrics = { key: string; low: number; lowTop: number; highTop: number; travel: number };

type Pull = {
  id: number | "body";
  /** the finger scrolled the content to its top first: only the distance closes it, not the speed */
  carried?: boolean;
  y: number;
  began: boolean;
  promoted: boolean;
  baseOffset: number;
  low: number;
  travel: number;
  offset: number;
  down: number;
  path: [number, number][];
};

/** A phone's window follows a finger on its title row, or on its content once that is at its top,
 *  using compositor-only transforms: pulled down it closes, or comes back when let go early; one that can stand tall slides up to full height and
 *  only swaps layout once motion settles. */
export default function useSheetDrag(
  dialog: RefObject<HTMLDialogElement | null>,
  head: RefObject<HTMLElement | null>,
  { on, onClose, onTall, body }: SheetDrag,
) {
  const close = useEffectEvent(onClose);
  const stand = useEffectEvent((tall: boolean) => onTall?.(tall));
  const stretches = Boolean(onTall);
  useEffect(() => {
    const box = dialog.current;
    const row = head.current;
    if (!on || !box || !row) return undefined;
    let pull: Pull | null = null;
    let raf = 0;
    let cached: Metrics | null = null;
    let settling: { anim: Animation; cancel: () => void } | null = null;

    const measure = (): Metrics => {
      const key = `${innerWidth}x${innerHeight}`;
      if (cached?.key === key) return cached;
      const was = box.hasAttribute("data-tall");
      const prev = box.style.transform;
      box.style.transform = "";
      box.toggleAttribute("data-tall", false);
      const lowRect = box.getBoundingClientRect();
      box.toggleAttribute("data-tall", true);
      const highRect = box.getBoundingClientRect();
      box.toggleAttribute("data-tall", was);
      box.style.transform = prev;
      cached = {
        key,
        low: lowRect.height,
        lowTop: lowRect.top,
        highTop: highRect.top,
        travel: Math.max(0, lowRect.top - highRect.top),
      };
      return cached;
    };

    const snap = (y: number) => Math.round(y * devicePixelRatio) / devicePixelRatio;

    const paint = () => {
      raf = 0;
      if (!pull) return;
      box.style.transform = pull.offset ? `translate3d(0, ${snap(pull.offset)}px, 0)` : "";
    };

    const settle = (fromY: number, toY: number, onDone: () => void) => {
      settling?.cancel();
      if (still() || Math.abs(toY - fromY) < 0.5) {
        onDone();
        return;
      }
      box.style.willChange = "transform";
      box.style.transform = toY ? `translate3d(0, ${toY}px, 0)` : "";
      const anim = box.animate(
        [
          { transform: `translate3d(0, ${fromY}px, 0)` },
          { transform: `translate3d(0, ${toY}px, 0)` },
        ],
        { duration: 240, easing: EASE },
      );
      const cancel = () => {
        anim.onfinish = null;
        anim.oncancel = null;
        anim.cancel();
        settling = null;
      };
      settling = { anim, cancel };
      anim.onfinish = () => {
        settling = null;
        onDone();
      };
      anim.oncancel = () => {
        settling = null;
      };
    };

    const start = (event: PointerEvent) => {
      if (pull || !event.isPrimary || event.button !== 0 || !matchMedia(PHONE).matches) return;
      if (!box.matches(":modal") || (event.target as Element).closest("button, a, input")) return;
      let baseOffset = 0;
      const promoted = box.hasAttribute("data-tall");
      if (settling) {
        const currentTop = box.getBoundingClientRect().top;
        settling.cancel();
        const m = stretches ? measure() : null;
        const restTop = m ? (promoted ? m.highTop : m.lowTop) : box.getBoundingClientRect().top;
        baseOffset = Math.max(0, currentTop - restTop);
        box.style.transform = baseOffset ? `translate3d(0, ${baseOffset}px, 0)` : "";
      }
      pull = {
        id: event.pointerId,
        y: event.clientY,
        began: false,
        promoted,
        baseOffset,
        low: 0,
        travel: 0,
        offset: baseOffset,
        down: 0,
        path: [[event.timeStamp, event.clientY]],
      };
    };

    const move = (event: PointerEvent) => {
      if (event.pointerId !== pull?.id) return;
      const by = event.clientY - pull.y;
      if (!pull.began) {
        if (Math.abs(by) < SLOP) return;
        pull.began = true;
        pull.y += Math.sign(by) * SLOP;
        row.setPointerCapture(event.pointerId);
        if (stretches && (pull.promoted || by < 0)) {
          const m = measure();
          pull.low = m.low;
          pull.travel = m.travel;
        } else {
          pull.low = box.offsetHeight;
          pull.travel = 0;
        }
        box.style.willChange = "transform";
        return;
      }
      pull.path = [...pull.path.slice(-5), [event.timeStamp, event.clientY]];
      let wanted = pull.baseOffset + by;
      if (stretches && !pull.promoted && wanted < 0) {
        if (!pull.travel) {
          const m = measure();
          pull.low = m.low;
          pull.travel = m.travel;
        }
        if (pull.travel > 0) {
          // Promote once when pulling above the resting height; shift transform by `travel` in the
          // same frame so the top handle stays locked under the finger with zero jump.
          box.toggleAttribute("data-tall", true);
          pull.promoted = true;
          pull.baseOffset += pull.travel;
          wanted = pull.baseOffset + by;
          pull.offset = Math.max(0, wanted);
          pull.down = Math.max(0, pull.offset - pull.travel);
          if (raf) {
            cancelAnimationFrame(raf);
            raf = 0;
          }
          paint();
          return;
        }
      }
      pull.offset = Math.max(0, wanted);
      pull.down = pull.promoted ? Math.max(0, pull.offset - pull.travel) : pull.offset;
      if (!raf) raf = requestAnimationFrame(paint);
    };

    const finish = (id: Pull["id"], released: boolean) => {
      if (id !== pull?.id) return;
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
        paint();
      }
      const { began, promoted, path, offset, down, low, travel, carried } = pull;
      pull = null;
      if (!began) return;
      const [time, y] = path[0];
      const [lastTime, lastY] = path[path.length - 1];
      const speed = (lastY - y) / Math.max(1, lastTime - time);
      const deliberate = id === "body" ? down >= BODY_FLICK : down > 0;
      if (released && deliberate && (down > low * AWAY || (speed > FLICK && !carried))) {
        box.dataset.pulled = ""; // its picture slides on from here (Dialog.tsx)
        close();
        // it may stay after all: a form that asks first
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            delete box.dataset.pulled;
            if (!box.open) return;
            const target = promoted ? travel : 0;
            settle(offset, target, () => {
              if (promoted) {
                box.toggleAttribute("data-tall", false);
                stand(false);
              }
              box.style.transform = "";
              box.style.willChange = "";
            });
          }),
        );
        return;
      }
      if (stretches && promoted && travel > 0) {
        const tall = Math.abs(speed) > FLICK ? speed < 0 : offset < travel / 2;
        if (tall) {
          stand(true);
          settle(offset, 0, () => {
            box.style.transform = "";
            box.style.willChange = "";
          });
        } else {
          settle(offset, travel, () => {
            box.toggleAttribute("data-tall", false);
            box.style.transform = "";
            box.style.willChange = "";
            stand(false);
          });
        }
        return;
      }
      settle(offset, 0, () => {
        box.style.transform = "";
        box.style.willChange = "";
      });
    };

    const end = (event: PointerEvent) => finish(event.pointerId, event.type === "pointerup");

    // The browser scrolls or presses until the content stands at its top and the finger still goes
    // down: from there the window follows it. A phone may not let go of a scroll it has begun (its
    // moves cannot be cancelled), so the content is then held still while the window moves.
    const sheet = body ? box.querySelector<HTMLElement>(":scope > [data-sheet]") : null;
    let origin: Touch | null = null;
    let decided = false; // up or down, not sideways
    let carried = false;
    let scrollers: HTMLElement[] = [];
    const hold = (on: boolean) => {
      for (const el of scrollers) el.style.overflowY = on ? "hidden" : "";
    };
    const touchEnd = (event: TouchEvent) => {
      const ours = pull?.id === "body";
      if (ours && pull && event.type === "touchend")
        pull.path.push([event.timeStamp, event.changedTouches[0].clientY]);
      if (ours) hold(false);
      origin = null;
      finish("body", event.type === "touchend" && event.touches.length === 0);
    };
    const touchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) return touchEnd(event);
      const target = event.target as Element;
      if (
        pull ||
        settling ||
        event.defaultPrevented ||
        row.contains(target) ||
        !matchMedia(PHONE).matches ||
        !box.matches(":modal") ||
        document.getSelection()?.type === "Range"
      )
        return;
      const found = scrollersAt(target, box);
      if (!found) return;
      scrollers = found;
      carried = scrollers.some((el) => el.scrollTop > 0);
      decided = false;
      origin = event.touches[0];
    };
    const touchMove = (event: TouchEvent) => {
      if (!origin) return;
      const touch = event.touches[0];
      if (
        event.touches.length !== 1 ||
        touch.identifier !== origin.identifier ||
        event.defaultPrevented
      )
        return touchEnd(event);
      const dy = touch.clientY - origin.clientY;
      if (!decided) {
        const dx = Math.abs(touch.clientX - origin.clientX);
        if (Math.max(dx, Math.abs(dy)) < SLOP) return;
        if (Math.abs(dy) < dx * 1.25) return touchEnd(event);
        decided = true;
      }
      if (!pull) {
        // still on its way up, or going down again: the pull starts where that ends
        if (dy < 0 || scrollers.some((el) => el.scrollTop > 0)) {
          carried = true;
          origin = touch;
          return;
        }
        if (dy < SLOP) return;
        pull = {
          id: "body",
          carried,
          y: origin.clientY,
          began: true,
          promoted: false,
          baseOffset: 0,
          low: box.offsetHeight,
          travel: 0,
          offset: 0,
          down: 0,
          path: [],
        };
        box.style.willChange = "transform";
        if (!event.cancelable) hold(true);
      }
      if (pull.id !== "body") return;
      if (event.cancelable) event.preventDefault();
      pull.path = [...pull.path.slice(-5), [event.timeStamp, touch.clientY]];
      pull.offset = pull.down = Math.max(0, dy - SLOP);
      if (!raf) raf = requestAnimationFrame(paint);
      if (dy > 0) return;
      // back where it stood and further up: the content scrolls again
      hold(false);
      pull = null;
      box.style.transform = "";
      box.style.willChange = "";
      carried = true;
      origin = touch;
    };
    sheet?.addEventListener("touchstart", touchStart, { passive: true });
    sheet?.addEventListener("touchmove", touchMove, { passive: false });
    sheet?.addEventListener("touchend", touchEnd);
    sheet?.addEventListener("touchcancel", touchEnd);
    row.addEventListener("pointerdown", start);
    row.addEventListener("pointermove", move);
    row.addEventListener("pointerup", end);
    row.addEventListener("pointercancel", end);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      settling?.cancel();
      box.style.transform = "";
      box.style.willChange = "";
      hold(false);
      sheet?.removeEventListener("touchstart", touchStart);
      sheet?.removeEventListener("touchmove", touchMove);
      sheet?.removeEventListener("touchend", touchEnd);
      sheet?.removeEventListener("touchcancel", touchEnd);
      row.removeEventListener("pointerdown", start);
      row.removeEventListener("pointermove", move);
      row.removeEventListener("pointerup", end);
      row.removeEventListener("pointercancel", end);
    };
  }, [dialog, head, on, stretches, body]);
}
