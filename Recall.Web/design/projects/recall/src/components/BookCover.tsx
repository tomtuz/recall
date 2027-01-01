import type { CSSProperties, ReactNode } from "react";
import cloth from "../cloth.module.css";
import { courseIcon } from "../courseIcons.ts";
import { coverSrc, coverSrcSet, sceneFor } from "../covers.ts";
import sizedPicture from "../sizedPicture.ts";
import styles from "./BookCover.module.css";
import Emblem from "./Emblem.tsx";

const SIZES: Record<string, string> = {
  mini: "(max-width: 40rem) 3.75rem, 7rem",
  sm: "(max-width: 33.99rem) 44vw, 12rem",
  md: "(max-width: 33.99rem) 60vw, 15rem",
  lg: "(max-width: 40rem) and (min-height: 26rem) 4.5rem, (max-width: 47.99rem) 9.5rem, 20rem",
};

type BookCoverProps = {
  course: { id: number | string; title: string; icon?: string | null; cover?: string | null };
  title?: ReactNode;
  foot?: ReactNode;
  size?: "mini" | "sm" | "md" | "lg" | string;
  className?: string;
};

/** A course as a cloth-bound book: its title over a painted scene, both from `course`.
 *  `title` replaces the plain title (a link, say); `foot` is one short line at the
 *  bottom. The chosen icon is stamped on the cover like a publisher's
 *  mark. size: mini (rows, no text) · sm · md (shelves) · lg (the course's page). */
export default function BookCover({
  course,
  title = undefined,
  foot = null,
  size = "md",
  className = "",
}: BookCoverProps) {
  const scene = sceneFor(course);
  // a title is set as large as its longest word allows, so only a word past 18 letters breaks
  const longest = Math.min(18, Math.max(...course.title.split(/\s+/).map((word) => word.length)));
  const mini = size === "mini";
  const stamp = mini ? null : courseIcon(course.icon);
  return (
    <div
      className={`${styles.book} ${cloth.cloth} ${className}`.trim()}
      data-scene={scene}
      data-size={size}
      data-icon={stamp?.id}
      data-long={course.title.length > 26 || undefined}
      style={{ "--longest": Math.max(9, longest) } as CSSProperties}
    >
      <span className={styles.pages} aria-hidden="true" />
      <div className={styles.cover}>
        <img
          className={styles.scene}
          ref={sizedPicture(coverSrc(scene), coverSrcSet(scene), SIZES[size])}
          alt=""
          width="960"
          height="1280"
          loading="lazy"
          decoding="async"
          draggable="false"
        />
        <span className={styles.binding} aria-hidden="true" />
        {!mini && <div className={styles.title}>{title ?? course.title}</div>}
        {stamp && (
          <span className={styles.stamp} aria-hidden="true">
            <Emblem id={stamp.id} gilt large={size === "lg"} phoneSmall />
          </span>
        )}
        {foot && !mini && <span className={styles.foot}>{foot}</span>}
      </div>
    </div>
  );
}
