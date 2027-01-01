import useCardWriting from "../editor/useCardWriting.ts";
import styles from "./CardDesk.module.css";
import CardFrame from "./CardFrame.tsx";
import CardTools from "./CardTools.tsx";
import RichField, { type RichFieldHandle } from "./RichField.tsx";

type CardDeskDraft = { question: string; answer: string };
type CardDeskProps = {
  draft: CardDeskDraft;
  errors?: { question?: string; answer?: string };
  frame?: string;
  onChange: (patch: Partial<CardDeskDraft>) => void;
  onSave: () => void;
  questionRef?: React.RefObject<RichFieldHandle | null>;
};

/** One card, written where it will be read: the question above, the answer below, and one row of
 *  tools between them for the part being written. Enter goes from the question to the answer,
 *  Ctrl+Enter saves; the card's own tools stand above its corner. `questionRef` lets the page put the caret back for the next card. */
export default function CardDesk({
  draft,
  errors = {},
  frame = undefined,
  onChange,
  onSave,
  questionRef = undefined,
}: CardDeskProps) {
  const writing = useCardWriting({
    draft,
    errors,
    onChange,
    onSave,
    refs: { question: questionRef },
  });
  return (
    <form
      className={styles.desk}
      data-frame={frame}
      aria-label="Card"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
      onKeyDown={writing.onKeyDown}
    >
      <CardFrame style={frame} />
      <CardTools className={styles.tools} {...writing.tools} />
      <RichField {...writing.question} className={styles.question} />
      <RichField {...writing.answer} className={styles.answer} />
    </form>
  );
}
