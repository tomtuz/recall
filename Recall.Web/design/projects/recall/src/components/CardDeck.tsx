import cloth from "../cloth.module.css";
import { sceneFor } from "../covers.ts";
import { href } from "../route.ts";
import { toStudy } from "../themes/decks.ts";
import Button from "./Button.tsx";
import styles from "./CardDeck.module.css";
import CourseMark from "./CourseMark.tsx";
import PromotedMark from "./PromotedMark.tsx";
import lines from "./titleLines.module.css";

type CardDeckProps = {
  course: {
    id: number | string;
    title: string;
    icon?: string | null;
    cover?: string | null;
    promoted?: boolean;
  };
  stats: {
    cardCount: number;
    due?: number | null;
    newCount?: number | null;
    topicCount?: number;
    learning?: number | null;
    review?: number | null;
  };
  look?: "fanned" | "tidy" | string;
  onCopy?: () => void;
  /** cards of a public deck a guest has answered in this browser */
  answered?: number;
};

/** A course as a deck of cards lying on the page; the whole deck opens it.
 *  look: fanned (loose cards, everything from the left; pointing at it spreads them) ·
 *  tidy (squared up, its edges below, icon and name in the middle, the count under it).
 *  `onCopy` stands in for Study on a course of somebody else; a guest gets neither. */
export default function CardDeck({
  course,
  stats,
  look = "fanned",
  onCopy = undefined,
  answered = 0,
}: CardDeckProps) {
  const count = toStudy(stats);
  const cards = `${stats.cardCount} ${stats.cardCount === 1 ? "card" : "cards"}`;
  const said = answered
    ? `${answered} of ${cards} answered`
    : stats.due == null
      ? cards
      : count
        ? `${count} due today`
        : stats.cardCount
          ? "Done for today"
          : "No cards yet";
  const due = (
    <p className={styles.due}>
      {course.promoted && <PromotedMark />}
      <span>{said}</span>
    </p>
  );
  return (
    <article
      className={`${styles.deck} ${cloth.cloth}`}
      data-look={look}
      data-scene={sceneFor(course)}
    >
      <div className={styles.stack}>
        <span className={styles.sheet} />
        <span className={styles.sheet} />
        <div className={styles.face}>
          <CourseMark
            icon={course.icon}
            seed={course.id}
            scene={sceneFor(course)}
            size="md"
            className={styles.mark}
          />
          <h2 className={styles.name}>
            <a className={lines.few} href={href("course", { course: course.id })}>
              {course.title}
            </a>
          </h2>
          {look === "fanned" && due}
          {(onCopy || count > 0) && (
            <Button
              variant="strong"
              size="sm"
              className={styles.study}
              href={onCopy ? undefined : href("study", { course: course.id })}
              onClick={onCopy}
              aria-label={`${onCopy ? "Copy" : "Study"} ${course.title}`}
            >
              {onCopy ? "Copy" : "Study"}
            </Button>
          )}
        </div>
      </div>
      {look === "tidy" && due}
    </article>
  );
}
