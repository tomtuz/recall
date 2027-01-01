import type { CSSProperties } from "react";
import styles from "./DueBars.module.css";

type DueBarsProps = {
  days: { date: Date; cards: number }[];
  /** shows what day `index` is made of */
  onOpen: (index: number) => void;
};

const weekday = new Intl.DateTimeFormat("en", { weekday: "short" });
const whole = new Intl.DateTimeFormat("en", { weekday: "long", day: "numeric", month: "long" });

/** The cards of the coming days as bars, the first of them today. Each has its number on it and
 *  opens what it is made of. */
export default function DueBars({ days, onOpen }: DueBarsProps) {
  const most = Math.max(1, ...days.map(({ cards }) => cards));
  return (
    <ol className={styles.days}>
      {days.map(({ date, cards }, i) => (
        <li key={date.getTime()}>
          <button
            type="button"
            className={styles.day}
            data-today={i === 0 || undefined}
            data-none={cards === 0 || undefined}
            aria-haspopup="dialog"
            aria-label={`${i ? whole.format(date) : "Today"}: ${cards} ${cards === 1 ? "card" : "cards"}`}
            onClick={() => onOpen(i)}
          >
            <span className={styles.room} aria-hidden="true">
              <span className={styles.count}>{cards}</span>
              <span className={styles.bar} style={{ "--share": cards / most } as CSSProperties} />
            </span>
            <span className={styles.name} aria-hidden="true">
              {i ? (
                <>
                  <span>{weekday.format(date)}</span> <span>{date.getDate()}</span>
                </>
              ) : (
                "Today"
              )}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}
