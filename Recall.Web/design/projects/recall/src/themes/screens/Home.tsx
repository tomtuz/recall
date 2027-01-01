import { type ComponentProps, useEffect, useRef, useState } from "react";
import Button from "../../components/Button.tsx";
import CourseRow from "../../components/CourseRow.tsx";
import NoDecks from "../../components/NoDecks.tsx";
import ReadyNote from "../../components/ReadyNote.tsx";
import ReadyPanel from "../../components/ReadyPanel.tsx";
import ScrollArea from "../../components/ScrollArea.tsx";
import SiteFooter from "../../components/SiteFooter.tsx";
import Spoken from "../../components/Spoken.tsx";
import useMore, { useRestHeight } from "../../components/useMore.ts";
import { howMany } from "../../howMany.ts";
import { authorOf } from "../../ownerName.ts";
import { onCard } from "../../readyCards.ts";
import { href } from "../../route.ts";
import { isAdmin, mayCopy, studyQueue } from "../../store.ts";
import type useRecallApp from "../../useRecallApp.ts";
import OpenedDeck from "../OpenedDeck.tsx";
import useLibrary from "../useLibrary.ts";
import styles from "./Home.module.css";
import LibraryFilters from "./LibraryFilters.tsx";
import { Heading } from "./Today.tsx";

// the panel's picture and the rows in each theme; the page is the same one
const PANEL: Record<string, ComponentProps<typeof ReadyPanel>["art"]> = {
  night: "arcade",
  day: "bay",
  olive: "terrace",
  charcoal: "stairs",
  books: "land",
} as const;
const ROWS: Record<string, ComponentProps<typeof CourseRow>["look"]> = {
  night: "framed",
  day: "framed",
  charcoal: "edged",
};
const ROW_REM = 6; // rem, a CourseRow plus its gap in the list

function CourseRows({
  decks,
  design,
  mine,
  viewer,
  state,
  onCopy,
}: {
  decks: ReturnType<typeof useLibrary>["decks"];
  design?: string;
  mine: boolean;
  viewer: HomeProps["app"]["viewer"];
  state: HomeProps["app"]["state"];
  onCopy: (course: ReturnType<typeof useLibrary>["decks"][number]["course"]) => void;
}) {
  const [drawn, rest] = useMore(decks.length, true, "courses");
  const restHeight = useRestHeight(rest, drawn, decks.length - drawn, ROW_REM);
  return (
    <>
      {decks.slice(0, drawn).map((deck) => (
        <CourseRow
          key={deck.course.id}
          {...deck}
          counted
          look={ROWS[design ?? ""] ?? "flush"}
          locked={!mine && deck.course.visibility === "Private"}
          author={authorOf(state, viewer, deck.course)}
          onCopy={
            deck.stats.cardCount && mayCopy(viewer, deck.course)
              ? () => onCopy(deck.course)
              : undefined
          }
        />
      ))}
      {drawn < decks.length && <div ref={rest} style={{ height: restHeight }} />}
    </>
  );
}

type HomeProps = {
  app: ReturnType<typeof useRecallApp>["app"];
  design?: string;
  bar: () => React.ReactNode;
  courseId?: number | null;
  /** what the address asks to look for */
  find?: string | null;
  /** the address asks for the decks of others */
  explore?: boolean;
};

/** The learner's one page (oneHome.ts): what is ready, and under it every course of the
 *  learner, or the public ones to copy. A deck opens in a window over it. */
export default function Home({ app, design, bar, courseId, find, explore = false }: HomeProps) {
  const library = useLibrary(app, courseId, find, explore);
  const { own, sums, scope, search, decks, onTab, onSearch } = library;
  const art = PANEL[design ?? ""] ?? "ruin";
  const mine = scope === "mine";
  const others = isAdmin(app.viewer) ? "All other courses" : "Public courses";
  const place = `${scope}/${search}`;
  const [liveCount, setLiveCount] = useState("");
  const seenPlace = useRef(place);
  useEffect(() => {
    if (seenPlace.current === place) return;
    seenPlace.current = place;
    setLiveCount(decks.length ? `${howMany(decks.length, "deck")} shown.` : "");
  }, [place, decks.length]);
  return (
    <>
      {bar()}
      <div data-swipe-window="">
        <main className={styles.fill}>
          <ScrollArea restore="home" fit="wide" contentClassName={styles.halves}>
            <ReadyPanel art={art} card={design === "day" && onCard()}>
              <ReadyNote
                due={sums.due}
                fresh={sums.fresh}
                queue={studyQueue(app.state, app.viewer).length}
                look="panel"
                none={!own.length}
                idle={
                  <Button variant="quiet" onClick={() => onTab(mine ? "others" : "mine")}>
                    {mine ? "Explore public courses" : "Your courses"}
                  </Button>
                }
              />
            </ReadyPanel>
            <section className={styles.side}>
              <div className={styles.head}>
                <Heading title={mine ? "Your courses" : others} onNew={app.newCourse} />
              </div>
              <LibraryFilters {...{ scope, search, onTab, onSearch }} className={styles.filters} />
              <ScrollArea
                restore="courses"
                label="Courses"
                reset={place}
                contentClassName={styles.rows}
              >
                <CourseRows
                  key={place}
                  decks={decks}
                  design={design}
                  mine={mine}
                  viewer={app.viewer}
                  state={app.state}
                  onCopy={app.copyCourse}
                />
                <div role="status">
                  {decks.length === 0 && <NoDecks mine={mine} search={search} />}
                </div>
                <Spoken words={liveCount} />
                <SiteFooter
                  compact
                  signedIn
                  links={{ today: href("today"), study: href("study") }}
                />
              </ScrollArea>
            </section>
          </ScrollArea>
        </main>
      </div>
      <OpenedDeck library={library} />
    </>
  );
}
