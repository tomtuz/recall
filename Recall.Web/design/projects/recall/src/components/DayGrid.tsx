import { type CSSProperties, type KeyboardEvent, useState } from "react";
import styles from "./DayGrid.module.css";

type Day = { date: Date; cards: number };
type DayGridProps = {
  days: Day[];
  label: string;
  /** the day the keyboard starts on */
  start?: number;
  /** shows what day `index` is made of */
  onOpen: (index: number) => void;
};

const month = new Intl.DateTimeFormat("en", { month: "short" });
const whole = new Intl.DateTimeFormat("en", { weekday: "short", day: "numeric", month: "long" });
const STEPS = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };
const NAMES = { Mon: 2, Wed: 4, Fri: 6 }; // and the row of each
const fromMonday = (date: Date) => (date.getDay() + 6) % 7;

/** 0 (no cards) to 3 (the fullest days). */
const level = (cards: number, most: number) => (cards ? Math.ceil((3 * cards) / most) : 0);

/** Days as small squares, a column for each week from Monday down: the more cards, the stronger.
 *  Pointing at one says its day and number, a press opens it; the arrow keys walk over them. `label`
 *  says it all to somebody who cannot see it. */
export default function DayGrid({ days, label, start = 0, onOpen }: DayGridProps) {
  const [reached, setReached] = useState<number | null>(null);
  const stop = Math.min(reached ?? start, days.length - 1); // the one day Tab goes to
  const walk = (event: KeyboardEvent<HTMLButtonElement>, from: number) => {
    const to =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? days.length - 1
          : from + ((STEPS as Record<string, number | undefined>)[event.key] ?? 0);
    if (to === from || !days[to]) return;
    event.preventDefault();
    setReached(to);
    const all = event.currentTarget.parentElement?.querySelectorAll("button");
    all?.[to]?.focus();
  };
  const lead = fromMonday(days[0].date);
  const weeks = Math.ceil((lead + days.length) / 7);
  const most = Math.max(1, ...days.map(({ cards }) => cards));
  const months: { name: string; week: number }[] = [];
  days.forEach(({ date }, i) => {
    const week = Math.floor((lead + i) / 7);
    const first = i === 0 || date.getDate() === 1;
    if (!first) return;
    if (months.length === 1 && week - months[0].week < 2) months.pop(); // no room for two names
    months.push({ name: month.format(date), week });
  });
  return (
    <figure
      className={styles.figure}
      style={{ "--weeks": weeks } as CSSProperties}
      aria-label={label}
    >
      <div className={styles.grid}>
        {months.map(({ name, week }) => (
          <span key={name} className={styles.month} style={{ gridColumn: `${week + 2} / span 2` }}>
            {name}
          </span>
        ))}
        {Object.entries(NAMES).map(([name, row]) => (
          <span key={name} className={styles.name} style={{ gridRow: row }}>
            {name}
          </span>
        ))}
        {days.map(({ date, cards }, i) => {
          const text = `${whole.format(date)}: ${cards} ${cards === 1 ? "card" : "cards"}`;
          return (
            <button
              type="button"
              key={date.getTime()}
              className={styles.day}
              data-level={level(cards, most)}
              title={text}
              aria-label={text}
              aria-haspopup="dialog"
              tabIndex={i === stop ? 0 : -1}
              onFocus={() => setReached(i)}
              onKeyDown={(event) => walk(event, i)}
              onClick={() => {
                setReached(i);
                onOpen(i);
              }}
              style={{
                gridColumn: Math.floor((lead + i) / 7) + 2,
                gridRow: ((lead + i) % 7) + 2,
              }}
            />
          );
        })}
      </div>
      <figcaption className={styles.legend} aria-hidden="true">
        Fewer
        {[0, 1, 2, 3].map((n) => (
          <span key={n} className={styles.day} data-level={n} />
        ))}
        More
      </figcaption>
    </figure>
  );
}
