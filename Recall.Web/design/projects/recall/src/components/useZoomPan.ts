import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

const MOST = 8;
const TAP = 4; // px a press may drift and still be a press

type ViewState = { scale: number; x: number; y: number };

/** Zooming and dragging one picture inside a stage. The place lives in a ref and goes straight to
 *  the picture's transform, so dragging never waits for React; only the scale is state. */
export default function useZoomPan() {
  const stage = useRef<HTMLDivElement | null>(null);
  const image = useRef<HTMLImageElement | null>(null);
  const at = useRef<ViewState>({ scale: 1, x: 0, y: 0 });
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef(0);
  const drift = useRef(0);
  const [scale, setScale] = useState(1);

  const place = useCallback((next: ViewState) => {
    const el = image.current;
    const box = stage.current;
    if (!el || !box) return;
    const size = Math.min(MOST, Math.max(1, next.scale));
    // a zoomed picture may be moved until its own edge reaches the stage's
    const roomX = Math.max(0, (el.offsetWidth * size - box.clientWidth) / 2);
    const roomY = Math.max(0, (el.offsetHeight * size - box.clientHeight) / 2);
    const x = Math.min(roomX, Math.max(-roomX, next.x));
    const y = Math.min(roomY, Math.max(-roomY, next.y));
    at.current = { scale: size, x, y };
    el.style.transform = size === 1 ? "" : `translate(${x}px, ${y}px) scale(${size})`;
    setScale(size);
  }, []);

  /** Zooms by a factor; the point under the pointer (else the middle) stays where it is. */
  const zoomBy = useCallback(
    (factor: number, clientX?: number | null, clientY?: number | null) => {
      const box = stage.current?.getBoundingClientRect();
      if (!box) return;
      const was = at.current;
      const size = Math.min(MOST, Math.max(1, was.scale * factor));
      const px = clientX == null ? 0 : clientX - box.left - box.width / 2;
      const py = clientY == null ? 0 : clientY - box.top - box.height / 2;
      const by = size / was.scale;
      place({ scale: size, x: px - (px - was.x) * by, y: py - (py - was.y) * by });
    },
    [place],
  );
  const reset = useCallback(() => place({ scale: 1, x: 0, y: 0 }), [place]);

  // React's wheel listener is passive, so the page behind could not be kept still with it
  useEffect(() => {
    const el = stage.current;
    if (!el) return undefined;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const lines = event.deltaMode === 1 ? 32 : 1;
      zoomBy(Math.exp(-event.deltaY * lines * 0.002), event.clientX, event.clientY);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomBy]);

  const spread = () => {
    const [a, b] = [...fingers.current.values()];
    return { gap: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  const lift = (event: ReactPointerEvent) => {
    fingers.current.delete(event.pointerId);
    pinch.current = 0;
  };
  const handlers = {
    onPointerDown(event: ReactPointerEvent) {
      if (event.button) return;
      if (!fingers.current.size) drift.current = 0;
      fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      // also beside the picture: a finger let go outside the window must still be heard
      try {
        stage.current?.setPointerCapture(event.pointerId);
      } catch {
        // this finger is gone already
        lift(event);
      }
    },
    onPointerMove(event: ReactPointerEvent) {
      const from = fingers.current.get(event.pointerId);
      if (!from) return;
      const dx = event.clientX - from.x;
      const dy = event.clientY - from.y;
      drift.current += Math.hypot(dx, dy);
      fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (fingers.current.size === 2) {
        const { gap, x, y } = spread();
        if (pinch.current) zoomBy(gap / pinch.current, x, y);
        pinch.current = gap;
      } else if (at.current.scale > 1) {
        const { scale: size, x, y } = at.current;
        place({ scale: size, x: x + dx, y: y + dy });
      }
    },
    onPointerUp: lift,
    onPointerCancel: lift,
    onLostPointerCapture: lift,
    onDoubleClick(event: ReactMouseEvent) {
      if (at.current.scale > 1) reset();
      else zoomBy(2.5, event.clientX, event.clientY);
    },
  };
  /** Was the last press a drag or a pinch, rather than a click? */
  const moved = () => drift.current > TAP;
  return { stage, image, scale, zoomBy, reset, handlers, moved };
}
