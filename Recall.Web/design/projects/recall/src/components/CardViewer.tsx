import { useContext, useEffect, useRef, useState } from "react";
import a11y from "../a11y.module.css";
import { plainText } from "../cardText.ts";
import type { CardFacts } from "../liveFacts.ts";
import { href } from "../route.ts";
import { splitTags } from "../tags.ts";
import Button from "./Button.tsx";
import styles from "./CardViewer.module.css";
import Chip from "./Chip.tsx";
import Dialog from "./Dialog.tsx";
import DifficultyStars from "./DifficultyStars.tsx";
import { DialogInline } from "./dialogInline.ts";
import HideAnswer from "./HideAnswer.tsx";
import {
  IconChevronLeft,
  IconChevronRight,
  IconCopy,
  IconEdit,
  IconEye,
  IconTrash,
} from "./Icons.tsx";
import ReviewFacts from "./ReviewFacts.tsx";
import RichText from "./RichText.tsx";
import Switch from "./Switch.tsx";
import useSwipeAway from "./useSwipeAway.ts";

type CardViewerCard = {
  id: number | string;
  question: string;
  answer: string;
  hint?: string;
  tags?: string;
  difficulty?: number;
  state?: string;
  dueInDays?: number | null;
  intervalDays?: number;
  reps?: number;
};
type CardViewerProps<C extends CardViewerCard = CardViewerCard> = {
  cards: C[];
  index: number;
  onIndex: (next: number) => void;
  onClose: () => void;
  topicTitle?: string;
  progress?: boolean;
  hideAnswers?: boolean;
  onPreview?: (card: C) => unknown;
  onCopy?: (card: C) => unknown;
  onCopyJson?: (card: C) => unknown;
  onEdit?: (card: C) => unknown;
  onDelete?: (card: C) => unknown;
  onDifficulty?: (card: C, difficulty: number) => unknown;
  /** the exact dates of a card, asked when the reader opens "Next review" */
  onDetails?: (card: C) => Promise<CardFacts>;
};

const editable = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  !!el.closest('input, textarea, select, button, [role="radio"], [contenteditable="true"]');

type CardViewerBodyProps<C extends CardViewerCard> = Omit<
  CardViewerProps<C>,
  "cards" | "onClose" | "topicTitle" | "hideAnswers"
> & {
  card: C;
  hide: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  inline: boolean;
  progress: boolean;
};

/** One frame for every card of the list; going to another card forgets what was shown or hidden. */
function CardViewerBody<C extends CardViewerCard>({
  card,
  hide,
  hasPrev,
  hasNext,
  index,
  inline,
  progress,
  onIndex,
  onPreview,
  onCopy,
  onCopyJson,
  onEdit,
  onDelete,
  onDifficulty,
  onDetails,
}: CardViewerBodyProps<C>) {
  // what a tap did to this card, until the switch below says otherwise for all of them
  const [turned, setTurned] = useState<{ at: string; hide: boolean; open: boolean } | null>(null);
  const at = `${index}:${card.id}`;
  if (turned && turned.at !== at) setTurned(null); // whichever way the reader went on
  const heading = useRef<HTMLDivElement | null>(null);
  const answerRef = useRef<HTMLElement | null>(null);
  const showRef = useRef<HTMLButtonElement | HTMLAnchorElement | null>(null);
  const slide = useRef<HTMLDivElement | null>(null);
  const [liveNote, setLiveNote] = useState("");
  const showAnswer = turned?.at === at && turned.hide === hide ? turned.open : !hide;
  const turn = (open: boolean) => {
    setTurned({ at, hide, open });
    setLiveNote(open ? `Answer: ${plainText(card.answer)}` : "Answer hidden.");
    if (inline) return;
    requestAnimationFrame(() =>
      (open ? answerRef.current : showRef.current)?.focus({ preventScroll: true }),
    );
  };
  const tags = splitTags(card.tags);

  useSwipeAway(slide, {
    onAway: hasNext ? () => onIndex(index + 1) : undefined,
    onBack: hasPrev ? () => onIndex(index - 1) : null,
    onTap: (el) => {
      if (el.closest("[data-prompt]") && document.getSelection()?.type !== "Range")
        turn(!showAnswer);
    },
  });

  // drawn in place (the gallery) it leaves the focus alone, as a page section would
  // biome-ignore lint/correctness/useExhaustiveDependencies: another card starts from its top, with the keyboard in it.
  useEffect(() => {
    if (inline) return;
    heading.current?.focus({ preventScroll: true });
    const dialog = slide.current?.closest("dialog");
    (dialog?.querySelector<HTMLElement>(":scope > [data-sheet]") ?? dialog)?.scrollTo(0, 0);
  }, [inline, at]);

  function onKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    if (event.defaultPrevented || editable(event.target)) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return; // the browser's own: Alt+Left is Back
    if (event.key === "ArrowLeft" && hasPrev) onIndex(index - 1);
    else if (event.key === "ArrowRight" && hasNext) onIndex(index + 1);
    else if (event.key === " ") turn(!showAnswer);
    else return;
    event.preventDefault();
  }

  return (
    <div ref={slide} className={styles.slide}>
      <p className={a11y.srOnly} role="status" aria-live="polite">
        {liveNote}
      </p>
      <article
        key={at}
        className={styles.card}
        onKeyDown={onKeyDown}
        aria-roledescription="flashcard"
      >
        <div className={styles.question} ref={heading} tabIndex={-1} data-prompt="">
          <RichText value={card.question} />
        </div>
        {card.hint && (
          <div className={styles.hint}>
            <span className={styles.label}>Hint</span>{" "}
            <RichText value={card.hint} className={styles.hintText} />
          </div>
        )}
        <section ref={answerRef} className={styles.answer} aria-label="Answer" tabIndex={-1}>
          <div className={styles.line}>
            {showAnswer && <HideAnswer onHide={() => turn(false)} />}
            <span className={styles.label}>Answer</span>
          </div>
          {showAnswer ? (
            <RichText value={card.answer} className={styles.answerText} />
          ) : (
            <Button
              ref={showRef}
              variant="honey"
              icon={<IconEye />}
              onClick={() => turn(true)}
              data-autofocus
            >
              Show answer
            </Button>
          )}
        </section>
        <div className={styles.meta}>
          <DifficultyStars
            value={card.difficulty}
            onChange={onDifficulty ? (d: number) => onDifficulty(card, d) : undefined}
            caption={!!onDifficulty}
          />
          {tags.map((tag) => (
            <Chip
              key={tag}
              tone="outline"
              href={href("library", { find: `#${tag}` })}
              title={`Decks with #${tag}`}
            >
              #{tag}
            </Chip>
          ))}
        </div>
        {progress ? (
          <ReviewFacts card={card} onDetails={onDetails && (() => onDetails(card))} />
        ) : (
          <p className={styles.note}>
            Review progress is personal. Add this course to yours to study it with your own
            schedule.
          </p>
        )}
        {(onPreview || onEdit) && (
          <div className={styles.manage}>
            {/* two groups that wrap whole on a phone: looking at the card, then changing it */}
            {(onPreview || onCopy) && (
              <span className={styles.group}>
                {onPreview && (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<IconEye />}
                    aria-haspopup="dialog"
                    onClick={() => onPreview(card)}
                  >
                    Preview
                  </Button>
                )}
                {onCopy && (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<IconCopy />}
                    onClick={() => onCopy(card)}
                  >
                    Copy
                  </Button>
                )}
                {onCopyJson && (
                  <Button variant="ghost" size="sm" onClick={() => onCopyJson(card)}>
                    Copy as JSON
                  </Button>
                )}
              </span>
            )}
            {onEdit && (
              <span className={styles.group}>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<IconEdit />}
                  aria-haspopup="dialog"
                  onClick={() => onEdit(card)}
                >
                  Edit
                </Button>
                {onDelete && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className={styles.delete}
                    icon={<IconTrash />}
                    onClick={() => onDelete(card)}
                  >
                    Delete
                  </Button>
                )}
              </span>
            )}
          </div>
        )}
      </article>
    </div>
  );
}

/** Reads one card of a list in a dialog. ←/→ or a swipe step through the list (ignored while focus
 *  is in a field or control); a tap on the question or Space hides the answer and shows it again.
 *  "Hide answers" turns browsing into self-testing; the hint stays
 *  visible as on the card itself. hideAnswers: it starts so. A tag leads to the decks that have it. Progress is personal and shown only to the owner. */
export default function CardViewer<C extends CardViewerCard>({
  cards,
  index,
  onIndex,
  onClose,
  topicTitle,
  progress = false,
  hideAnswers = false,
  onPreview,
  onCopy,
  onCopyJson,
  onEdit,
  onDelete,
  onDifficulty,
  onDetails,
}: CardViewerProps<C>) {
  const card = cards[index];
  const [hide, setHide] = useState(hideAnswers);
  const [stepNote, setStepNote] = useState("");
  const seenIndex = useRef(index);
  useEffect(() => {
    if (seenIndex.current === index) return;
    seenIndex.current = index;
    setStepNote(`Card ${index + 1} of ${cards.length}.`);
  }, [index, cards.length]);
  const inline = useContext(DialogInline);
  const hasPrev = index > 0;
  const hasNext = index < cards.length - 1;

  if (!card) return null;

  return (
    <Dialog
      title={`Card ${index + 1} of ${cards.length}`}
      description={topicTitle}
      size="lg"
      fill="scroll"
      onRequestClose={onClose}
      footer={
        <div className={styles.nav}>
          <Button
            variant="quiet"
            className={styles.step}
            icon={<IconChevronLeft />}
            disabled={!hasPrev}
            onClick={() => onIndex(index - 1)}
          >
            <span className={styles.stepText}>Previous</span>
          </Button>
          <Switch label="Hide answers" className={styles.hide} checked={hide} onChange={setHide} />
          <Button
            variant="quiet"
            className={styles.step}
            iconEnd={<IconChevronRight />}
            disabled={!hasNext}
            onClick={() => onIndex(index + 1)}
          >
            <span className={styles.stepText}>Next</span>
          </Button>
        </div>
      }
    >
      <p className={a11y.srOnly} role="status" aria-live="polite">
        {stepNote}
      </p>
      <CardViewerBody
        card={card}
        hide={hide}
        hasPrev={hasPrev}
        hasNext={hasNext}
        index={index}
        inline={inline}
        progress={progress}
        onIndex={onIndex}
        onPreview={onPreview}
        onCopy={onCopy}
        onCopyJson={onCopyJson}
        onEdit={onEdit}
        onDelete={onDelete}
        onDifficulty={onDifficulty}
        onDetails={onDetails}
      />
    </Dialog>
  );
}
