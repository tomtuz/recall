import cloth from "../cloth.module.css";
import { coverSrc, coverSrcSet, sceneFor } from "../covers.ts";
import { href } from "../route.ts";
import sizedPicture from "../sizedPicture.ts";
import { toStudy } from "../themes/decks.ts";
import AuthorLine, { type Author } from "./AuthorLine.tsx";
import BookCover from "./BookCover.tsx";
import Button from "./Button.tsx";
import Chip from "./Chip.tsx";
import styles from "./CourseRow.module.css";
import { IconArrowRight, IconLock } from "./Icons.tsx";
import PromotedStar from "./PromotedStar.tsx";
import lines from "./titleLines.module.css";

// the painting's shown width in each look
const SIZES: Record<string, string> = {
  framed: "(max-width: 40rem) 5rem, 10.5rem",
  flush: "(max-width: 40rem) 5rem, 9rem",
};

type CourseRowProps = {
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
  look?: "framed" | "flush" | "ruled" | "edged" | string;
  onCopy?: () => void;
  /** cards of a public deck a guest has answered in this browser */
  answered?: number;
  /** also says how many cards it has */
  counted?: boolean;
  /** a private course of somebody else, which only an administrator sees */
  locked?: boolean;
  /** whose course it is, when it is not the viewer's */
  author?: Author;
};

/** A course on one row: its painting, name, what is due and Study. The whole row opens the deck.
 *  look: framed (a small painting in a box) · flush (the painting fills the row's end) ·
 *  ruled (a small book on a line, with the number of cards) · edged (no picture: the row's edge is
 *  the colour of its book, and Study is plain words).
 *  `onCopy` stands in for Study on a course of somebody else; a guest gets neither. */
export default function CourseRow({
  course,
  stats,
  look = "framed",
  onCopy,
  answered = 0,
  counted = false,
  locked = false,
  author,
}: CourseRowProps) {
  const count = toStudy(stats);
  const scene = sceneFor(course);
  const edged = look === "edged";
  const mine = !onCopy && stats.due != null; // else somebody else's: nothing in it is due
  const ruled = look === "ruled";
  const due = !mine ? "" : count ? `${count} due` : stats.cardCount ? "Done" : "Empty";
  const all = `${stats.cardCount} ${stats.cardCount === 1 ? "card" : "cards"}`;
  const cards = answered ? `${answered} of ${all} answered` : all;
  const both = stats.cardCount && due ? `${cards} · ${due}` : due || cards;
  const note = ruled || counted ? cards : edged ? both : "";
  return (
    <article
      className={edged ? `${cloth.cloth} ${styles.row}` : styles.row}
      data-look={look}
      data-scene={edged ? scene : undefined}
    >
      {ruled ? (
        <span className={styles.book}>
          <BookCover course={course} size="mini" />
        </span>
      ) : edged ? null : (
        <span className={styles.frame}>
          <img
            className={styles.painting}
            data-scene={scene}
            ref={sizedPicture(coverSrc(scene), coverSrcSet(scene), SIZES[look])}
            alt=""
            decoding="async"
          />
        </span>
      )}
      <div className={styles.text}>
        <h2 className={styles.name}>
          <a className={lines.few} href={href("course", { course: course.id })}>
            {course.title}
          </a>
        </h2>
        {(note || course.promoted || locked || author) && (
          <p className={styles.note} data-by={author ? "" : undefined}>
            {course.promoted && <PromotedStar href={href("course", { course: course.id })} />}
            {locked && (
              <Chip tone="honey" icon={<IconLock />}>
                Private
              </Chip>
            )}
            {author && <AuthorLine author={author} />}
            {note && (
              <span className={styles.fact}>
                {author && "· "}
                {note}
                {counted && due && <span className={styles.beside}> · {due}</span>}
              </span>
            )}
          </p>
        )}
      </div>
      {!edged && (
        <span
          className={styles.due}
          data-none={count ? undefined : ""}
          data-counted={counted || undefined}
        >
          {due}
        </span>
      )}
      {(onCopy || count > 0) && (
        <Button
          variant={edged ? "ghost" : "quiet"}
          size="sm"
          iconEnd={edged ? <IconArrowRight /> : undefined}
          className={styles.study}
          href={onCopy ? undefined : href("study", { course: course.id })}
          onClick={onCopy}
          aria-label={`${onCopy ? "Copy" : "Study"} ${course.title}`}
        >
          {onCopy ? "Copy" : "Study"}
        </Button>
      )}
    </article>
  );
}
