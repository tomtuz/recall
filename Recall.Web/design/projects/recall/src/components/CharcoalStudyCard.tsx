import { useRef } from "react";
import AnswerFold from "./AnswerFold.tsx";
import CardCorner, { aboveTools } from "./CardCorner.tsx";
import styles from "./CharcoalStudyCard.module.css";
import Kbd from "./Kbd.tsx";
import RichText from "./RichText.tsx";
import useCardFit from "./useCardFit.ts";
import useMoreBelow from "./useMoreBelow.ts";
import useWarmAnswer from "./useWarmAnswer.ts";

type CharcoalStudyCardProps = {
  card: { id: number | string; question: string; answer: string; hint?: string };
  course?: { title?: string } | null;
  position?: number;
  total?: number;
  revealed?: boolean;
  onReveal?: () => void;
  onHide?: () => void;
};

/** Matte obsidian study card for the Charcoal theme: 10px-inset warm brass hairline frame,
 *  display serif question, brass rule divider, editorial answer & recessed dark code wells. */
export default function CharcoalStudyCard({
  card,
  course,
  position,
  total,
  revealed = false,
  onReveal,
  onHide,
}: CharcoalStudyCardProps) {
  const scroller = useRef<HTMLElement | null>(null);
  useCardFit(scroller, scroller, card, revealed);
  const more = useMoreBelow(scroller, `${card.id}/${revealed}`);
  useWarmAnswer(card.answer);
  const reveal = () => {
    onReveal?.();
    scroller.current?.focus({ preventScroll: true });
  };

  return (
    <article className={styles.card}>
      <div className={styles.frame}>
        {/* the paper around it serves the next card too (CardSlots) */}
        <section
          key={card.id}
          ref={scroller}
          className={`${styles.scroller} ${onHide ? aboveTools : ""}`}
          data-more={more || undefined}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard scroll for long cards.
          tabIndex={0}
          aria-label="Study card"
        >
          <span className={styles.kicker}>
            Question
            {total && (
              <span>
                Card {position} of {total}
              </span>
            )}
          </span>
          <div data-prompt="" className={styles.question}>
            <RichText value={card.question} />
          </div>

          {revealed ? (
            <div className={styles.revealed} data-answer="">
              <hr className={styles.rule} />
              <span className={styles.kicker} data-answer-start="">
                Answer
              </span>
              <div className={styles.answer}>
                <RichText value={card.answer} />
              </div>
              {course?.title && <div className={styles.deckTag}>{course.title}</div>}
            </div>
          ) : (
            <div className={styles.revealRow} data-invite="">
              <button type="button" className={styles.revealBtn} onClick={reveal}>
                <span>Show answer</span>
                <Kbd>Space</Kbd>
              </button>
            </div>
          )}
        </section>
        <AnswerFold box={scroller} id={card.id} revealed={revealed} />
        {onHide && (
          <CardCorner card={card} revealed={revealed} onReveal={onReveal} onHide={onHide} />
        )}
      </div>
    </article>
  );
}
