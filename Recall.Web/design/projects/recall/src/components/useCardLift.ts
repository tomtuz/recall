import { type RefObject, useEffect, useRef, useState } from "react";
import { useStageTurn } from "../onStage.ts";

const FAR = 8; // px a finger goes before its direction counts, as for a card pushed aside
const PART = 0.35; // of the row's height: let go past it and it goes on
const FLICK = 0.35; // px per ms
const SLIDE = { duration: 260, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };
/** Held here the card always moves: what is under its text, and the line to hold. */
const HOLD = "[data-study-foot], [data-card-corner], [data-lift-grip], [data-tabs]";

/** Whether text around `el` still has some way to go in the direction of the finger. */
function scrollsOn(el: Element, page: HTMLElement, up: boolean) {
  for (let at: Element | null = el; at && at !== page; at = at.parentElement) {
    const rest = at.scrollHeight - at.clientHeight;
    if (rest <= 1 || !/^(auto|scroll)$/.test(getComputedStyle(at).overflowY)) continue;
    if (up ? at.scrollTop < rest - 1 : at.scrollTop > 1) return true;
  }
  return false;
}

type Hold = {
  x: number;
  y: number;
  /** where the card stood when it was taken: px it is lifted by */
  base: number;
  high: number;
  taken: boolean;
  path: Array<[number, number]>;
};

/** A studied card on a phone, pushed up: the row of pages comes out under it and goes along with
 *  the finger; pushed down again it goes. Only transforms, so nothing is laid out anew. A longer
 *  text scrolls first; its card moves from its foot, or once the text is at its end. The next card
 *  and an answer put it back. row: the pages. grip: the line to hold, a button of its own. */
export default function useCardLift(
  row: RefObject<HTMLElement | null>,
  grip: RefObject<HTMLElement | null>,
  on: boolean,
) {
  const [lifted, setLifted] = useState(false);
  const settle = useRef<(up: boolean, still?: boolean) => void>(() => {});
  useStageTurn(() => settle.current(false));
  useEffect(() => {
    const nav = row.current;
    const page = nav?.parentElement;
    if (!on || !nav || !page) return undefined;
    let hold: Hold | null = null;
    let up = false;
    let at = 0;
    const main = () => page.querySelector("main");
    const parts = () => [main(), nav, grip.current].filter((el) => el !== null);
    const styleOf = (el: Element, by: number) =>
      el === nav ? `translateY(calc(100% - ${by}px))` : by ? `translateY(${-by}px)` : "";
    const place = (by: number) => {
      at = by;
      for (const el of parts()) (el as HTMLElement).style.transform = styleOf(el, by);
      nav.toggleAttribute("data-out", by > 0);
    };
    const halt = () => {
      const box = main();
      const now = box ? -new DOMMatrixReadOnly(getComputedStyle(box).transform).m42 : at;
      for (const el of parts())
        for (const run of el.getAnimations()) if (run.id === "lift") run.cancel();
      place(Math.max(0, now));
    };
    const go = (next: boolean, still = false) => {
      hold = null;
      if (!next && !up && !at) return;
      halt();
      up = next;
      setLifted(next);
      const [from, to] = [at, next ? nav.offsetHeight : 0];
      const calm = still || matchMedia("(prefers-reduced-motion: reduce)").matches;
      place(to);
      if (calm || from === to) return;
      nav.setAttribute("data-out", "");
      let last: Animation | undefined;
      for (const el of parts()) {
        last = el.animate(
          [{ transform: styleOf(el, from) || "none" }, { transform: styleOf(el, to) || "none" }],
          SLIDE,
        );
        last.id = "lift";
      }
      last?.finished.then(
        () => nav.toggleAttribute("data-out", at > 0),
        () => {}, // taken again on its way
      );
    };
    settle.current = go;
    const start = (e: TouchEvent) => {
      hold = null;
      const el = e.target;
      if (e.touches.length !== 1 || !(el instanceof Element)) return;
      const over = el.closest("dialog, [popover]"); // the whole page can stand in a window itself
      if (!el.closest("main, [data-lift-grip], [data-tabs]") || (over && page.contains(over)))
        return;
      if (document.getSelection()?.type === "Range") return;
      const { clientX, clientY } = e.touches[0];
      hold = { x: clientX, y: clientY, base: 0, high: 0, taken: false, path: [] };
    };
    const move = (e: TouchEvent) => {
      if (!hold || !(e.target instanceof Element)) return;
      if (e.touches.length !== 1 || (!hold.taken && document.getSelection()?.type === "Range")) {
        if (hold.taken) go(up);
        hold = null;
        return;
      }
      const { clientX, clientY } = e.touches[0];
      const [dx, dy] = [clientX - hold.x, clientY - hold.y];
      if (!hold.taken) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < FAR) return;
        const mine =
          Math.abs(dy) > Math.abs(dx) &&
          e.cancelable &&
          (dy < 0 ? !up && !page.querySelector("[data-card-view][data-open]") : up || at > 0) &&
          (e.target.closest(HOLD) || !scrollsOn(e.target, page, dy < 0));
        if (!mine) {
          hold = null;
          return;
        }
        halt();
        Object.assign(hold, { taken: true, base: at, high: nav.offsetHeight, y: clientY });
      }
      e.preventDefault(); // the others see it too, and let go of their touch
      hold.path = [...hold.path.slice(-4), [e.timeStamp, clientY]];
      place(Math.min(hold.high, Math.max(0, hold.base + hold.y - clientY)));
    };
    const end = (e: TouchEvent) => {
      const held = hold;
      hold = null;
      if (!held?.taken) return;
      const [t, y] = held.path[0];
      const speed = (y - (held.path.at(-1)?.[1] ?? y)) / Math.max(1, e.timeStamp - t);
      const far = at / held.high;
      if (e.type === "touchcancel") go(up);
      else if (Math.abs(speed) > FLICK) go(speed > 0);
      else go(up ? far > 1 - PART : far > PART);
    };
    // the header comes down over a card that stands in its place
    const click = (e: MouseEvent) =>
      e.target instanceof Element && e.target.closest("[data-card-view] > button") && go(false);
    const options = { capture: true, passive: false };
    page.addEventListener("touchstart", start, { capture: true, passive: true });
    page.addEventListener("touchmove", move, options);
    page.addEventListener("touchend", end, true);
    page.addEventListener("touchcancel", end, true);
    page.addEventListener("click", click);
    return () => {
      page.removeEventListener("touchstart", start, true);
      page.removeEventListener("touchmove", move, true);
      page.removeEventListener("touchend", end, true);
      page.removeEventListener("touchcancel", end, true);
      page.removeEventListener("click", click);
      go(false, true);
      nav.style.transform = "";
      settle.current = () => {};
    };
  }, [row, grip, on]);
  return { lifted, turn: () => settle.current(!lifted) };
}
