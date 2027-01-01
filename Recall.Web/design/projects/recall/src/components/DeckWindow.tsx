import { useEffect, useRef, useState } from "react";
import { howMany } from "../howMany.ts";
import { href } from "../route.ts";
import { toStudy } from "../themes/decks.ts";
import AdminChange from "./AdminChange.tsx";
import Button from "./Button.tsx";
import DeckBar, { deckPhone } from "./DeckBar.tsx";
import DeckCardRow from "./DeckCardRow.tsx";
import DeckFacts, { deckEdits } from "./DeckFacts.tsx";
import styles from "./DeckWindow.module.css";
import Dialog from "./Dialog.tsx";
import EmptyState from "./EmptyState.tsx";
import { IconChevronDown, IconPlus } from "./Icons.tsx";
import Menu from "./Menu.tsx";
import ScrollArea from "./ScrollArea.tsx";
import SearchField from "./SearchField.tsx";
import Segmented from "./Segmented.tsx";
import Spoken from "./Spoken.tsx";
import { useLines } from "./slide.ts";
import lines from "./titleLines.module.css";
import useDeckRows from "./useDeckRows.ts";
import useDeckSearch from "./useDeckSearch.ts";
import useMore from "./useMore.ts";

const LINE = 2.79; // rem, the height of a DeckCardRow with its line

type DeckWindowCard = {
  id: number | string;
  question: string;
  answer: string;
  state?: string;
  dueInDays?: number | null;
};
type DeckWindowTopic = { id: number | string; courseId?: number | string; title: string };
type DeckWindowProps<
  C extends DeckWindowCard = DeckWindowCard,
  T extends DeckWindowTopic = DeckWindowTopic,
> = {
  course: { id: number | string; title: string; icon?: string | null; cover?: string | null };
  stats: {
    cardCount: number;
    due?: number | null;
    newCount?: number | null;
    review?: number | null;
    topicCount?: number;
    learning?: number | null;
  };
  cards: { card: C; topic: T }[];
  topics: T[];
  owned?: boolean;
  adminChangedAt?: number;
  actions?: {
    onEdit?: () => void;
    onDeleteCourse?: () => void;
    onCover?: () => void;
    onIcon?: () => void;
    onAi?: () => void;
    onCopy?: () => void;
    onCopyCard?: (card: C) => unknown;
    onDuplicate?: (card: C) => unknown;
    onMove?: (card: C, topic: T) => unknown;
    onDelete?: (card: C) => unknown;
  };
  onClose: (reason?: string) => void;
};

const EMPTY_ACTIONS = {};

/** An opened deck, floating over the library: its facts at the left, its cards one per line at the
 *  right, to search, sort and narrow to a topic. A deck of somebody else is only read and copied.
 *  On a phone the cards have the screen: the facts are a count, the tools DeckBar.
 *  `cards`: { card, topic } in order. `topics`: all of the course.
 *  `actions`: DeckFacts' own, and CardMenu's. */
export default function DeckWindow<C extends DeckWindowCard, T extends DeckWindowTopic>({
  course,
  stats,
  cards,
  topics,
  owned,
  adminChangedAt,
  actions = EMPTY_ACTIONS,
  onClose,
}: DeckWindowProps<C, T>) {
  const {
    search,
    setSearch,
    words,
    filled,
    only,
    setChosen,
    order,
    rows,
    sortLabel,
    sorts,
    filters,
  } = useDeckRows(cards, topics, Boolean(owned));
  const [drawn, rest] = useMore(rows.length, true, "cards");
  const list = useRef<HTMLUListElement | null>(null);
  useLines(list);
  const { tools, searching, toggle } = useDeckSearch(() => setSearch(""));
  const count = toStudy(stats);
  const first = owned && !cards.length;
  const filterKey = `${words}/${only}/${order}`;
  const [liveCount, setLiveCount] = useState("");
  const seenFilter = useRef(filterKey);
  useEffect(() => {
    if (seenFilter.current === filterKey) return;
    seenFilter.current = filterKey;
    setLiveCount(rows.length ? `${howMany(rows.length, "card")} shown.` : "");
  }, [filterKey, rows.length]);
  return (
    <Dialog
      size="lg"
      onRequestClose={onClose}
      className={`${styles.window} ${deckPhone.window}`}
      title={
        <span className={deckPhone.title}>
          <span className={`${deckPhone.name} ${lines.deck}`} title={course.title}>
            {course.title}
          </span>
          <span className={`${deckPhone.only} ${deckPhone.counts}`} aria-hidden="true">
            {owned && count > 0 && <b className={styles.due}>{count} due</b>}
            {only
              ? `${rows.length} of ${cards.length}`
              : `${cards.length} ${cards.length === 1 ? "card" : "cards"}`}
          </span>
        </span>
      }
    >
      <DeckFacts
        course={course}
        stats={stats}
        topics={topics.length}
        owned={owned}
        adminChangedAt={adminChangedAt}
        actions={actions}
      />
      <section className={styles.side} aria-label="Cards of this deck">
        {adminChangedAt && (
          <div className={styles.changed}>
            <AdminChange at={adminChangedAt} />
          </div>
        )}
        {/* Placed before the cards in DOM so phone keyboard/SR reaches Close first; CSS order: 2 keeps it at the foot. */}
        <DeckBar
          course={course}
          toStudy={count}
          owned={owned}
          menu={[
            ...filters,
            ...(owned ? [{ separator: true }, ...deckEdits(actions, course)] : []),
          ]}
          searching={searching}
          onSearch={toggle}
          onCopy={actions.onCopy}
          onClose={() => onClose("button")}
        />
        {(!first || searching) && (
          <div
            ref={tools}
            className={`${styles.tools} ${deckPhone.tools}`}
            data-searching={searching || undefined}
          >
            <SearchField
              label="Search this deck"
              value={search}
              onChange={setSearch}
              className={`${styles.search} ${deckPhone.find}`}
            />
            <Menu
              label={`Sort: ${sortLabel}`}
              variant="quiet"
              triggerClassName={styles.sort}
              trigger={
                <>
                  {sortLabel}
                  <IconChevronDown />
                </>
              }
              items={sorts}
            />
            {owned && (
              <Button variant="quiet" icon={<IconPlus />} href={href("add", { course: course.id })}>
                New card
              </Button>
            )}
          </div>
        )}
        {filled.length > 1 && (
          <Segmented
            label="Topic"
            size="sm"
            value={only}
            onChange={setChosen}
            className={styles.topics}
            options={[
              { value: "", label: "All" },
              ...filled.map((t) => ({ value: String(t.id), label: t.title })),
            ]}
          />
        )}
        <ScrollArea
          label="Cards"
          restore={`course/${course.id}`}
          reset={`${words}/${only}/${order}`}
          className={styles.list}
          contentClassName={first ? styles.first : undefined}
        >
          <ul ref={list} className={styles.cards}>
            {rows.slice(0, drawn).map((row) => (
              <DeckCardRow
                key={row.card.id}
                {...row}
                topics={topics}
                owned={owned}
                actions={actions}
              />
            ))}
          </ul>
          {drawn < rows.length && (
            <div ref={rest} style={{ height: `${(rows.length - drawn) * LINE}rem` }} />
          )}
          {first ? (
            <EmptyState
              title="No cards yet"
              actions={
                <Button
                  variant="strong"
                  icon={<IconPlus />}
                  href={href("add", { course: course.id })}
                >
                  Add first card
                </Button>
              }
            >
              Write a question and an answer to start studying.
            </EmptyState>
          ) : (
            rows.length === 0 && (
              <p className={styles.none} role="status">
                {words ? "No card has these words." : "No cards yet."}
              </p>
            )
          )}
          <Spoken words={liveCount} />
        </ScrollArea>
      </section>
    </Dialog>
  );
}
