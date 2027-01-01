import { useRef } from "react";
import cloth from "../cloth.module.css";
import { sceneFor } from "../covers.ts";
import { layoutOf } from "../themes/cardStyles.ts";
import AnswerFold from "./AnswerFold.tsx";
import Button from "./Button.tsx";
import CardCorner, { aboveTools } from "./CardCorner.tsx";
import CardFrame from "./CardFrame.tsx";
import GiltSheet from "./GiltSheet.tsx";
import Kbd from "./Kbd.tsx";
import styles from "./PaperCard.module.css";
import short from "./PaperCardShort.module.css";
import RichText from "./RichText.tsx";
import { useGrow } from "./slide.ts";
import useCardFit from "./useCardFit.ts";
import useMoreBelow from "./useMoreBelow.ts";
import useWarmAnswer from "./useWarmAnswer.ts";
import WholeCard from "./WholeCard.tsx";

function watchPointer(node: SVGSVGElement | null) {
  if (!node) return undefined;
  const observer = new IntersectionObserver(([entry]) => {
    node.style.animationPlayState = entry.isIntersecting ? "running" : "paused";
  });
  observer.observe(node);
  return () => observer.disconnect();
}

type PaperCardProps = {
  card: { id: string | number; question: string; answer: string };
  course?: {
    id: string | number;
    cover?: string | null;
    icon?: string | null;
    copiedFromId?: string | number | null;
  };
  body?: string;
  frame?: string;
  position?: number;
  total?: number;
  revealed?: boolean;
  invite?: boolean;
  onReveal: () => void;
  onHide?: () => void;
};

/** A real card: question, and once it is turned the answer. It has the size of both from the start. A short pair stands in the middle like
 *  a printed card; code, lists and long texts are set from the left on a wider one, and a text
 *  longer than the card scrolls inside it, fading out before its foot.
 *  body: stack (cards under it) · gilt (GiltSheet: a gilded card, "framed" pressed in) · cloth (one card under it,
 *  its back up: the course's book cloth with gilt lines) · ivory (cotton with a fine line and a thick
 *  lower edge). frame: CardFrame's
 *  styles. onHide: a studied card, with CardCorner in its corner. position, total: "Card 4 of 20" in the corner. invite: the covered answer itself is the button, in place of "Show answer". */
export default function PaperCard({
  card,
  course,
  body = "stack",
  frame = "framed",
  position,
  total,
  revealed = false,
  invite = false,
  onReveal,
  onHide,
}: PaperCardProps) {
  const paper = useRef<HTMLDivElement | null>(null);
  const scroller = useRef<HTMLElement | null>(null);
  const layout = layoutOf(card);
  const more = useMoreBelow(scroller, `${card.id}/${revealed}`);
  useWarmAnswer(card.answer);
  useCardFit(paper, scroller, card, revealed);
  useGrow(paper, scroller, `${card.id}/${revealed}`);
  const room = onHide ? aboveTools : ""; // a studied card has tools in its corner
  const reveal = () => {
    onReveal();
    // the button goes away: the keyboard stays on the card, where the arrows scroll
    scroller.current?.focus({ preventScroll: true });
  };
  return (
    <article
      className={`${styles.card} ${cloth.cloth} ${short.card}`}
      data-body={body}
      data-frame={frame}
      data-sample={invite || undefined}
      data-layout={layout}
      data-scene={course ? sceneFor(course) : undefined}
    >
      {body === "cloth" && <span className={styles.back} />}
      {body === "stack" && (
        <>
          <span className={styles.under} />
          <span className={styles.under} />
        </>
      )}
      <div ref={paper} className={styles.paper}>
        {body === "gilt" && <GiltSheet imprint={frame === "framed"} />}
        <CardFrame style={body === "gilt" && frame === "framed" ? "plain" : frame} />
        {/* the paper around the words serves the next card too (CardSlots) */}
        <section
          key={card.id}
          ref={scroller}
          className={`${styles.scroller} ${short.scroller} ${room}`}
          data-more={more || undefined}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a text longer than the card is scrolled with the keyboard.
          tabIndex={0}
          aria-label="Card"
        >
          <div className={`${styles.text} ${short.text}`}>
            {total && (
              <p className={`${styles.label} ${styles.count} ${short.count}`}>
                Card {position} of {total}
              </p>
            )}
            <div className={`${styles.part} ${short.part}`}>
              <h2 className={styles.label}>Question</h2>
              <div data-prompt="">
                <RichText
                  value={card.question}
                  className={`${styles.question} ${short.question}`}
                />
              </div>
            </div>
            <hr className={`${styles.rule} ${short.rule}`} />
            <div className={`${styles.part} ${short.part}`} data-answer="" aria-live="polite">
              {revealed ? (
                <>
                  <h2 className={styles.label} data-answer-start="">
                    Answer
                  </h2>
                  <RichText value={card.answer} className={`${styles.answer} ${short.answer}`} />
                </>
              ) : invite ? (
                <button
                  data-invite=""
                  aria-live="off"
                  type="button"
                  className={styles.invite}
                  aria-label="Reveal the answer"
                  onClick={reveal}
                >
                  <span className={styles.dots} aria-hidden="true" />
                  <svg
                    ref={watchPointer}
                    className={styles.pointer}
                    aria-hidden="true"
                    width="65"
                    height="68"
                    viewBox="0 0 65 68"
                    fill="none"
                    stroke="#101114"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path
                      className={styles.rays}
                      d="M17 18l-4 -1 M30 15l3 -4 M32 20l5 1"
                      strokeWidth="1.85"
                    />
                    <g className={styles.hand}>
                      <g transform="translate(24 20) rotate(-7)">
                        <path
                          d="M-2.85 20V3C-2.85 -1 2.85 -1 2.85 3V14.5C3 10.7 8.3 10.7 8.3 14.5V16C8.5 12.5 13.6 12.6 13.6 16V18C14 14.5 18.8 15 18.8 18.6V25C18.8 30 16.4 33 16.2 37H1.5C1.4 34 -1 32 -3.2 29L-9 21C-11.2 17.6 -7.5 15.1 -5 17.6Z"
                          fill="white"
                        />
                        <path d="M2.85 14V19 M8.3 15V20 M13.6 17V21" strokeWidth="1.71" />
                      </g>
                    </g>
                  </svg>
                </button>
              ) : (
                // only the shown answer is read out, not the button over it
                <Button
                  data-invite=""
                  aria-live="off"
                  variant="quiet"
                  className={styles.show}
                  onClick={reveal}
                >
                  Show answer <Kbd>Space</Kbd>
                </Button>
              )}
            </div>
          </div>
        </section>
        {/* it stays under the turned card, whose own pictures come a moment later */}
        <WholeCard key={`whole ${card.id}`} card={card} tools={Boolean(onHide)} />
        <AnswerFold box={scroller} id={card.id} revealed={revealed} />
        {onHide && (
          <CardCorner card={card} revealed={revealed} onReveal={onReveal} onHide={onHide} />
        )}
      </div>
    </article>
  );
}
