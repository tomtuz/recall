import styles from "./CharcoalNewDeck.module.css";
import { IconPlus } from "./Icons.tsx";

type CharcoalNewDeckProps = { onClick: () => void; wide?: boolean };

/** Charcoal-owned bookcloth-proportioned "+ New deck" slot matching CharcoalSlipcase's
 *  aspect ratio, frosted obsidian scrim backing, and dashed antique-brass frame. */
export default function CharcoalNewDeck({ onClick, wide = false }: CharcoalNewDeckProps) {
  return (
    <button
      type="button"
      className={wide ? `${styles.slot} ${styles.wide}` : styles.slot}
      onClick={onClick}
    >
      <span className={styles.inner}>
        <span className={styles.badge} aria-hidden="true">
          <IconPlus size={wide ? 18 : 20} />
        </span>
        <span className={styles.label}>New deck</span>
      </span>
    </button>
  );
}
