import { RATINGS } from "../ratings.ts";
import Kbd from "./Kbd.tsx";
import styles from "./RatingBar.module.css";
import RatingFace from "./RatingFace.tsx";

type RatingBarProps = {
  onRate: (id: string) => void;
  busy?: boolean;
  hidden?: boolean;
  pending?: string | null;
  previews?: Record<string, string>;
};

/** Four self-ratings after the answer is shown: a face on the rating's colour, its name and,
 *  when known, when the card returns. Number keys 1–4 are handled by the study page (only
 *  while revealed). `pending` (the rating being stored) or `busy` blocks repeats; the pending
 *  face stays lit while the others step back. */
export default function RatingBar({
  onRate,
  busy = false,
  hidden = false,
  pending = null,
  previews = {},
}: RatingBarProps) {
  const blocked = hidden || busy || pending != null;
  return (
    <div className={styles.ratings} data-hidden={hidden || undefined}>
      <fieldset className={styles.bar} data-busy={blocked || undefined}>
        <legend className="sr-only">How well did you remember?</legend>
        {RATINGS.map((r) => (
          <button
            key={r.id}
            type="button"
            className={styles.rating}
            data-rating={r.id}
            data-pending={pending === r.id || undefined}
            disabled={blocked}
            aria-keyshortcuts={r.key}
            onClick={() => onRate(r.id)}
          >
            <RatingFace rating={r.id} className={styles.face} />
            <span className={styles.text}>
              <span className={styles.label}>{r.label}</span>
              <span className={styles.note} data-interval={previews[r.id] ? "true" : undefined}>
                {previews[r.id] ? (
                  <>
                    <span className={styles.when}>again in </span>
                    {previews[r.id]}
                  </>
                ) : (
                  r.note
                )}
              </span>
            </span>
          </button>
        ))}
      </fieldset>
      <p className={styles.keys} aria-hidden="true">
        Shortcuts: <Kbd>1</Kbd>–<Kbd>4</Kbd>
      </p>
    </div>
  );
}
