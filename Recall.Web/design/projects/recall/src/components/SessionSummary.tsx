import { useEffect, useId, useRef } from "react";
import { RATINGS } from "../ratings.ts";
import BookCover from "./BookCover.tsx";
import Button from "./Button.tsx";
import styles from "./SessionSummary.module.css";

type SessionBook = {
  course: {
    id: string | number;
    title: string;
    cover?: string | null;
    icon?: string | null;
    copiedFromId?: string | number | null;
  };
  count: number;
};

type SessionSummaryProps = {
  tally: Record<string, number>;
  books?: SessionBook[];
  onAgain?: () => void;
  backHref: string;
  backLabel?: string;
  moreDue?: number;
  nextDueDays?: number | null;
  autoFocus?: boolean;
};

/** End of a study session: the books studied (`books`: { course, count }), what was done by
 *  rating, and the next sensible step.
 *  Uses only counts from this session; no streaks or invented statistics. */
export default function SessionSummary({
  tally,
  books = [],
  onAgain,
  backHref,
  backLabel = "Back to Home",
  moreDue = 0,
  nextDueDays = null,
  autoFocus = false,
}: SessionSummaryProps) {
  const total = Object.values(tally).reduce((a, b) => a + b, 0);
  const title = useRef<HTMLHeadingElement | null>(null);
  const titleId = useId();
  // the rated card is gone: the study screen moves focus here (the gallery's copy leaves it)
  useEffect(() => {
    if (autoFocus) title.current?.focus();
  }, [autoFocus]);
  return (
    <section className={styles.summary} aria-labelledby={titleId}>
      {books.length > 0 && (
        <div className={styles.books} data-count={Math.min(3, books.length)}>
          {books.slice(0, 3).map(({ course, count }) => (
            <div key={course.id} className={styles.book}>
              <BookCover
                course={course}
                size="sm"
                foot={`${count} ${count === 1 ? "card" : "cards"}`}
              />
            </div>
          ))}
        </div>
      )}
      <h1 ref={title} id={titleId} className={styles.title} tabIndex={-1}>
        Session complete
      </h1>
      <p className={styles.lead}>
        You reviewed <strong>{total}</strong> {total === 1 ? "card" : "cards"}.{" "}
        {moreDue > 0
          ? `${moreDue} more ${moreDue === 1 ? "card is" : "cards are"} due now.`
          : nextDueDays !== null
            ? `Next review due in ${nextDueDays} ${nextDueDays === 1 ? "day" : "days"}.`
            : "All scheduled cards are caught up."}
      </p>
      <dl className={styles.tally}>
        {RATINGS.map(({ id, label }) => (
          <div key={id} data-rating={id} data-none={tally[id] ? undefined : ""}>
            <dt>{label}</dt>
            <dd>{tally[id] ?? 0}</dd>
          </div>
        ))}
      </dl>
      <div className={styles.actions}>
        {moreDue > 0 && (
          <Button variant="strong" onClick={onAgain}>
            Study {moreDue} more
          </Button>
        )}
        <Button variant={moreDue > 0 ? "quiet" : "strong"} href={backHref}>
          {backLabel}
        </Button>
      </div>
    </section>
  );
}
