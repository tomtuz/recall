import styles from "./PageWaiting.module.css";
import ThumbRow from "./ThumbRow.tsx";

type PageWaitingProps = {
  /** panel: Home, what is ready beside the courses · rows: a list alone · card: one card to study */
  shape?: "panel" | "rows" | "card";
};

const ROWS = [1, 2, 3, 4, 5].map((row) => (
  <div key={row} className={styles.row}>
    <span className={styles.picture} />
    <span className={styles.words}>
      <span className={styles.line} />
      <span className={styles.line} data-size="short" />
    </span>
  </div>
));

/** Holds a page's place while its data is on the way: quiet shapes where the panel, the tools, the
 *  rows or the card will stand. They come after a moment, so a quick answer shows none, and they do
 *  not move. */
export default function PageWaiting({ shape = "panel" }: PageWaitingProps) {
  return (
    <div className={styles.waiting} data-shape={shape} role="status" aria-label="Loading">
      {shape === "card" && (
        <div className={styles.card}>
          <span className={styles.line} data-size="title" />
          <span className={styles.line} />
        </div>
      )}
      {shape === "rows" && (
        <div className={styles.rows}>
          <span className={styles.line} data-size="title" />
          {ROWS}
        </div>
      )}
      {shape === "panel" && (
        <div className={styles.halves}>
          <div className={styles.panel}>
            <span className={styles.line} data-size="title" />
            <span className={styles.line} />
            <span className={styles.button} />
          </div>
          <div className={styles.side}>
            <div className={styles.head}>
              <span className={styles.line} data-size="title" />
            </div>
            <ThumbRow className={styles.tools}>
              <span className={styles.choice} />
              <span className={styles.search} />
            </ThumbRow>
            <div className={styles.courses}>{ROWS}</div>
          </div>
        </div>
      )}
    </div>
  );
}
