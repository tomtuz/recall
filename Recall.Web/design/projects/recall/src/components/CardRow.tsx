import { Fragment } from "react";
import { plainText, rowParts } from "../cardText.ts";
import { href } from "../route.ts";
import { splitTags } from "../tags.ts";
import styles from "./CardRow.module.css";
import Chip from "./Chip.tsx";
import DifficultyStars from "./DifficultyStars.tsx";
import IconButton from "./IconButton.tsx";
import { IconCopy, IconEdit, IconEye, IconImage, IconTrash } from "./Icons.tsx";

type CardRowCard = {
  id?: number | string;
  question: string;
  answer: string;
  tags?: string;
  difficulty?: number;
  state?: string;
  dueInDays?: number | null;
};

/** Card text as a row shows it: words, code in mono, formulas as text, pictures as a marker. */
function Preview({ text }: { text: string }) {
  return rowParts(text).map((part) => (
    <Fragment key={part.start}>
      {part.space && " "}
      {part.kind === "text" ? (
        part.text
      ) : (
        <span className={styles[part.kind]}>
          {part.kind === "media" && <IconImage size={14} />}
          {part.text}
        </span>
      )}
    </Fragment>
  ));
}

const STATE_TONE: Record<string, "info" | "warning" | "danger" | "leaf"> = {
  New: "info",
  Learning: "warning",
  Relearning: "danger",
  Review: "leaf",
};

export function dueText(card: { state?: string; dueInDays?: number | null }) {
  if (card.state === "New" || card.dueInDays == null) return null;
  if (card.dueInDays < 0) return "overdue";
  if (card.dueInDays === 0) return "due today";
  if (card.dueInDays === 1) return "due tomorrow";
  return `due in ${card.dueInDays} days`;
}

type CardRowProps = {
  card: CardRowCard;
  onOpen: () => void;
  onPreview?: () => void;
  onCopy?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onDifficulty?: (difficulty: number) => void;
  progress?: boolean;
  hideAnswer?: boolean;
  fresh?: boolean;
};

/** One card in a topic list: the question opens the viewer (the whole row is its hit area),
 *  edit/delete and the difficulty stars stay independent controls above that area.
 *  Progress (state, due) is shown only when the caller passes `progress`; the eye (`onPreview`)
 *  shows the card alone, as studied. A phone shows the words and the progress only. */
export default function CardRow({
  card,
  onOpen,
  onPreview,
  onCopy = undefined,
  onEdit = undefined,
  onDelete = undefined,
  onDifficulty = undefined,
  progress = false,
  hideAnswer = false,
  fresh = false,
}: CardRowProps) {
  const tags = splitTags(card.tags);
  const due = progress ? dueText(card) : null;
  return (
    <li className={styles.row} data-fresh={fresh ? "true" : undefined}>
      <div className={styles.text}>
        <h3 className={styles.question}>
          <button type="button" className={styles.open} aria-haspopup="dialog" onClick={onOpen}>
            <Preview text={card.question} />
          </button>
        </h3>
        {!hideAnswer && (
          <p className={styles.answer}>
            <Preview text={card.answer} />
          </p>
        )}
      </div>
      <div className={styles.meta}>
        {progress && card.state && (
          <Chip tone={STATE_TONE[card.state]} className={due ? styles.stateToo : ""}>
            {card.state}
          </Chip>
        )}
        {due && (
          <Chip tone={(card.dueInDays ?? 0) <= 0 ? "honey" : "outline"} mono>
            {due}
          </Chip>
        )}
        {tags.map((tag) => (
          <Chip
            key={tag}
            tone="outline"
            className={`${styles.raised} ${styles.tag}`}
            href={href("library", { find: `#${tag}` })}
            title={`Decks with #${tag}`}
          >
            #{tag}
          </Chip>
        ))}
        <span className={styles.controls}>
          <span className={styles.raised}>
            <DifficultyStars
              value={card.difficulty}
              onChange={onDifficulty}
              label={`Difficulty of “${plainText(card.question)}”`}
            />
          </span>
          {(onPreview || onEdit) && (
            <span className={`${styles.raised} ${styles.actions}`}>
              {onPreview && (
                <IconButton
                  size="sm"
                  label={`Preview card: ${plainText(card.question)}`}
                  icon={<IconEye />}
                  aria-haspopup="dialog"
                  onClick={onPreview}
                />
              )}
              {onCopy && (
                <IconButton
                  size="sm"
                  className={styles.copy}
                  label={`Copy card: ${plainText(card.question)}`}
                  icon={<IconCopy />}
                  onClick={onCopy}
                />
              )}
              {onEdit && (
                <>
                  <IconButton
                    size="sm"
                    label={`Edit card: ${plainText(card.question)}`}
                    icon={<IconEdit />}
                    aria-haspopup="dialog"
                    onClick={onEdit}
                  />
                  <IconButton
                    size="sm"
                    variant="danger"
                    label={`Delete card: ${plainText(card.question)}`}
                    icon={<IconTrash />}
                    onClick={onDelete}
                  />
                </>
              )}
            </span>
          )}
        </span>
      </div>
    </li>
  );
}
