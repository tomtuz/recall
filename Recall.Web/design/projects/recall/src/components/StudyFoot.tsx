import type { ReactNode } from "react";
import Button from "./Button.tsx";
import styles from "./StudyFoot.module.css";

type StudyFootProps = {
  revealed?: boolean;
  onShow?: () => void;
  onSkip?: () => void;
  skipWord?: string;
  /** the way out of the session, first in the row */
  end?: { href: string; word: string };
  preview?: boolean;
  children?: ReactNode;
};

/** What is done with a card, under the thumb of a phone: one slim row in parts, the way out, "Skip"
 *  and "Show answer", then the theme's ratings (children) in the same place, so nothing moves.
 *  Beside a keyboard the card has its own button and only the ratings are drawn. preview: a phone's
 *  foot anywhere (the gallery). */
export default function StudyFoot({
  revealed = false,
  onShow,
  onSkip,
  skipWord = "Skip",
  end,
  preview,
  children,
}: StudyFootProps) {
  return (
    <div
      className={styles.foot}
      data-revealed={revealed || undefined}
      data-preview={preview || undefined}
      data-study-foot=""
    >
      <div className={styles.rate}>{children}</div>
      <div className={styles.ask}>
        {end && (
          <Button variant="ghost" className={styles.end} href={end.href}>
            {end.word}
          </Button>
        )}
        <Button variant="ghost" onClick={onSkip}>
          {skipWord}
        </Button>
        <Button variant="strong" onClick={onShow}>
          Show answer
        </Button>
      </div>
    </div>
  );
}
