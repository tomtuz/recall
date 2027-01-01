import type { Ref } from "react";
import styles from "./LiftGrip.module.css";

type LiftGripProps = {
  ref?: Ref<HTMLButtonElement>;
  lifted?: boolean;
  onClick?: () => void;
  preview?: boolean;
};

/** The line at the foot of a studied card, on a phone: held it moves the card up from the row of
 *  pages and down again (useCardLift), and a tap does the same. preview: drawn in place (the gallery). */
export default function LiftGrip({ ref, lifted = false, onClick, preview }: LiftGripProps) {
  return (
    <button
      ref={ref}
      type="button"
      className={styles.grip}
      data-lift-grip=""
      data-preview={preview || undefined}
      aria-expanded={lifted}
      aria-label={lifted ? "Hide the pages" : "Show the pages"}
      onClick={onClick}
    />
  );
}
