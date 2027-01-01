import { type ReactNode, useRef } from "react";
import styles from "./SwipeAway.module.css";
import useSwipeAway from "./useSwipeAway.ts";

type SwipeAwayProps = {
  word?: string;
  backWord?: string;
  onAway?: () => void;
  onBack?: (() => void) | null;
  onTap?: (at: Element) => void;
  enabled?: boolean;
  preview?: boolean;
  children?: ReactNode;
};

/** A card (its one child) that a finger can push off to a side; the word behind it says what that
 *  does. With onBack the right side is the way back (null: there is no card before). A tap on the card calls onTap. On a phone it fills the height it is given.
 *  preview: drawn halfway there (the gallery). */
export default function SwipeAway({
  word = "Skip",
  backWord = "Previous",
  onAway = undefined,
  onBack = undefined,
  onTap = undefined,
  enabled,
  preview = undefined,
  children,
}: SwipeAwayProps) {
  const root = useRef<HTMLDivElement | null>(null);
  useSwipeAway(root, { onAway, onBack, onTap, enabled });
  return (
    <div ref={root} className={styles.away} data-preview={preview || undefined}>
      {children}
      <span className={styles.word} data-on="left" aria-hidden="true">
        {word}
      </span>
      {onBack !== null && (
        <span className={styles.word} data-on="right" aria-hidden="true">
          {onBack ? backWord : word}
        </span>
      )}
    </div>
  );
}
