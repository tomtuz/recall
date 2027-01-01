import { Suspense, startTransition, useMemo, useState } from "react";
import { changedFrom } from "../cardDraft.ts";
import { type Card, cardsDocument, toText } from "../cardProtocol.ts";
import { plainText } from "../cardText.ts";
import BookCover from "../components/BookCover.tsx";
import Breadcrumbs from "../components/Breadcrumbs.tsx";
import Button from "../components/Button.tsx";
import CardFilters, { NO_FILTERS } from "../components/CardFilters.tsx";
import CardRow from "../components/CardRow.tsx";
import CardWindows from "../components/CardWindows.tsx";
import DialogSlot from "../components/DialogSlot.tsx";
import EmptyState from "../components/EmptyState.tsx";
import IconButton from "../components/IconButton.tsx";
import { IconPlus, IconStudy } from "../components/Icons.tsx";
import PageHeader from "../components/PageHeader.tsx";
import ScrollArea from "../components/ScrollArea.tsx";
import SheetEnd from "../components/SheetEnd.tsx";
import ThumbRow from "../components/ThumbRow.tsx";
import { CardComposer, CardEditor, fetchedBy } from "../lazyCards.ts";
import { factsOf } from "../liveFacts.ts";
import { listName } from "../oneHome.ts";
import { usePageField } from "../pageDraft.ts";
import { href } from "../route.ts";
import {
  canManage,
  cardsOf,
  courseById,
  courseStats,
  hasTag,
  isDue,
  isOwner,
  topicById,
} from "../store.ts";
import { deckStyle } from "../themes/cardStyles.ts";
import { DONE } from "../toasts.ts";
import type useRecallApp from "../useRecallApp.ts";
import useTabs from "../useTabs.ts";
import styles from "./screens.module.css";

type CardFilterState = typeof NO_FILTERS;

function matches(card: Card, f: CardFilterState) {
  if (
    f.state &&
    !(card.state === f.state || (f.state === "Learning" && card.state === "Relearning"))
  )
    return false;
  if (f.due && !isDue(card)) return false;
  const q = f.text.trim().toLocaleLowerCase();
  if (!q) return true;
  if (q.startsWith("#")) return hasTag(card.tags, q.slice(1));
  return `${plainText(card.question)} ${plainText(card.answer)} ${card.tags}`
    .toLocaleLowerCase()
    .includes(q);
}

type TopicScreenProps = {
  app: ReturnType<typeof useRecallApp>["app"];
  courseId?: number | string | null;
  topicId?: number | string | null;
  write?: string | number | boolean | null;
};

/** The working screen: write cards at the top, find and read them below.
 *  write: "new" or a card's id opens it with the editor. */
export default function TopicScreen({ app, courseId, topicId, write }: TopicScreenProps) {
  const tabs = useTabs();
  const { state, viewer } = app;
  const cardFacts = factsOf(app).card;
  const course = courseById(state, courseId);
  const topic = topicById(state, topicId);
  const [filters, setFilters] = usePageField("filters", NO_FILTERS);
  const [opened, setOpened] = useState<{ index: number; preview?: boolean } | null>(null);
  const [creating, setCreating] = useState(write === "new" && Boolean(topic));
  const [showComposer, setShowComposer] = usePageField("composer", false);
  const [editing, setEditing] = useState<Card | null>(
    () => state.cards.find((c) => c.id === write && c.topicId === topicId) ?? null,
  );
  const create = () => startTransition(() => setCreating(true));
  const edit = (card: Card) => startTransition(() => setEditing(card));
  const [fresh, setFresh] = useState<Set<number>>(() => new Set());
  const all = useMemo(() => (topic ? cardsOf(state, topic.id) : []), [state, topic]);
  const shown = useMemo(() => all.filter((c) => matches(c, filters)), [all, filters]);

  if (
    !course ||
    !topic ||
    topic.courseId !== course.id ||
    !(course.visibility === "Public" || canManage(viewer, course))
  ) {
    return (
      <EmptyState
        level={1}
        title="Topic not found"
        actions={<Button href={href("library")}>Back to the courses</Button>}
      >
        It may have been moved or deleted.
      </EmptyState>
    );
  }
  const owner = isOwner(viewer, course);
  // the learner's progress, or what a guest has answered in this browser
  const own = owner || (!viewer && all.some((card) => card.state !== "New"));
  const paper = owner
    ? { value: deckStyle(course), onChange: (style: string) => app.styleCards(course.id, style) }
    : undefined;
  const manage = canManage(viewer, course);
  const stats = courseStats(state, course.id, viewer);
  const toStudy = (stats.due ?? 0) + (stats.newCount ?? 0);

  const cardsIn = `${all.length} ${all.length === 1 ? "card" : "cards"}`;
  const count = shown.length < all.length ? `${shown.length} of ${cardsIn}` : cardsIn;

  async function add(cards: (Partial<Card> & { question: string; answer: string })[]) {
    if (!topic) {
      app.toast("This topic is gone. Your card was not added.");
      return false;
    }
    const ids = await app.addCards(topic.id, cards);
    if (!ids) return false;
    setFresh(new Set(ids));
    return true;
  }

  return (
    <div className={styles.fit}>
      <PageHeader
        crumbs={
          <Breadcrumbs
            items={[
              { label: listName(viewer), href: href("library") },
              { label: course.title, href: href("course", { course: course.id }) },
              { label: topic.title },
            ]}
          />
        }
        mark={!tabs && <BookCover course={course} size="mini" />}
        title={
          tabs ? (
            <span className={styles.counted}>
              {topic.title}
              <small aria-live="polite">{count}</small>
            </span>
          ) : (
            topic.title
          )
        }
        lead={tabs ? undefined : topic.summary}
        actions={
          owner && toStudy > 0 && !tabs ? (
            <Button
              variant="quiet"
              icon={<IconStudy />}
              href={href("study", { course: course.id })}
            >
              Study course
            </Button>
          ) : null
        }
      />

      {tabs && (
        <ThumbRow>
          <CardFilters
            line
            value={filters}
            onChange={setFilters}
            progress={own}
            more={
              manage
                ? [
                    {
                      label: showComposer ? "Hide quick add" : "Quick add",
                      onSelect: () => setShowComposer((v) => !v),
                    },
                  ]
                : []
            }
          />
          {manage && (
            <IconButton
              label="New card"
              icon={<IconPlus />}
              aria-haspopup="dialog"
              onClick={create}
              {...fetchedBy(CardEditor)}
            />
          )}
          {owner && toStudy > 0 && (
            <Button variant="strong" href={href("study", { course: course.id })}>
              Study
            </Button>
          )}
        </ThumbRow>
      )}

      <section className={styles.holding} aria-labelledby="cards-title">
        {tabs ? (
          <h2 id="cards-title" className="sr-only">
            Cards
          </h2>
        ) : (
          <div className={styles.sectionHead}>
            <h2 id="cards-title" className={styles.sectionTitle}>
              Cards
            </h2>
            {manage && (
              <span className={styles.toolGroup}>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-expanded={showComposer}
                  onClick={() => setShowComposer((v) => !v)}
                  {...fetchedBy(CardComposer)}
                >
                  {showComposer ? "Hide quick add" : "Quick add"}
                </Button>
                <Button
                  variant="strong"
                  size="sm"
                  icon={<IconPlus />}
                  aria-haspopup="dialog"
                  onClick={create}
                  {...fetchedBy(CardEditor)}
                >
                  New card
                </Button>
              </span>
            )}
          </div>
        )}
        {all.length > 0 && !tabs && (
          <CardFilters
            value={filters}
            onChange={setFilters}
            progress={own}
            shown={shown.length}
            total={all.length}
          />
        )}
        <ScrollArea restore="topic" className={styles.holds} contentClassName={styles.held}>
          {manage && showComposer && (
            <Suspense fallback={<div className={styles.skeletonCard} aria-busy="true" />}>
              <CardComposer
                key={`${viewer?.id}-${topic.id}`}
                name={owner ? `quick.${topic.id}` : `quick.${topic.id}.viewer.${viewer?.id}`}
                onAdd={add}
                cardCount={all.length}
              />
            </Suspense>
          )}
          {all.length === 0 ? (
            <EmptyState title="No cards yet" compact={manage}>
              {manage
                ? "Use New card for the full editor, or Quick add to type several in a row."
                : "The owner has not added cards to this topic yet."}
            </EmptyState>
          ) : shown.length === 0 ? (
            <EmptyState
              title="No cards match"
              compact
              actions={
                <Button variant="quiet" onClick={() => setFilters(NO_FILTERS)}>
                  Clear filters
                </Button>
              }
            >
              Try a different word or tag.
            </EmptyState>
          ) : (
            <ul className={styles.list}>
              {shown.map((card, i) => (
                <CardRow
                  key={card.id}
                  card={card}
                  progress={own}
                  hideAnswer={!viewer}
                  fresh={fresh.has(card.id)}
                  onOpen={() => setOpened({ index: i })}
                  onPreview={() => setOpened({ index: i, preview: true })}
                  onCopy={viewer ? () => app.copyCard(card) : undefined}
                  onEdit={manage ? () => edit(card) : undefined}
                  onDelete={manage ? () => app.deleteCard(card) : undefined}
                  onDifficulty={
                    manage
                      ? (difficulty) => app.updateCard(card.id, { difficulty }, "Difficulty saved.")
                      : undefined
                  }
                />
              ))}
            </ul>
          )}
          <SheetEnd />
        </ScrollArea>
      </section>

      {opened && shown.length > 0 && (
        <CardWindows
          cards={shown}
          start={opened}
          topic={topic.title}
          onClose={() => setOpened(null)}
          topicTitle={`${course.title} · ${topic.title}`}
          progress={owner || !viewer}
          onDetails={cardFacts && (({ id }) => cardFacts(Number(id)))}
          hideAnswers={!viewer}
          onCopy={
            viewer
              ? (card) => {
                  const found = shown.find((c) => c.id === card.id);
                  if (found) app.copyCard(found);
                }
              : undefined
          }
          onCopyJson={
            viewer
              ? (card) =>
                  app.copyText(
                    toText(cardsDocument([card], topic.title)),
                    "Card copied as a Recall cards document.",
                  )
              : undefined
          }
          onEdit={
            manage
              ? (card) => {
                  const found = shown.find((c) => c.id === card.id);
                  setOpened(null);
                  if (found) edit(found);
                }
              : undefined
          }
          onDelete={
            manage
              ? (card) => {
                  const found = shown.find((c) => c.id === card.id);
                  setOpened(null);
                  if (found) app.deleteCard(found);
                }
              : undefined
          }
          onDifficulty={
            manage
              ? (card, difficulty) =>
                  app.updateCard(Number(card.id), { difficulty }, "Difficulty saved.")
              : undefined
          }
        />
      )}
      {manage && (
        <DialogSlot
          at={editing || creating ? "card" : undefined}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
        >
          {creating && (
            <CardEditor
              paper={paper}
              card={null}
              onClose={() => setCreating(false)}
              onSave={async (body) => {
                const ok = await add([
                  { ...body, tags: Array.isArray(body.tags) ? body.tags.join(",") : body.tags },
                ]);
                if (ok) {
                  setCreating(false);
                  app.toast("Card created.", DONE);
                  return true;
                }
                return "Could not create the card.";
              }}
            />
          )}
          {editing && (
            <CardEditor
              paper={paper}
              card={editing}
              onClose={() => setEditing(null)}
              onSave={async (body) => {
                const changed = changedFrom(editing, body);
                const ok =
                  !Object.keys(changed).length ||
                  (await app.updateCard(editing.id, changed, "Card saved."));
                if (ok === true) setEditing(null);
                return ok;
              }}
            />
          )}
        </DialogSlot>
      )}
    </div>
  );
}
