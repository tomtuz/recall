import { useBrand } from "../brand.ts";
import { LETTERS, PLACES } from "../wordmarkArt.ts";
import styles from "./Wordmark.module.css";

/** The app's name as its logo: vector letters in the text's colour, with a terracotta dot.
 *  dot: end (a full stop on the baseline) · top (beside the last l, level with its top) · l (over
 *  it) · both (over the two l, an owl's eyes) · c (in the c) · plain (none). Without it, uses the
 *  active brand default. The font size of where it stands sets its size. */
export default function Wordmark({ dot, className = "" }: { dot?: string; className?: string }) {
  const { wordmark } = useBrand();
  const { width, dots } = PLACES[dot ?? wordmark];
  const top = Math.min(116, ...dots.map(([, y, r]) => y - r));
  const minY = top < 0 ? Math.floor(top - 6) : 0;
  const height = top < 0 ? Math.max(1000, Math.ceil(875 + 6 - minY)) : 1000;
  return (
    <span className={`${styles.word} ${className}`.trim()}>
      <svg
        viewBox={`0 ${minY} ${width} ${height}`}
        style={{ width: `${width / height}em` }}
        role="img"
        aria-label="recall"
      >
        <path d={LETTERS} />
        {dots.map(([x, y, r]) => (
          <circle key={x} className={styles.dot} cx={x} cy={y} r={r} />
        ))}
      </svg>
    </span>
  );
}
