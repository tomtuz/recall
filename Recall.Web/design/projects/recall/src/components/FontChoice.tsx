import { useEffect, useId, useState } from "react";
import { FONTS } from "../fonts.ts";
import { loadFontPairs } from "../useFontPair.ts";
import styles from "./FontChoice.module.css";

type FontChoiceProps = {
  value: string;
  onChange: (value: string) => void;
};

/** The font pairs, each written in its own letters: a title and the line under it. It applies at
 *  once. */
export default function FontChoice({ value, onChange }: FontChoiceProps) {
  const name = useId();
  const [pairs, setPairs] = useState("");
  useEffect(() => {
    let here = true;
    loadFontPairs().then(
      (ready) => here && setPairs(ready),
      () => {},
    );
    return () => {
      here = false;
    };
  }, []);
  return (
    <fieldset className={styles.choice}>
      <legend className={styles.legend}>Letters</legend>
      {FONTS.map(({ value: id, label }) => {
        const [serif, sans] = label.split(" + ");
        return (
          <label key={id} className={styles.option}>
            <input
              type="radio"
              name={name}
              className={styles.radio}
              checked={id === value}
              onChange={() => onChange(id)}
            />
            <span className={`${styles.sample} ${pairs}`} data-palette="" data-fonts={id}>
              <span className={styles.title}>{serif}</span>
              <span className={styles.line}>with {sans}</span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
