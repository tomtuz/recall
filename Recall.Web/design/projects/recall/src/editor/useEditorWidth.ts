import { type CSSProperties, type PointerEvent, useEffect, useRef, useState } from "react";
import { inThemeFrame } from "../themeFrame.ts";

const KEPT = "recall.editorWidth";
const LEAST = 540;

/** A card editor's width, dragged at either edge and remembered (a double click resets it), and
 *  the height left for it on screen. Give `host` to the box, `style` too, `grip(-1 | 1)` to its
 *  left and right edges. */
export default function useEditorWidth(usual: number) {
  const host = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(() => {
    if (inThemeFrame) return usual;
    try {
      const kept = Number(localStorage.getItem(KEPT));
      return kept >= LEAST ? kept : usual;
    } catch {
      return usual;
    }
  });
  const keep = (next: number | null) => {
    if (inThemeFrame) return;
    try {
      if (next) localStorage.setItem(KEPT, String(next));
      else localStorage.removeItem(KEPT);
    } catch {
      /* not kept */
    }
  };

  useEffect(() => {
    const fit = () => {
      const el = host.current;
      if (!el) return;
      const reserve = el.closest("[data-deck-editor]") ? 124 : 0;
      const room = Math.max(
        440,
        Math.floor(window.innerHeight - el.getBoundingClientRect().top - 14 - reserve),
      );
      el.style.setProperty("--editor-max-h", `${room}px`);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  const grip = (side: number) => ({
    title: "Drag to resize (double click to reset)",
    "aria-hidden": "true" as const,
    onPointerDown(event: PointerEvent<HTMLElement>) {
      event.preventDefault();
      const el = event.currentTarget;
      const from = event.clientX;
      const was = host.current?.getBoundingClientRect().width ?? width;
      const most = Math.max(usual, window.innerWidth - 48);
      let next = was;
      // the grip keeps the pointer, so a release outside the window still ends the drag
      el.setPointerCapture(event.pointerId);
      const move = (e: globalThis.PointerEvent) => {
        next = Math.round(Math.min(most, Math.max(LEAST, was + (e.clientX - from) * side * 2)));
        setWidth(next);
      };
      const end = () => {
        el.removeEventListener("pointermove", move);
        if (next !== was) keep(next);
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("lostpointercapture", end, { once: true });
    },
    onDoubleClick() {
      setWidth(usual);
      keep(null);
    },
  });
  return { host, style: { "--editor-w": `${width}px` } as CSSProperties, grip };
}
