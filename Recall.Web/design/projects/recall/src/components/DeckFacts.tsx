import { href, lookHref } from "../route.ts";
import { toStudy } from "../themes/decks.ts";
import AdminChange from "./AdminChange.tsx";
import BookCover from "./BookCover.tsx";
import Button from "./Button.tsx";
import styles from "./DeckFacts.module.css";
import {
  IconArrowRight,
  IconEdit,
  IconEye,
  IconImage,
  IconList,
  IconMore,
  IconSeal,
  IconSparkle,
  IconTrash,
} from "./Icons.tsx";
import Menu from "./Menu.tsx";
import PromotedMark from "./PromotedMark.tsx";

type DeckActions = {
  onEdit?: () => void;
  onDeleteCourse?: () => void;
  onCover?: () => void;
  onIcon?: () => void;
  onAi?: () => void;
  onCopy?: () => void;
};
type DeckCourse = {
  id: number | string;
  title: string;
  icon?: string | null;
  cover?: string | null;
  promoted?: boolean;
};
type DeckStats = {
  due?: number | null;
  newCount?: number | null;
  review?: number | null;
  cardCount: number;
  topicCount?: number;
  learning?: number | null;
};

/** What changes a deck of one's own, for a menu. */
export const deckEdits = (actions: DeckActions, course: DeckCourse) => [
  {
    label: "Look through the cards",
    icon: <IconEye />,
    deckGroup: "details" as const,
    href: lookHref(course.id),
  },
  {
    label: "Manage topics",
    icon: <IconList />,
    deckGroup: "details" as const,
    href: href("topics", { course: course.id }),
  },
  {
    label: "Name and description",
    icon: <IconEdit />,
    haspopup: "dialog" as const,
    onSelect: actions.onEdit,
  },
  {
    label: "Picture on the book",
    icon: <IconImage />,
    haspopup: "dialog" as const,
    onSelect: actions.onCover,
  },
  {
    label: "Icon",
    icon: <IconSeal />,
    haspopup: "dialog" as const,
    onSelect: actions.onIcon,
  },
  {
    label: "Add cards with AI",
    deckGroup: "ai" as const,
    icon: <IconSparkle />,
    haspopup: "dialog" as const,
    onSelect: actions.onAi,
  },
  ...(actions.onDeleteCourse
    ? [
        {
          label: "Delete course",
          icon: <IconTrash />,
          onSelect: actions.onDeleteCourse,
          tone: "danger" as const,
        },
      ]
    : []),
];

type DeckFactsProps = {
  course: DeckCourse;
  stats: DeckStats;
  topics: number;
  owned?: boolean;
  adminChangedAt?: number;
  actions?: DeckActions;
};

/** The side of an opened deck: its cover, what is to study and learned, and the one thing to do
 *  with it. An own deck's book is a button that changes its picture.
 *  `actions`: onCover, onEdit, onIcon, onAi, and onCopy for a deck of somebody else
 *  that may be copied. */
export default function DeckFacts({
  course,
  stats,
  topics,
  owned,
  adminChangedAt,
  actions = {},
}: DeckFactsProps) {
  const count = toStudy(stats);
  const facts = [
    owned && ["Due", stats.due],
    owned && ["New", stats.newCount],
    owned && ["Learned", stats.review],
    ["Cards", stats.cardCount],
    ["Topics", topics],
  ].filter(Boolean) as [string, number][];
  return (
    <aside className={styles.side} aria-label="About this deck">
      <span className={styles.cover}>
        <BookCover course={course} size="mini" />
        {owned && (
          <button
            type="button"
            className={styles.change}
            aria-label="Change the picture"
            title="Change the picture"
            aria-haspopup="dialog"
            onClick={actions.onCover}
          >
            <span className={styles.pencil}>
              <IconEdit size={16} />
            </span>
          </button>
        )}
      </span>
      {course.promoted && <PromotedMark />}
      <dl className={styles.facts}>
        {facts.map(([name, value]) => (
          <div key={name} data-now={(name === "Due" && value > 0) || undefined}>
            <dt>{name}</dt>
            <dd key={value}>{value}</dd>
          </div>
        ))}
      </dl>
      {adminChangedAt && <AdminChange at={adminChangedAt} />}
      {(owned || actions.onCopy) && (
        <div className={styles.actions}>
          {owned ? (
            <>
              {count > 0 && (
                <Button
                  variant="strong"
                  className={styles.main}
                  href={href("study", { course: course.id })}
                  iconEnd={<IconArrowRight />}
                >
                  Study
                </Button>
              )}
              <Menu
                label="Edit the deck"
                trigger={<IconMore />}
                variant="quiet"
                align="beside"
                items={deckEdits(actions, course)}
              />
            </>
          ) : (
            <Button variant="strong" className={styles.main} onClick={actions.onCopy}>
              Copy to my library
            </Button>
          )}
        </div>
      )}
    </aside>
  );
}
