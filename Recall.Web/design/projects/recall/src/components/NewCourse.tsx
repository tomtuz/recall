import { IconPlus } from "./Icons.tsx";
import styles from "./NewCourse.module.css";

type NewCourseProps = { shape?: "row" | "deck" | "standing"; onClick: () => void };

/** The dashed place for the next course: as a row, a lying deck or a standing one. */
export default function NewCourse({ shape = "row", onClick }: NewCourseProps) {
  return (
    <button
      type="button"
      className={styles.place}
      data-shape={shape}
      aria-haspopup="dialog"
      onClick={onClick}
    >
      <IconPlus />
      New course
    </button>
  );
}
