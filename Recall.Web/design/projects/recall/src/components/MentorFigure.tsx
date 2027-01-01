import type { CSSProperties, Ref } from "react";
import sizedPicture from "../sizedPicture.ts";
import styles from "./MentorFigure.module.css";
import { useModalOpen } from "./useModalDialog.ts";

function MoodGlyph({ mood }: { mood?: string | null }) {
  if (mood === "concerned")
    return (
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M6.2 5.6a2.1 2.1 0 1 1 3.4 1.6c-.7.5-1.4 1-1.4 2.1"
          stroke="currentColor"
          strokeWidth="1.65"
          strokeLinecap="round"
        />
        <circle cx="8.2" cy="12.2" r="1" fill="currentColor" />
      </svg>
    );
  if (mood === "checking")
    return (
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="7.2" cy="7.2" r="3.6" stroke="currentColor" strokeWidth="1.5" />
        <path d="M10 10l3.2 3.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  if (mood === "pleased")
    return (
      <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d="M8 1.5l1.4 4.1 4.1 1.4-4.1 1.4L8 12.5 6.6 8.4 2.5 7l4.1-1.4L8 1.5z" />
        <circle cx="13" cy="12.4" r="1.2" opacity="0.78" />
      </svg>
    );
  if (mood === "noticing")
    return (
      <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d="M8 2.4l1.1 3.6 3.6 1.1-3.6 1.1L8 11.8 6.9 8.2 3.3 7.1l3.6-1.1L8 2.4z" />
      </svg>
    );
  if (mood === "thinking")
    return (
      <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <circle cx="4.5" cy="10.8" r="1.2" opacity="0.65" />
        <circle cx="7.6" cy="8.4" r="1.6" opacity="0.82" />
        <circle cx="11.2" cy="5.4" r="2.1" />
      </svg>
    );
  return null;
}

type MentorFigureProps = {
  mentor: { ground: string; src: string; srcSet: string };
  near?: boolean;
  mood?: string | null;
  side?: string;
  hideBadge?: boolean;
  ref?: Ref<HTMLImageElement>;
  sizes?: string;
};

/** A painted mentor in its medallion, the head standing out of it; --d on the element around it is
 *  the width. near: it has noticed somebody (it rises and glows). mood: rest | noticing | thinking |
 *  concerned | checking | pleased. ref: the painting, to nod with. */
export default function MentorFigure({
  mentor,
  near,
  mood = "rest",
  side = "right",
  hideBadge = false,
  ref,
  sizes = "9rem",
}: MentorFigureProps) {
  const showBadge = !hideBadge && mood && mood !== "rest";
  const modalPaused = useModalOpen();
  return (
    <>
      <span
        className={styles.disc}
        data-near={near || undefined}
        data-mood={mood}
        style={{ "--ground": mentor.ground } as CSSProperties}
      />
      <span className={styles.window} data-near={near || undefined} data-mood={mood}>
        <span className={styles.breath} data-paused={modalPaused || undefined}>
          <img
            ref={(image) => {
              sizedPicture(mentor.src, mentor.srcSet, sizes)(image);
              if (typeof ref === "function") ref(image);
              else if (ref) ref.current = image;
            }}
            className={styles.bust}
            alt=""
            width="336"
            height="336"
            decoding="async"
            draggable="false"
          />
        </span>
      </span>
      {showBadge && (
        <span className={styles.badge} data-mood={mood} data-side={side} aria-hidden="true">
          <MoodGlyph mood={mood} />
        </span>
      )}
    </>
  );
}

/** Three dots at its head, as if it were loading: only while it is about to say something.
 *  gone: they swell into the bubble that opens. */
export function MentorDots({ on, gone, side }: { on?: boolean; gone?: boolean; side?: string }) {
  const modalPaused = useModalOpen();
  return (
    <span
      className={styles.dots}
      data-on={on || undefined}
      data-gone={gone || undefined}
      data-paused={modalPaused || undefined}
      data-side={side}
      aria-hidden="true"
    >
      <i />
      <i />
      <i />
    </span>
  );
}
