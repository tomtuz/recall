import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useCardOpen } from "../onStage.ts";
import styles from "./FoldingBar.module.css";

const FAR = 10; // px a finger goes before its direction counts
const SLIDE = { duration: 260, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };

/** Whether everything that scrolls around `el` stands at its very top. */
function atTop(el: Element | null, page: HTMLElement) {
  for (let at = el; at && at !== page; at = at.parentElement) if (at.scrollTop > 1) return false;
  return true;
}

type FoldingBarProps = {
  skin?: { className: string; design: string; theme: string };
  children?: React.ReactNode;
  /** a button that stays at the right end of the folded strip */
  tool?: React.ReactNode;
  preview?: "folded" | "open" | string;
};

/** The page's bar. On a phone it folds away to a thin strip while a card is open (a part of the
 *  page marked data-card-view) and comes back when the reader scrolls to the very top, pulls down
 *  there or taps the strip; the pages at the bottom come by themselves (useCardLift). `tool` can be pressed without that. preview: folded | open, drawn in place (the gallery). */
export default function FoldingBar({ skin, children, tool, preview = undefined }: FoldingBarProps) {
  const root = useRef<HTMLDivElement | null>(null);
  const before = useRef<number | null>(null); // its height before a turn, to slide from
  const [open, setOpen] = useState(preview === "open");
  const now = useRef(open);
  const cardView = useCardOpen() && !preview;

  function turn(next: boolean) {
    if (now.current === next) return;
    now.current = next;
    before.current = root.current?.offsetHeight ?? null;
    setOpen(next);
  }

  // The page takes its new size once; what moved then slides from its old place, no layout.
  // biome-ignore lint/correctness/useExhaustiveDependencies: another state is what moved it.
  useLayoutEffect(() => {
    const bar = root.current;
    if (!bar) return;
    const by = before.current === null ? 0 : before.current - bar.offsetHeight;
    before.current = null;
    if (!by || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // When opening (by < 0), <main> already shrank to fit 100dvh; shifting it upward would expose
    // a blank strip at the bottom of the viewport. Only slide <main> when closing (by > 0).
    const targets = by > 0 ? [bar, bar.nextElementSibling] : [bar];
    for (const el of targets)
      el?.animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], SLIDE);
  }, [open]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: turn only reads refs.
  useEffect(() => {
    if (preview) return undefined;
    const page = root.current?.parentElement;
    if (!page) return undefined;
    let from: [number, number] | null = null;
    let up = false; // the way the page was last sent: towards its top?
    const card = (el: EventTarget | null) =>
      el instanceof Element &&
      el.closest?.("main") &&
      el.closest("dialog") === page.closest("dialog") &&
      page.querySelector("[data-card-view]");
    const go = (toTop: boolean, el: EventTarget | null) => {
      up = toTop;
      if (!toTop) turn(false);
      else if (atTop(el instanceof Element ? el : null, page)) turn(true);
    };
    const start = (e: TouchEvent) => {
      const { clientX, clientY } = e.touches[0];
      up = false;
      from =
        e.touches.length === 1 && card(e.target) && document.getSelection()?.type !== "Range"
          ? [clientX, clientY]
          : null;
    };
    const move = (e: TouchEvent) => {
      if (!from || !(e.target instanceof Element)) return;
      if (
        e.touches.length !== 1 ||
        e.defaultPrevented ||
        document.getSelection()?.type === "Range"
      ) {
        from = null;
        return;
      }
      const { clientX, clientY } = e.touches[0];
      const [dx, dy] = [clientX - from[0], clientY - from[1]];
      if (Math.abs(dy) <= Math.abs(dx)) {
        if (Math.abs(dx) >= FAR) from = null;
        return;
      }
      // pulled down at the very top: the bar comes, not the browser's reload
      if (dy > 0 && e.cancelable && atTop(e.target, page)) e.preventDefault();
      if (Math.abs(dy) < FAR) return;
      from = null;
      go(dy > 0, e.target);
    };
    const wheel = (e: WheelEvent) => e.deltaY && card(e.target) && go(e.deltaY < 0, e.target);
    // a flick that runs on by itself until the top
    const scroll = (e: Event) =>
      up &&
      card(e.target) &&
      atTop(e.target instanceof Element ? e.target : null, page) &&
      turn(true);
    // the next card or an answer takes the whole screen again (opening Settings does not fold)
    const press = (e: MouseEvent) =>
      e.target instanceof Element &&
      e.target.closest("main button") &&
      !e.target.closest("button[aria-label='Settings']") &&
      card(e.target) &&
      turn(false);
    const leave = () => {
      now.current = false;
      setOpen(false);
    };
    page.addEventListener("touchstart", start, { passive: true });
    page.addEventListener("touchmove", move, { passive: false });
    page.addEventListener("wheel", wheel, { passive: true });
    page.addEventListener("scroll", scroll, { passive: true, capture: true });
    page.addEventListener("click", press);
    window.addEventListener("hashchange", leave);
    return () => {
      page.removeEventListener("touchstart", start);
      page.removeEventListener("touchmove", move);
      page.removeEventListener("wheel", wheel);
      page.removeEventListener("scroll", scroll, { capture: true });
      page.removeEventListener("click", press);
      window.removeEventListener("hashchange", leave);
    };
  }, [preview]);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it only notes that the bar inside has the focus.
    <div
      ref={root}
      className={skin ? `${styles.fold} ${skin.className}` : styles.fold}
      data-design={skin?.design}
      data-theme={skin?.theme}
      data-dark={skin ? "charcoal" : undefined}
      data-palette={skin ? "books" : undefined}
      style={skin ? { colorScheme: skin.theme, background: "none" } : undefined}
      data-open={open || undefined}
      data-card-view={cardView || undefined}
      data-folded={(!open && !preview) || undefined}
      data-preview={preview}
      // folded it is still read out; the Tab key that goes into it shows it
      onFocus={(e) =>
        !preview && !e.target.closest(`.${styles.grip}, .${styles.tool}`) && turn(true)
      }
    >
      {children}
      <button
        type="button"
        className={styles.grip}
        aria-expanded={open}
        aria-label={open ? "Hide the top bar" : "Show the top bar"}
        onClick={() => turn(!open)}
      />
      {tool && <span className={styles.tool}>{tool}</span>}
    </div>
  );
}
