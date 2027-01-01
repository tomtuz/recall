import ReadyCard from "./ReadyCard.tsx";
import styles from "./ReadyPanel.module.css";

type ReadyPanelProps = {
  art?: "arcade" | "bay" | "terrace" | "ruin" | "stairs" | "land";
  card?: boolean;
  children: React.ReactNode;
};

/** The painted panel at the left of a page, with what is ready (its children) on it.
 *  art: arcade (the painting above, words under it) · bay, terrace (the same by day, on light paper) ·
 *  ruin (as tall as the panel, words in its sky) · stairs (the same as a picture with its own
 *  edge, words at its left) · land (Painted Books: the page's own ground, its land at the foot).
 *  card: a paper card (ReadyCard) holds the words, over the whole painting; bay and terrace only. */
export default function ReadyPanel({ art = "arcade", card, children }: ReadyPanelProps) {
  return (
    <section className={styles.panel} data-art={art} data-card={card || undefined}>
      <div className={styles.painting} aria-hidden="true" />
      <div className={styles.words}>{card ? <ReadyCard>{children}</ReadyCard> : children}</div>
    </section>
  );
}
