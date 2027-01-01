import type { Course } from "../cardProtocol.ts";
import { href } from "../route.ts";
import styles from "./CourseLinks.module.css";

type CourseLinksProps = {
  label: string;
  decks: { course: Pick<Course, "id" | "title">; stats: { cardCount: number } }[];
  total: number;
};

/** Courses as one plain line of links, each with its number of cards, and a link to all. */
export default function CourseLinks({ label, decks, total }: CourseLinksProps) {
  return (
    <nav className={styles.line} aria-label={label}>
      {decks.map(({ course, stats }) => (
        <a key={course.id} href={href("course", { course: course.id })}>
          {course.title}{" "}
          <span className={styles.count}>
            {stats.cardCount} {stats.cardCount === 1 ? "card" : "cards"}
          </span>
        </a>
      ))}
      <a className={styles.all} href={href("library")}>
        All {total}
      </a>
    </nav>
  );
}
