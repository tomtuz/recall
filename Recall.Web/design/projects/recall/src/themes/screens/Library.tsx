import { type ComponentProps, useEffect, useMemo, useRef, useState } from "react";
import Button from "../../components/Button.tsx";
import CardDeck from "../../components/CardDeck.tsx";
import CharcoalNewDeck from "../../components/CharcoalNewDeck.tsx";
import CharcoalSlipcase from "../../components/CharcoalSlipcase.tsx";
import CourseRow from "../../components/CourseRow.tsx";
import EmptyState from "../../components/EmptyState.tsx";
import LibraryBanner from "../../components/LibraryBanner.tsx";
import NewCourse from "../../components/NewCourse.tsx";
import NoDecks from "../../components/NoDecks.tsx";
import OliveCottonCard from "../../components/OliveCottonCard.tsx";
import ReadyNote from "../../components/ReadyNote.tsx";
import ReadyPanel from "../../components/ReadyPanel.tsx";
import ScrollArea from "../../components/ScrollArea.tsx";
import SiteFooter from "../../components/SiteFooter.tsx";
import Spoken from "../../components/Spoken.tsx";
import { howMany } from "../../howMany.ts";
import { authorOf } from "../../ownerName.ts";
import { href } from "../../route.ts";
import { mayCopy, studyQueue } from "../../store.ts";
import useMedia from "../../useMedia.ts";
import type useRecallApp from "../../useRecallApp.ts";
import { answeredCards, type ownDecks } from "../decks.ts";
import OpenedDeck from "../OpenedDeck.tsx";
import useLibrary from "../useLibrary.ts";
import styles from "./Library.module.css";
import LibraryFilters from "./LibraryFilters.tsx";

// a theme whose colours the ruin at dusk does not suit
type Art = ComponentProps<typeof ReadyPanel>["art"];
const PANEL: Record<string, Art> = {
  day: "terrace",
  olive: "terrace",
  charcoal: "stairs",
  books: "land",
};

type LibraryProps = {
  app: ReturnType<typeof useRecallApp>["app"];
  look?: string;
  design?: string;
  bar: (extra?: Record<string, unknown>) => React.ReactNode;
  courseId?: number | string | null;
  /** what the address asks to look for */
  find?: string | null;
};

/** Every deck of the learner, and the public ones to copy. A deck opens in a window over the
 *  page. look: list (rows beside a panel) · cotton (the same rows on one sheet of paper) ·
 *  slipcases · tidy · fanned (decks under a painted banner). */
export default function Library({ app, look, design, bar, courseId, find }: LibraryProps) {
  const { state, viewer } = app;
  const library = useLibrary(app, courseId, find);
  const { own, sums, scope, search, decks, onTab: setTab, onSearch: setSearch } = library;
  const queue = useMemo(() => (viewer ? studyQueue(state, viewer).length : 0), [state, viewer]);
  const sheet = look === "cotton";
  const list = look === "list" || sheet;
  const panel = PANEL[design ?? ""];
  const place = `${scope}/${search}`;
  const [liveCount, setLiveCount] = useState("");
  const seenPlace = useRef(place);
  useEffect(() => {
    if (seenPlace.current === place) return;
    seenPlace.current = place;
    setLiveCount(
      decks.length
        ? `${howMany(decks.length, "deck")} shown.`
        : search
          ? "No deck matches."
          : "No decks.",
    );
  }, [place, decks.length, search]);
  const shortPhone = useMedia("(max-width: 40rem) and (max-height: 48rem)");
  const footer = (
    <SiteFooter
      compact
      signedIn={Boolean(viewer)}
      links={{ today: href("today"), study: href("study") }}
    />
  );

  const filters = (
    <LibraryFilters
      {...{ scope, search }}
      onTab={setTab}
      onSearch={setSearch}
      guest={!viewer}
      className={styles.filters}
    />
  );
  const copy = (deck: ReturnType<typeof ownDecks>[number]) =>
    mayCopy(viewer, deck.course) ? () => app.copyCourse(deck.course) : undefined;
  // a guest's own answers, kept in this browser (guestCards.ts)
  const answered = (deck: ReturnType<typeof ownDecks>[number]) =>
    viewer ? 0 : answeredCards(state, deck.course.id);
  const rows = decks.map((deck, i) =>
    list ? (
      <CourseRow
        key={deck.course.id}
        {...deck}
        look="ruled"
        author={authorOf(state, viewer, deck.course)}
        onCopy={copy(deck)}
        answered={answered(deck)}
      />
    ) : look === "slipcases" ? (
      <CharcoalSlipcase key={deck.course.id} {...deck} index={i} />
    ) : (
      <CardDeck
        key={deck.course.id}
        {...deck}
        look={look}
        onCopy={copy(deck)}
        answered={answered(deck)}
      />
    ),
  );
  const none = decks.length === 0 && search && (
    <EmptyState
      title={search.startsWith("#") ? "No deck has this tag" : "No deck has this name"}
      compact={shortPhone && (design === "night" || design === "day")}
    >
      Try another word.
    </EmptyState>
  );
  return (
    <>
      {bar({ split: list && !sheet && !panel && Boolean(viewer) })}
      {sheet ? (
        <main className={styles.desk}>
          <OliveCottonCard className={styles.sheet} innerClassName={styles.leaf}>
            <header className={styles.leafHead}>
              <div>
                <h1 className={styles.title}>Library</h1>
                <p className={styles.count}>
                  {viewer
                    ? `${howMany(own.length, "deck")} · ${howMany(sums.due + sums.fresh, "card")} due today`
                    : "Decks other people share"}
                </p>
              </div>
              {filters}
            </header>
            <ScrollArea
              restore="decks"
              label="Decks"
              reset={place}
              contentClassName={styles.leafRows}
            >
              <div>{rows}</div>
              {none}
              {scope === "mine" && !search && <NewCourse onClick={app.newCourse} />}
              {footer}
            </ScrollArea>
          </OliveCottonCard>
        </main>
      ) : list ? (
        <main className={styles.whole}>
          <ScrollArea
            fit="wide"
            restore="library"
            reset={place}
            contentClassName={viewer ? styles.halves : styles.page}
          >
            {viewer && (
              <ReadyPanel art={panel ?? "ruin"}>
                <ReadyNote
                  due={sums.due}
                  fresh={sums.fresh}
                  queue={queue}
                  look="panel"
                  as="h2"
                  none={!own.length}
                />
              </ReadyPanel>
            )}
            <section className={styles.side}>
              <h1 className={styles.title}>Library</h1>
              {filters}
              <ScrollArea
                restore="decks"
                label="Decks"
                reset={place}
                contentClassName={styles.rows}
              >
                <div>{rows}</div>
                <div role="status">
                  {none || (!decks.length && <NoDecks mine={scope === "mine"} />)}
                </div>
                {scope === "mine" && <NewCourse onClick={app.newCourse} />}
                {footer}
              </ScrollArea>
            </section>
          </ScrollArea>
        </main>
      ) : (
        <main className={styles.whole}>
          <ScrollArea restore="library" fit="wide" reset={place} contentClassName={styles.page}>
            <LibraryBanner
              note={
                viewer
                  ? `${howMany(own.length, "deck")} · ${howMany(sums.due + sums.fresh, "card")} due today`
                  : "Decks other people share"
              }
              action={
                queue > 0 && (
                  <Button variant="strong" href={href("study")}>
                    Study {howMany(queue, "card")}
                  </Button>
                )
              }
            />
            <div className={styles.table}>
              {filters}
              <ScrollArea
                restore="decks"
                label="Decks"
                reset={place}
                contentClassName={styles.pile}
              >
                <div className={styles.decks} data-look={look}>
                  {rows}
                  {scope === "mine" &&
                    !search &&
                    (design === "charcoal" && look === "slipcases" ? (
                      <CharcoalNewDeck onClick={app.newCourse} />
                    ) : (
                      <NewCourse shape="deck" onClick={app.newCourse} />
                    ))}
                </div>
                {none}
                {footer}
              </ScrollArea>
            </div>
          </ScrollArea>
        </main>
      )}
      <Spoken words={liveCount} />
      <OpenedDeck library={library} />
    </>
  );
}
