import { useId } from "react";
import { DEFAULT_REVEAL } from "../useStudySession.ts";
import styles from "./MotionControls.module.css";

export const initial = {
  ...DEFAULT_REVEAL,
  effect: "Lift",
  next: "Slide",
  advance: 275,
  wait: 75,
  fade: 125,
};
export const effects = ["Lift", "Slide", "Flip", "Hinge", "Fan", "Instant"];

type SliderProps = {
  name: string;
  value: number;
  min?: number;
  max: number;
  unit?: string;
  change: (value: number) => void;
};

function Slider({ name, value, min = 0, max, unit = "ms", change }: SliderProps) {
  const id = useId();
  return (
    <div className={styles.slider}>
      <label htmlFor={id}>{name}</label>
      <output htmlFor={id}>
        {value}
        {unit}
      </output>
      <input
        id={id}
        type="range"
        aria-label={name}
        min={min}
        max={max}
        step={unit === "ms" ? 25 : 5}
        value={value}
        onChange={(event) => change(Number(event.target.value))}
      />
    </div>
  );
}

type Example = {
  card: { id: string | number; question: string; answer: string; hint?: string };
  topic?: { title?: string };
  course?: { id: string | number; title?: string; cover?: string };
};
export type PlaygroundProps = {
  session?: { examples: Example[]; index?: number };
  design?: string;
  tab: string;
  onExit?: () => void;
  looks?: object;
  returnToStudy?: boolean;
  inline?: boolean;
};

type Meter = ReturnType<typeof import("./useFrameMeter.ts").default>;
type Props = {
  motion: typeof initial;
  tune: (change: Partial<typeof initial>) => void;
  reset: () => void;
  reduce?: boolean;
  short: boolean;
  meter: Pick<Meter, "enabled" | "setEnabled" | "rows"> & Partial<Meter>;
};

export default function MotionControls({ motion, tune, reset, reduce, short, meter }: Props) {
  return (
    <div className={styles.controls}>
      <div className={styles.pair}>
        {(["effect", "next"] as const).map((key) => (
          <label key={key}>
            {key === "effect" ? "Reveal" : "Next card"}
            <select
              aria-label={key === "effect" ? "Reveal transition" : "Next card transition"}
              value={motion[key]}
              onChange={(e) => tune({ [key]: e.target.value })}
            >
              {effects.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      {reduce ? (
        <p>Reduced motion is on. Cards change instantly.</p>
      ) : (
        <>
          {motion.effect !== "Instant" && (
            <Slider
              name={motion.effect === "Flip" ? "Turn time" : `${motion.effect} time`}
              value={motion.duration}
              min={100}
              max={800}
              change={(duration) => tune({ duration })}
            />
          )}
          {motion.next !== "Instant" && (
            <Slider
              name="Next card time"
              value={motion.advance}
              min={100}
              max={800}
              change={(advance) => tune({ advance })}
            />
          )}
        </>
      )}
      <details className={styles.meter}>
        <summary>Frame test{meter.rows.length ? ` · ${meter.rows[0].fps} FPS` : ""}</summary>
        <label>
          <input
            type="checkbox"
            checked={meter.enabled}
            disabled={reduce}
            onChange={(e) => meter.setEnabled(e.target.checked)}
          />{" "}
          Measure transitions
        </label>
        <p>
          {!meter.enabled
            ? "Compare different styles on the same example."
            : meter.interval
              ? "Ready · " +
                Math.round(1000 / meter.interval) +
                " Hz baseline. Reveal or change cards."
              : "Measuring screen refresh…"}
        </p>
        {meter.rows.length > 0 && (
          <>
            <ol aria-live="polite">
              {meter.rows.map((row) => (
                <li key={row.start}>
                  <strong>{row.label}</strong>
                  <br />
                  {row.duration} ms · {row.frames} frames · {row.fps} FPS
                  <br />
                  {row.late} late · longest gap {row.peak} ms
                </li>
              ))}
            </ol>
            <button type="button" onClick={meter.clear}>
              Clear results
            </button>
          </>
        )}
        <p>
          Estimated from browser animation callbacks. Late means over 1.5 refresh intervals. Instant
          changes are skipped.
        </p>
      </details>
      {!reduce && motion.effect !== "Instant" && (
        <>
          <Slider
            name="Answer delay"
            max={600}
            value={motion.wait}
            change={(wait) => tune({ wait })}
          />
          <Slider
            name="Answer fade"
            max={800}
            value={motion.fade}
            change={(fade) => tune({ fade })}
          />
        </>
      )}
      {short ? (
        <>
          <div className={styles.pair}>
            {["start", "center"].map((align) => (
              <button
                type="button"
                key={align}
                aria-pressed={motion.align === align}
                onClick={() => tune({ align })}
              >
                {align === "start" ? "Left" : "Center"}
              </button>
            ))}
          </div>
          <Slider
            name="Question size"
            min={90}
            max={140}
            unit="%"
            value={motion.size}
            change={(size) => tune({ size })}
          />
        </>
      ) : (
        <p>Long and formatted questions retain their reading layout.</p>
      )}
      <button type="button" onClick={reset}>
        Reset motion
      </button>
    </div>
  );
}
