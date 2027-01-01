import { href } from "../route.ts";
import { type DeckEntry, toStudy } from "../themes/decks.ts";
import { learnedShare } from "../themes/progress.ts";
import BookCover from "./BookCover.tsx";
import Button from "./Button.tsx";
import styles from "./DeckProgress.module.css";
import ProgressBar from "./ProgressBar.tsx";
import lines from "./titleLines.module.css";

/** How far a deck is, on one line: its book, name and size, the share learned as a bar, what is
 *  due and Study. The whole row opens the deck; one with nothing due says so in place of Study. */
export default function DeckProgress({ course, stats }: DeckEntry) {
  const count = toStudy(stats);
  const share = learnedShare(stats);
  return (
    <article className={styles.row}>
      <span className={styles.book}>
        <BookCover course={course} size="mini" />
      </span>
      <h3 className={styles.name}>
        <a className={lines.few} href={href("course", { course: course.id })}>
          {course.title}
        </a>
      </h3>
      <span className={styles.cards}>
        {stats.cardCount} {stats.cardCount === 1 ? "card" : "cards"}
      </span>
      <div className={styles.learned}>
        <span>{share}% learned</span>
        <ProgressBar value={share} max={100} label={`${course.title}: learned, per cent`} />
      </div>
      <span className={styles.due}>{count} due</span>
      {count > 0 ? (
        <Button
          variant="strong"
          size="sm"
          className={styles.study}
          href={href("study", { course: course.id })}
          aria-label={`Study ${course.title}`}
        >
          Study
        </Button>
      ) : (
        <span className={styles.done}>{stats.cardCount ? "Done" : "Empty"}</span>
      )}
    </article>
  );
}
