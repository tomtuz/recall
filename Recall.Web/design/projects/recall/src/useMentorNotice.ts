// A mentor looks at the pointer: --look-x and --look-y (-1 to 1) on the element, stronger the
// nearer it is. Written straight to the style, so moving the mouse draws no part anew.
import { type RefObject, useEffect, useState } from "react";

const NEAR = 190; // px from the head at which it notices
const FAR = 620; // and at which it no longer looks

export default function useMentorNotice(root: RefObject<HTMLElement | null>, on: boolean): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!on || !matchMedia("(hover: hover)").matches) return undefined;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let last: PointerEvent | null = null;
    const look = (x: number, y: number) => {
      root.current?.style.setProperty("--look-x", x.toFixed(3));
      root.current?.style.setProperty("--look-y", y.toFixed(3));
    };
    const draw = () => {
      frame = 0;
      const el = root.current;
      if (!el || !last) return;
      const box = el.getBoundingClientRect();
      const x = last.clientX - (box.left + box.width / 2);
      const y = last.clientY - (box.top + box.height / 2);
      const away = Math.hypot(x, y);
      setNear(away < NEAR);
      const pull = calm.matches ? 0 : Math.max(0, Math.min(1, (FAR - away) / (FAR - NEAR)));
      // over the head itself it looks straight out
      const reach = Math.max(away, 70);
      look((x / reach) * pull, (y / reach) * pull);
    };
    const onMove = (event: PointerEvent) => {
      last = event;
      frame ||= requestAnimationFrame(draw);
    };
    const onLeave = () => {
      setNear(false);
      look(0, 0);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, [root, on]);
  return near;
}
