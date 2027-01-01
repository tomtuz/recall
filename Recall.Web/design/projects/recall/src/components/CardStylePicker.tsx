import { useId } from "react";
import { CARD_STYLES } from "../themes/cardStyles.ts";
import CardFrame from "./CardFrame.tsx";
import styles from "./CardStylePicker.module.css";
import { IconRotate } from "./Icons.tsx";

type CardStylePickerProps = {
  value: string;
  onChange: (styleId: string) => void;
  onReset?: () => void;
};

/** The paper all cards of a deck are printed on, picked from small cards. Saved at once. */
export default function CardStylePicker({ value, onChange, onReset }: CardStylePickerProps) {
  const name = useId();
  return (
    <fieldset className={styles.picker} aria-label="Card style for the whole deck">
      <legend className={styles.legend}>
        Card style for the whole deck
        {onReset && (
          <button
            className={styles.reset}
            type="button"
            onClick={onReset}
            aria-label="Reset card style to theme default"
            title="Reset to theme default"
          >
            <IconRotate size={17} /> Reset
          </button>
        )}
      </legend>
      {CARD_STYLES.map((style) => (
        <label key={style.id} className={styles.choice}>
          <input
            type="radio"
            name={name}
            className={styles.radio}
            checked={style.id === value}
            onChange={() => onChange(style.id)}
          />
          <span className={styles.card}>
            <CardFrame style={style.id} small />
          </span>
          {style.name}
        </label>
      ))}
    </fieldset>
  );
}
