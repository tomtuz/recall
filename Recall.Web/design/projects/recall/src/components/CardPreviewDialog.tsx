import { type KeyboardEvent, useContext, useMemo, useState } from "react";
import { ShownTheme } from "../shownTheme.ts";
import { faceFor, useStudyFace } from "../themes/cardFaces.ts";
import { useLayouts } from "../themes/layouts.ts";
import Button from "./Button.tsx";
import styles from "./CardPreviewDialog.module.css";
import cardStyles from "./CardTuning.module.css";
import Dialog from "./Dialog.tsx";
import StudyCard from "./StudyCard.tsx";
import { useStudyTuning } from "./StudyStage.tsx";
import SwipeAway from "./SwipeAway.tsx";

type Shown = { id?: number | string; question?: string; answer?: string; hint?: string };

type CardPreviewDialogProps = {
  card: Shown;
  cards?: Shown[];
  topic?: string;
  index?: number;
  onClose: (index: number) => void;
};

/** Shows the real study card directly — no embedded Study shell, bar, room or backdrop —
 *  so opening preview is as fast as showing a card in Study. */
export default function CardPreviewDialog({
  card,
  cards,
  topic = "Preview",
  index = 0,
  onClose,
}: CardPreviewDialogProps) {
  const layouts = useLayouts();
  const gallery = useContext(ShownTheme);
  const design = layouts?.base ?? gallery ?? "books";
  const list = useMemo(
    () =>
      (cards?.length ? cards : [card]).map((item, i) => ({
        ...item,
        id: item.id ?? `draft-${i}`,
        question: item.question || "No question yet",
        answer: item.answer || "No answer yet",
      })),
    [card, cards],
  );
  const [at, setAt] = useState(() => Math.min(Math.max(0, index), list.length - 1));
  const [revealed, setRevealed] = useState(false);
  const current = list[at] ?? list[0];
  const multiple = list.length > 1;
  const course = useMemo(() => ({ id: 1, title: topic }), [topic]);
  const selection = useStudyFace(design, course);
  const { Card, scope, props } = useMemo(
    () => faceFor(selection, design, course, layouts?.original.looks),
    [selection, design, course, layouts?.original.looks],
  );
  const tuning = useStudyTuning(design);

  const reveal = () => setRevealed(true);
  const hide = () => setRevealed(false);
  const step = (delta: number) => {
    const next = at + delta;
    if (next < 0 || next >= list.length) return;
    setAt(next);
    setRevealed(false);
  };
  const next = multiple && at < list.length - 1 ? () => step(1) : undefined;
  const prev = multiple && at > 0 ? () => step(-1) : undefined;

  function onTap(target: Element) {
    if (!revealed) reveal();
    else if (target.closest("[data-prompt]") && document.getSelection()?.type !== "Range") hide();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === " " && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      setRevealed((open) => !open);
    } else if (event.key === "Enter" && !revealed && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      reveal();
    } else if (event.key === "ArrowRight" && next) {
      event.preventDefault();
      next();
    } else if (event.key === "ArrowLeft" && prev) {
      event.preventDefault();
      prev();
    }
  }

  const cardNode = (
    <Card
      key={Card === StudyCard ? current.id : "paper"}
      card={current}
      course={course}
      topic={topic}
      position={at + 1}
      total={list.length}
      fit
      revealed={revealed}
      onReveal={reveal}
      onHide={hide}
      {...props}
    />
  );

  return (
    <Dialog
      title="Card preview"
      description={multiple ? `Card ${at + 1} of ${list.length}` : undefined}
      size="lg"
      fill="fit"
      className={styles.dialog}
      onKeyDown={onKeyDown}
      onRequestClose={() => onClose(at)}
      footer={
        multiple ? (
          <div className={styles.nav}>
            <Button variant="quiet" disabled={!prev} onClick={prev}>
              Previous
            </Button>
            <Button variant="quiet" disabled={!next} onClick={next}>
              Next
            </Button>
          </div>
        ) : null
      }
    >
      <div className={`${styles.stage} ${cardStyles.tuning}`} {...tuning}>
        <SwipeAway enabled word="Next" onAway={next} onBack={prev ?? null} onTap={onTap}>
          <div
            {...scope}
            style={{ background: "none" }}
            className={[styles.face, scope?.className].filter(Boolean).join(" ")}
            data-face={selection === "original" ? undefined : selection}
          >
            {cardNode}
          </div>
        </SwipeAway>
      </div>
    </Dialog>
  );
}
