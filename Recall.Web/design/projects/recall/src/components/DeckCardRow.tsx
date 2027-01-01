import { href } from "../route.ts";
import { whenDue } from "../themes/decks.ts";
import CardMenu from "./CardMenu.tsx";
import styles from "./DeckCardRow.module.css";

type DeckCardRowCard = { id: number | string; state?: string; dueInDays?: number | null };
type DeckCardRowTopic = { id: number | string; courseId?: number | string; title: string };
type DeckCardRowActions<
  C extends DeckCardRowCard = DeckCardRowCard,
  T extends DeckCardRowTopic = DeckCardRowTopic,
> = {
  onCopyCard?: (card: C) => unknown;
  onDuplicate?: (card: C) => unknown;
  onMove?: (card: C, topic: T) => unknown;
  onDelete?: (card: C) => unknown;
};
type DeckCardRowProps<
  C extends DeckCardRowCard = DeckCardRowCard,
  T extends DeckCardRowTopic = DeckCardRowTopic,
> = {
  card: C;
  topic: T;
  text: string;
  topics?: T[];
  owned?: boolean;
  actions?: DeckCardRowActions<C, T>;
};

const EMPTY_ACTIONS = {};

/** One card of an opened deck on one line: its question, its topic and when it comes back. An own
 *  card opens in the editor and has its menu (CardMenu, with `topics` and `actions`). */
export default function DeckCardRow<C extends DeckCardRowCard, T extends DeckCardRowTopic>({
  card,
  topic,
  text,
  topics,
  owned,
  actions = EMPTY_ACTIONS,
}: DeckCardRowProps<C, T>) {
  const when = whenDue(card);
  const edit = href("add", { course: topic.courseId, topic: topic.id, card: card.id });
  return (
    <li className={styles.row} data-line={card.id} data-owned={owned || undefined}>
      {owned ? (
        <a className={styles.question} href={edit}>
          <span>{text}</span>
        </a>
      ) : (
        <span className={styles.question}>
          <span>{text}</span>
        </span>
      )}
      <span className={styles.topic}>{topic.title}</span>
      {owned && (
        <>
          <span className={styles.when} data-now={when === "Today" || undefined}>
            {when}
          </span>
          <CardMenu
            card={card}
            topic={topic}
            text={text}
            topics={topics}
            actions={actions}
            triggerClassName={styles.more}
          />
        </>
      )}
    </li>
  );
}
