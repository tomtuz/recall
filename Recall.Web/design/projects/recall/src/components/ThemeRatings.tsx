import { RATINGS } from "../ratings.ts";
import styles from "./ThemeRatings.module.css";

type ThemeRatingsProps = {
  look?: string;
  previews?: Record<string, string>;
  pending?: string | null;
  hidden?: boolean;
  onRate: (id: string) => void;
};

/** How well it was remembered: four answers with when the card comes back, on the keys 1 to 4.
 *  look: boxes · pills · colours (a colour each) · dots, hairline
 *  (dark glass with a small mark of colour). `hidden` keeps their place
 *  while the answer is still covered. */
export default function ThemeRatings({
  look = "boxes",
  previews = {},
  pending = null,
  hidden = false,
  onRate,
}: ThemeRatingsProps) {
  return (
    <fieldset
      className={styles.ratings}
      data-look={look}
      data-hidden={hidden || undefined}
      disabled={hidden || pending != null}
    >
      <legend className={styles.legend}>How well did you remember?</legend>
      {RATINGS.map((rating) => (
        <button
          key={rating.id}
          type="button"
          className={styles.rating}
          data-rating={rating.id}
          data-pending={pending === rating.id || undefined}
          aria-keyshortcuts={rating.key}
          onClick={() => onRate(rating.id)}
        >
          <span className={styles.name}>{rating.label}</span>
          <span className={styles.when}>{previews[rating.id]}</span>
          <kbd className={styles.key}>
            <span aria-hidden="true">{rating.key}</span>
          </kbd>
        </button>
      ))}
    </fieldset>
  );
}
