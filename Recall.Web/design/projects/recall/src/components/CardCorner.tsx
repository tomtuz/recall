import { use, useRef } from "react";
import { OpenSettings } from "../openSettings.ts";
import { href } from "../route.ts";
import { canManage } from "../store.ts";
import { saveTextSize, TEXT_SIZES, useTextSize } from "../textSize.ts";
import useStudySession from "../useStudySession.ts";
import styles from "./CardCorner.module.css";
import {
  IconCog,
  IconEye,
  IconEyeOff,
  IconList,
  IconPalette,
  IconPencilLine,
  IconRestart,
  IconTextSize,
} from "./Icons.tsx";

/** For the part of a card that scrolls: it ends above the tools, before the answer and after it. */
export const aboveTools = styles.above;

type CardCornerProps = {
  card: { id?: string | number };
  revealed?: boolean;
  onReveal?: () => void;
  onHide?: () => void;
};

/** In the corner of a studied card: a quiet cog, and beside it an eye, open while the answer is
 *  hidden and closed while it shows, which turns the card. The cog alone brings the row of icons out
 *  and puts it away; it stays out from card to card and takes no tap meant for the card.
 *  At the left of the same line the way out of the session; a narrow card lends its place to the row.
 *  The cog needs a session (ActiveStudy) and its settings; the eye onHide. */
export default function CardCorner({ card, revealed = false, onReveal, onHide }: CardCornerProps) {
  const root = useRef<HTMLDivElement | null>(null);
  const settings = use(OpenSettings);
  const session = useStudySession();
  const size = useTextSize();
  const current = session?.card?.id === card.id;
  const open = !!session?.toolsOut;

  const again = (hide?: () => void) => {
    if (revealed)
      hide?.(); // the card itself goes back to its beginning (AnswerFold)
    else root.current?.closest("article")?.querySelector(`.${styles.above}`)?.scrollTo(0, 0);
  };
  const step = TEXT_SIZES.findIndex(({ value }) => value === size);
  const larger = () => {
    if (!saveTextSize(TEXT_SIZES[(step + 1) % TEXT_SIZES.length].value))
      session?.toast("Text size will reset when you reload.");
  };
  const { topic, cardCourse } = (current && session) || {};
  const sizeLabel = `Text size: ${TEXT_SIZES[step].label}`;
  const mayEdit = !!(topic && cardCourse && canManage(session?.viewer, cardCourse));
  const eye = revealed ? "Hide the answer" : "Show the answer";
  return (
    <div ref={root} className={styles.tools} data-card-corner="" data-open={open || undefined}>
      {session && (
        <a
          className={styles.end}
          href={session.course ? href("course", { course: session.course.id }) : href("today")}
        >
          {session.only ? "Close" : "End session"}
        </a>
      )}
      {session && settings && (
        <div className={styles.row} data-row={open || undefined} inert={!open}>
          {cardCourse && (
            <a
              href={href("course", { course: cardCourse.id })}
              aria-label="Cards of this deck"
              title="Cards of this deck"
              onClick={session.stepOut}
            >
              <IconList size={20} />
            </a>
          )}
          <button
            type="button"
            aria-label="Start this card again"
            title="Start this card again"
            disabled={session.pending != null}
            onClick={() => again(session.hide)}
          >
            <IconRestart size={20} />
          </button>
          <button
            type="button"
            aria-label="Card design"
            title="Card design"
            aria-haspopup="dialog"
            onClick={() => settings("card")}
          >
            <IconPalette size={20} />
          </button>
          {mayEdit && topic && cardCourse && (
            <a
              href={href("add", { course: cardCourse.id, topic: topic.id, card: card.id })}
              aria-label="Edit this card"
              title="Edit this card"
              onClick={session.stepOut}
            >
              <IconPencilLine size={20} />
            </a>
          )}
          <button type="button" aria-label={sizeLabel} title={sizeLabel} onClick={larger}>
            <IconTextSize size={20} />
          </button>
        </div>
      )}
      {onHide && (
        <button
          type="button"
          className={styles.eye}
          aria-label={eye}
          title={`${eye} (Space)`}
          onClick={() => (revealed ? again(onHide) : onReveal?.())}
        >
          {revealed ? <IconEyeOff size={20} /> : <IconEye size={20} />}
        </button>
      )}
      {session && settings && (
        <button
          type="button"
          className={styles.cog}
          aria-label="Card options"
          title="Card options"
          aria-expanded={open}
          onClick={session.toggleTools}
        >
          <IconCog size={20} />
        </button>
      )}
    </div>
  );
}
