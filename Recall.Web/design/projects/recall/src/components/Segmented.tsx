import { type KeyboardEvent, type ReactNode, useId, useRef } from "react";
import styles from "./Segmented.module.css";
import useSlide from "./slide.ts";
import useHiddenEnds from "./useHiddenEnds.ts";

type SegmentedOption = {
  value: string;
  label: string;
  icon?: ReactNode;
};

type SegmentedProps = {
  label: string;
  options: SegmentedOption[];
  value: string;
  onChange: (value: string) => void;
  iconOnly?: boolean;
  size?: string;
  className?: string;
};

/** Single choice from 2–5 short options (radio group semantics, roving focus, arrow keys).
 *  Options may have an `icon`; with `iconOnly` the label becomes the accessible name.
 *  More options than room: the track scrolls sideways and fades where options are hidden. */
export default function Segmented({
  label,
  options,
  value,
  onChange,
  iconOnly = false,
  size = "md",
  className = "",
}: SegmentedProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const track = useRef<HTMLDivElement | null>(null);
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  useHiddenEnds(track, options.length);
  useSlide(track, useId(), options[index]?.value, "::before");

  function onKeyDown(event: KeyboardEvent) {
    const step = (
      { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>
    )[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (index + step + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  }

  return (
    <div
      ref={track}
      role="radiogroup"
      aria-label={label}
      className={`${styles.group} ${className}`.trim()}
      data-size={size}
      onKeyDown={onKeyDown}
    >
      {options.map((option, i) => {
        const checked = i === index;
        return (
          // biome-ignore lint/a11y/useSemanticElements: These are controlled radio buttons in an existing roving-focus radio composite.
          <button
            key={option.value}
            ref={(node) => {
              refs.current[i] = node;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={iconOnly ? option.label : undefined}
            title={iconOnly ? option.label : undefined}
            tabIndex={checked ? 0 : -1}
            className={styles.option}
            data-slide={option.value}
            onClick={() => onChange(option.value)}
          >
            {option.icon && <span className={styles.icon}>{option.icon}</span>}
            {!iconOnly && <span>{option.label}</span>}
          </button>
        );
      })}
    </div>
  );
}
