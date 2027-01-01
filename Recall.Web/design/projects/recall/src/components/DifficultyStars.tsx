import { useRef, useState } from "react";
import styles from "./DifficultyStars.module.css";

export const DIFFICULTY_NAMES = ["trivial", "easy", "medium", "hard", "very hard"];

function Star({ on }: { on: boolean }) {
  return (
    <svg
      className={styles.star}
      data-on={on ? "true" : "false"}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 2.8l2.75 5.86 6.4.73-4.76 4.37 1.3 6.32L12 16.9l-5.69 3.18 1.3-6.32-4.76-4.37 6.4-.73L12 2.8Z" />
    </svg>
  );
}

type DifficultyStarsProps = {
  value?: number;
  onChange?: (value: number) => void;
  caption?: boolean;
  size?: "sm" | "md" | "lg" | string;
  label?: string;
};

/** Card difficulty 1–5 (the card's own property, not a customer rating).
 *  Read-only: one image with a text name. Editable: a radio group with arrow keys,
 *  hover preview and a live caption. Arrow keys never bubble to card navigation. */
export default function DifficultyStars({
  value = 0,
  onChange = undefined,
  caption = false,
  size = "md",
  label = "Difficulty",
}: DifficultyStarsProps) {
  const [preview, setPreview] = useState<number | null>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const shown = preview ?? value;

  if (!onChange) {
    return (
      <span
        className={styles.stars}
        data-size={size}
        role="img"
        aria-label={`${label} ${value} of 5, ${DIFFICULTY_NAMES[value - 1]}`}
      >
        {[1, 2, 3, 4, 5].map((n) => (
          <Star key={n} on={n <= value} />
        ))}
      </span>
    );
  }

  function set(n: number) {
    const next = Math.min(5, Math.max(1, n));
    if (next !== value) onChange?.(next);
    refs.current[next - 1]?.focus();
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
    if (event.key === "Home") set(1);
    else if (event.key === "End") set(5);
    else if (step) set(value + step);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <span className={styles.group} data-size={size}>
      <span
        role="radiogroup"
        aria-label={label}
        className={styles.stars}
        data-size={size}
        onKeyDown={onKeyDown}
        onMouseLeave={() => setPreview(null)}
      >
        {[1, 2, 3, 4, 5].map((n) => (
          // biome-ignore lint/a11y/useSemanticElements: These are controlled radio buttons in an existing roving-focus radio composite.
          <button
            key={n}
            ref={(node) => {
              refs.current[n - 1] = node;
            }}
            type="button"
            role="radio"
            aria-checked={n === value}
            aria-label={`${n} of 5, ${DIFFICULTY_NAMES[n - 1]}`}
            tabIndex={n === value ? 0 : -1}
            className={styles.hit}
            onMouseEnter={() => setPreview(n)}
            onClick={(event) => {
              event.stopPropagation();
              setPreview(null);
              set(n);
            }}
          >
            <Star on={n <= shown} />
          </button>
        ))}
      </span>
      {caption && <span className={styles.caption}>{DIFFICULTY_NAMES[shown - 1]}</span>}
    </span>
  );
}
