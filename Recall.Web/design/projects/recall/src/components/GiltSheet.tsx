import styles from "./GiltSheet.module.css";

type GiltSheetProps = {
  imprint?: boolean;
  small?: boolean;
};

/** The gilded card, laid under a card's words: cotton paper with polished gold on its cut edge.
 *  Fills its parent, which must be positioned and isolated. imprint: the outline pressed into the
 *  paper. `small` draws it for a thumbnail. */
export default function GiltSheet({ imprint = true, small = false }: GiltSheetProps) {
  return (
    <span className={styles.sheet} data-small={small || undefined} aria-hidden="true">
      <span className={styles.side} />
      <span className={styles.face} />
      {imprint && <span className={styles.imprint} />}
    </span>
  );
}
