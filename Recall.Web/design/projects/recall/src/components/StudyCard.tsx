import { type ReactNode, type Ref, use, useEffect, useRef } from "react";
import { OpenSettings } from "../openSettings.ts";
import AnswerFold from "./AnswerFold.tsx";
import Button from "./Button.tsx";
import CardCorner, { aboveTools } from "./CardCorner.tsx";
import CardSlots from "./CardSlots.tsx";
import IconButton from "./IconButton.tsx";
import { IconCog, IconEye, IconEyeOff } from "./Icons.tsx";
import Kbd from "./Kbd.tsx";
import RichText from "./RichText.tsx";
import styles from "./StudyCard.module.css";
import SwipeAway from "./SwipeAway.tsx";
import useCardFit from "./useCardFit.ts";
import useMoreBelow from "./useMoreBelow.ts";
import useWarmAnswer from "./useWarmAnswer.ts";

type Sheet = {
  card: { id?: string | number; question: string; answer: string; hint?: string };
  topic: ReactNode;
  position: number;
};

type StudyCardProps = Sheet & {
  before?: Sheet | null;
  after?: Sheet | null;
  total: number;
  revealed: boolean;
  onReveal: () => void;
  onHide?: () => void;
  onSkip?: () => void;
  onStep?: () => void;
  onBack?: (() => void) | null;
  skipWord?: string;
  pending?: string | null;
  manageFocus?: boolean;
  fit?: boolean;
  preview?: boolean;
  children?: ReactNode;
};

type StudySheetProps = Sheet & {
  total: number;
  revealed?: boolean;
  answer?: Ref<HTMLHeadingElement>;
  onReveal?: () => void;
  onHide?: () => void;
};

function StudySheet({
  card,
  topic,
  position,
  total,
  revealed = false,
  answer,
  onReveal,
  onHide,
}: StudySheetProps) {
  const body = useRef<HTMLDivElement | null>(null);
  useCardFit(body, body, card, revealed);
  const more = useMoreBelow(body, `${card.id}/${revealed}`);
  useWarmAnswer(card.answer);
  return (
    <div className={styles.sheet}>
      <header className={styles.head}>
        <span className={styles.topic}>{topic}</span>
        <span className={styles.position}>
          {position} / {total}
        </span>
      </header>
      <div
        ref={body}
        className={`${styles.body} ${onHide ? aboveTools : ""}`}
        data-more={more || undefined}
      >
        <div data-prompt="">
          <RichText value={card.question} className={styles.question} />
        </div>
        {revealed && (
          <div className={styles.revealed} data-answer="">
            <h2 className={styles.answerLabel} ref={answer} tabIndex={-1} data-answer-start="">
              Answer
            </h2>
            <RichText value={card.answer} className={styles.answer} />
            {card.hint && (
              <div className={styles.hint}>
                <span>Hint</span> <RichText value={card.hint} className={styles.hintText} />
              </div>
            )}
          </div>
        )}
      </div>
      <AnswerFold box={body} id={card.id} revealed={revealed} />
      {onHide && <CardCorner card={card} revealed={revealed} onReveal={onReveal} onHide={onHide} />}
    </div>
  );
}

/** The review card: a sheet, and one place under it that holds "Show answer", then the ratings (children), so nothing
 *  moves on reveal. Hidden state exposes only the question (and topic). With `manageFocus`,
 *  revealing moves focus to the answer so the rating buttons come next in reading order.
 *  With `fit` (the study screen) the card never outgrows the window: its text scrolls inside.
 *  onHide: a tap on the question hides the answer again; with no ratings under it the card keeps a
 *  button for that. onSkip: a finger can push the sheet off to the side, and a phone has a button
 *  for it; onStep: the same without the button. onBack: to the right it goes back.
 *  before, after: the cards it goes to, drawn beforehand on a phone. */
export default function StudyCard({
  card,
  topic,
  position,
  before = null,
  after = null,
  total,
  revealed,
  onReveal,
  onHide = undefined,
  onSkip = undefined,
  onStep = undefined,
  onBack = undefined,
  skipWord = "Skip",
  pending = null,
  manageFocus = false,
  fit = false,
  preview = false,
  children = null,
}: StudyCardProps) {
  const answer = useRef<HTMLHeadingElement | null>(null);
  const showButton = useRef<HTMLButtonElement | null>(null);

  // Only the study page moves focus; a gallery demo must not steal it on load.
  // biome-ignore lint/correctness/useExhaustiveDependencies: A new card id intentionally resets focus even when reveal state is unchanged.
  useEffect(() => {
    if (!manageFocus) return;
    if (revealed) answer.current?.focus({ preventScroll: true });
    else showButton.current?.focus({ preventScroll: true });
  }, [revealed, card.id, manageFocus]);

  const settings = use(OpenSettings);
  const onAway = onSkip ?? onStep;
  const again = Boolean(onHide && !children && !preview); // "Hide answer" stands where "Show answer" did
  const tap = (at: Element) => {
    if (!revealed) onReveal();
    else if (at.closest("[data-prompt]") && document.getSelection()?.type !== "Range") onHide?.();
  };
  const shown: Sheet = { card, topic, position };
  const slot = (at: Sheet) => ({
    id: at.card.id ?? "card",
    words: `${at.card.question}\n${at.card.answer}`,
    draw: () => (
      <StudySheet
        key={at.card.id}
        {...at}
        total={total}
        revealed={at === shown && revealed}
        answer={at === shown ? answer : undefined}
        onReveal={onReveal}
        onHide={again ? undefined : onHide}
      />
    ),
  });
  return (
    <article
      data-visit-part="card"
      className={styles.card}
      data-fit={fit || undefined}
      data-revealed={revealed || undefined}
      aria-roledescription="flashcard"
      aria-label={`Card ${position} of ${total}`}
    >
      {onAway || onBack || again ? (
        <SwipeAway
          enabled={pending == null}
          word={skipWord}
          onAway={onAway}
          onBack={onBack}
          onTap={tap}
        >
          <CardSlots
            shown={slot(shown)}
            before={before && slot(before)}
            after={after && slot(after)}
          />
        </SwipeAway>
      ) : (
        slot(shown).draw()
      )}
      {children && (revealed || fit) && (
        <div className={styles.foot} inert={!revealed}>
          {children}
        </div>
      )}
      {revealed && again && (
        <div className={styles.cta} data-alone="">
          <Button variant="quiet" size="lg" icon={<IconEyeOff />} onClick={onHide}>
            Hide answer
          </Button>
          <span className={styles.key} aria-hidden="true">
            or press <Kbd>Space</Kbd>
          </span>
        </div>
      )}
      {!revealed && !preview && (
        <div
          className={styles.cta}
          data-skip={onSkip ? "" : undefined}
          data-alone={children ? undefined : ""}
          data-settings={onSkip && settings ? "" : undefined}
        >
          {onSkip && settings && (
            <IconButton
              label="Settings"
              variant="quiet"
              aria-haspopup="dialog"
              icon={<IconCog size={24} />}
              className={styles.settings}
              onClick={settings}
            />
          )}
          {/* data-autofocus: a modal (the card preview) opening around it focuses it, so Space reveals */}
          <Button
            ref={showButton}
            variant="strong"
            size="lg"
            icon={<IconEye />}
            onClick={onReveal}
            data-autofocus={manageFocus || undefined}
          >
            Show answer
          </Button>
          {onSkip && (
            <Button variant="quiet" size="lg" className={styles.skip} onClick={onSkip}>
              {skipWord}
            </Button>
          )}
          <span className={styles.key} aria-hidden="true">
            or press <Kbd>Space</Kbd>
          </span>
        </div>
      )}
    </article>
  );
}
