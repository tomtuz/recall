import { type ReactNode, useId } from "react";
import sizedPicture from "../sizedPicture.ts";
import { IconCheck } from "./Icons.tsx";
import styles from "./PictureChoice.module.css";

export type Picture = {
  value: string;
  label: string;
  /** left out: an empty place, for "None" */
  src?: string;
  srcSet?: string;
  /** the colour behind a cut-out figure */
  ground?: string;
  /** a word on the picture, such as "Default" */
  badge?: string;
};

type PictureChoiceProps = {
  legend: string;
  /** what a screen reader says for it, where the legend alone is not clear */
  label?: string;
  action?: ReactNode;
  options: Picture[];
  /** a list: any number of them, each clicked on and off */
  value: string | string[];
  onChange: (value: string) => void;
  /** wide (a window) · page (a phone's) · card · round (a face) */
  shape?: "wide" | "page" | "card" | "round";
  /** two groups with one name are one choice, split under two headings */
  name?: string;
  /** switches: the ones that are off step back */
  dim?: boolean;
};

/** One choice out of a few (or several), picked from their pictures. It applies at once. */
export default function PictureChoice({
  legend,
  label,
  action,
  options,
  value,
  onChange,
  shape = "card",
  name,
  dim,
}: PictureChoiceProps) {
  const own = useId();
  const many = Array.isArray(value);
  return (
    <fieldset
      className={styles.choice}
      data-shape={shape}
      data-dim={dim || undefined}
      aria-label={label ?? (action ? legend : undefined)}
    >
      <legend className={styles.legend}>
        {action ? (
          <span className={styles.heading}>
            {legend}
            {action}
          </span>
        ) : (
          legend
        )}
      </legend>
      {options.map((option) => (
        <label key={option.value} className={styles.option}>
          <input
            type={many ? "checkbox" : "radio"}
            name={many ? undefined : (name ?? own)}
            className={styles.radio}
            checked={many ? value.includes(option.value) : option.value === value}
            onChange={() => onChange(option.value)}
          />
          <span className={styles.picture} style={{ background: option.ground }}>
            {option.src && (
              <img ref={sizedPicture(option.src, option.srcSet, "5rem")} alt="" decoding="async" />
            )}
            {option.badge && <span className={styles.badge}>{option.badge}</span>}
            <span className={styles.tick}>
              <IconCheck size={14} />
            </span>
          </span>
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}
