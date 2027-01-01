import type { Course } from "../cardProtocol.ts";
import cloth from "../cloth.module.css";
import { courseIcon, defaultCourseIcon } from "../courseIcons.ts";
import { sceneFor } from "../covers.ts";
import { href } from "../route.ts";
import CardFrame from "./CardFrame.tsx";
import styles from "./CourseFan.module.css";
import Emblem from "./Emblem.tsx";

type CourseFanProps = {
  label: string;
  decks: {
    course: Pick<Course, "id" | "title" | "icon" | "cover">;
    stats: { cardCount: number };
  }[];
  total: number;
};

/** Courses as a fan of cards with their backs up: each in its own cloth colour with its emblem in
 *  gold. The last card leads to all of them. Where the page ends sooner, the fan is cut by its edge. */
export default function CourseFan({ label, decks, total }: CourseFanProps) {
  const cards = [
    ...decks.map(({ course, stats }) => ({
      key: course.id,
      to: href("course", { course: course.id }),
      scene: sceneFor(course),
      emblem: (courseIcon(course.icon) ?? defaultCourseIcon(course.id))?.id ?? "",
      title: course.title,
      foot: `${stats.cardCount} ${stats.cardCount === 1 ? "card" : "cards"}`,
    })),
    {
      key: "all",
      to: href("library"),
      scene: "mountain",
      emblem: "owl-portrait",
      title: "Library",
      foot: total === 1 ? "1 course" : `All ${total} courses`,
    },
  ];
  return (
    <nav className={styles.fan} aria-label={label}>
      {cards.map((card) => (
        <a
          key={card.key}
          className={`${styles.card} ${cloth.cloth}`}
          data-scene={card.scene}
          href={card.to}
        >
          <span className={styles.edge}>
            <CardFrame style="engraved" />
          </span>
          <span className={styles.title}>{card.title}</span>
          <span className={styles.foot}>{card.foot}</span>
          <Emblem id={card.emblem} large gilt className={styles.emblem} />
        </a>
      ))}
    </nav>
  );
}
