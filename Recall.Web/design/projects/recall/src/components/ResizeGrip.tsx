import { useRef } from "react";
import styles from "./ResizeGrip.module.css";

const STEP = 24;

type ResizeGripProps = {
  label: string;
  value: number | null;
  min: number;
  max: number;
  tall?: number;
  measure: () => number;
  onChange: (value: number | null) => void;
};

/** A bottom-edge handle that sets how tall a box is at least (the WAI-ARIA window splitter):
 *  drag it, or focus it and use ↑/↓ (Home resets). Double-click toggles between the size
 *  the content needs and a tall writing area. `measure()` returns the current height in px;
 *  `value` null means "fit the content". */
export default function ResizeGrip({
  label,
  value,
  min,
  max,
  tall = 360,
  measure,
  onChange,
}: ResizeGripProps) {
  const drag = useRef<{ y: number; start: number } | null>(null);
  const clamp = (h: number) => Math.round(Math.min(max, Math.max(min, h)));
  const current = value ?? Math.max(min, measure());

  return (
    // biome-ignore lint/a11y/useSemanticElements: This valued keyboard/pointer splitter uses the reviewed window-splitter pattern.
    <div
      className={styles.grip}
      role="separator"
      aria-orientation="horizontal"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(current)}
      tabIndex={0}
      title="Drag to resize · double-click for a tall box"
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { y: event.clientY, start: measure() };
      }}
      onPointerMove={(event) =>
        drag.current && onChange(clamp(drag.current.start + event.clientY - drag.current.y))
      }
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onDoubleClick={() => onChange(value && value >= tall ? null : tall)}
      onKeyDown={(event) => {
        const next = (
          { ArrowDown: current + STEP, ArrowUp: current - STEP } as Record<string, number>
        )[event.key];
        if (event.key === "Home") onChange(null);
        else if (next !== undefined) onChange(clamp(next));
        else return;
        event.preventDefault();
      }}
    >
      <span className={styles.bar} aria-hidden="true" />
    </div>
  );
}
