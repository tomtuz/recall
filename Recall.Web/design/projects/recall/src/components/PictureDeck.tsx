import type { ReactNode } from "react";
import { coverSrc, coverSrcSet, sceneFor } from "../covers.ts";
import { href } from "../route.ts";
import sizedPicture from "../sizedPicture.ts";
import { toStudy } from "../themes/decks.ts";
import styles from "./PictureDeck.module.css";
import lines from "./titleLines.module.css";

type PictureDeckProps = {
  course: { id: string | number; title: string };
  stats: {
    cardCount: number;
    due?: number | null;
    newCount?: number | null;
    topicCount?: number;
    learning?: number | null;
    review?: number | null;
  };
  look?: string;
  foot?: ReactNode;
};

/** A small deck with the course's painting on it. The whole deck opens the course.
 *  look: standing (on the balustrade of the day's front page, name and what is due on the card) ·
 *  open (a fanned deck, name and `foot` below it on the page). */
export default function PictureDeck({
  course,
  stats,
  look = "standing",
  foot = undefined,
}: PictureDeckProps) {
  const count = toStudy({
    topicCount: 0,
    due: 0,
    newCount: 0,
    learning: 0,
    review: 0,
    ...stats,
  });
  const scene = sceneFor(course);
  return (
    <article className={styles.deck} data-look={look}>
      <span className={styles.frame}>
        <img
          className={styles.picture}
          data-scene={scene}
          ref={sizedPicture(
            coverSrc(scene),
            coverSrcSet(scene),
            "(max-width: 60rem) 46vw, min(15rem, 19vw)",
          )}
          alt=""
          loading="lazy"
          decoding="async"
        />
      </span>
      <h2 className={styles.name}>
        <a className={lines.few} href={href("course", { course: course.id })}>
          {course.title}
        </a>
      </h2>
      {foot ? (
        <p className={styles.foot}>{foot}</p>
      ) : (
        <p className={styles.due} data-none={count ? undefined : ""}>
          {count ? `${count} due` : "Done"}
        </p>
      )}
    </article>
  );
}
