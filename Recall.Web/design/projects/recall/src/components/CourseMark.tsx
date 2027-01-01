import cloth from "../cloth.module.css";
import { courseIcon, defaultCourseIcon } from "../courseIcons.ts";
import { personScene, sceneFor } from "../covers.ts";
import styles from "./CourseMark.module.css";
import Emblem from "./Emblem.tsx";
import { IconEdit } from "./Icons.tsx";

// head and shoulders on the emblems' grid: a person who chose no emblem
const PERSON = (
  <svg viewBox="0 0 64 64" className={styles.person} aria-hidden="true" focusable="false">
    <path d="M32 8a12 12 0 1 1 0 24 12 12 0 0 1 0-24ZM10 57c0-13 9.5-21 22-21s22 8 22 21Z" />
  </svg>
);

type CourseMarkProps = {
  icon?: string | null;
  seed?: number | string;
  scene?: string | null;
  fallback?: "shape" | "person" | string;
  size?: "xs" | "sm" | "md" | "lg" | "hero" | string;
  className?: string;
};

/** A course's (or a person's) seal: the engraved emblem in gilt on a disc of the course's own
 *  book cloth, so the seal, the cover and the spine match. With no emblem chosen a course gets a
 *  steady one from its id; a person gets a bust (`fallback` person). Always decorative: the name
 *  beside it says who or what. scene: the course's painting, when the icon alone does not say it.
 *  size: xs · sm (rows) · md (tiles) · lg (headers) · hero. */
export default function CourseMark({
  icon,
  seed = 0,
  scene = null,
  fallback = "shape",
  size = "md",
  className = "",
}: CourseMarkProps) {
  const chosen = courseIcon(icon) ?? (fallback === "shape" ? defaultCourseIcon(seed) : null);
  const own = chosen ? sceneFor({ id: seed, icon }) : personScene(seed);
  return (
    <span
      className={`${styles.mark} ${cloth.cloth} ${className}`.trim()}
      data-size={size}
      data-icon={chosen?.id ?? "none"}
      data-scene={scene ?? own}
      aria-hidden="true"
    >
      {chosen ? <Emblem id={chosen.id} gilt large={size === "lg" || size === "hero"} /> : PERSON}
    </span>
  );
}

/** The mark as a button for people who manage the course: a feather badge shows on hover and
 *  focus, and the click opens the icon dialog. Named by `label`, e.g. "Change icon for …". */
export function CourseMarkButton({
  label,
  onClick,
  ...mark
}: CourseMarkProps & { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className={styles.button}
      aria-label={label}
      aria-haspopup="dialog"
      title={label}
      onClick={onClick}
    >
      <CourseMark {...mark} />
      <span className={styles.badge} aria-hidden="true">
        <IconEdit size={14} />
      </span>
    </button>
  );
}
