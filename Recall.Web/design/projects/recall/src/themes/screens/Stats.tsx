import { useEffect, useMemo, useRef, useState } from "react";
import Button from "../../components/Button.tsx";
import DayDetails from "../../components/DayDetails.tsx";
import DayGrid from "../../components/DayGrid.tsx";
import DeckProgress from "../../components/DeckProgress.tsx";
import DueBars from "../../components/DueBars.tsx";
import EmptyState from "../../components/EmptyState.tsx";
import FigureRow from "../../components/FigureRow.tsx";
import { IconStudy } from "../../components/Icons.tsx";
import Panel from "../../components/Panel.tsx";
import ScrollArea from "../../components/ScrollArea.tsx";
import Segmented from "../../components/Segmented.tsx";
import SiteFooter from "../../components/SiteFooter.tsx";
import Spoken from "../../components/Spoken.tsx";
import useMore, { useRestHeight } from "../../components/useMore.ts";
import { howMany } from "../../howMany.ts";
import { factsOf } from "../../liveFacts.ts";
import books from "../../RecallPage.module.css";
import { href } from "../../route.ts";
import { studyQueue } from "../../store.ts";
import { useStudyAnswers } from "../../studyAnswers.ts";
import { useStudyDays } from "../../studyDays.ts";
import type useRecallApp from "../../useRecallApp.ts";
import CharcoalSurface from "../charcoal/CharcoalSurface.tsx";
import { comingDay, pastDay } from "../dayContent.ts";
import { useLayouts } from "../layouts.ts";
import OliveSurface from "../olive/OliveSurface.tsx";
import { pastDays, progressOf } from "../progress.ts";
import styles from "./Stats.module.css";

const WEEKS = 12;
const count = (cards: number) => `${cards} ${cards === 1 ? "card" : "cards"}`;
const SIDES = [
  { value: "past", label: "Past" },
  { value: "next", label: "Next" },
];

const DECK_REM = 3.3; // rem, a DeckProgress row on PC (useRestHeight refines it live)

function DeckProgressList({
  decks,
  active,
}: {
  decks: ReturnType<typeof progressOf>["decks"];
  active: boolean;
}) {
  const [drawn, rest] = useMore(decks.length, active, "stats");
  const restHeight = useRestHeight(rest, drawn, decks.length - drawn, DECK_REM, active);
  return (
    <div>
      {decks.slice(0, drawn).map((deck) => (
        <DeckProgress key={deck.course.id} {...deck} />
      ))}
      {drawn < decks.length && <div ref={rest} style={{ height: restHeight }} />}
    </div>
  );
}

type StatsProps = {
  app: ReturnType<typeof useRecallApp>["app"];
  active?: boolean;
  bar: () => React.ReactNode;
  /** the theme's own ground for a page of panels */
  ground: string;
};

/** How far the learner is: four numbers, the days to come and behind, and every deck. Until the
 *  first card is answered there is nothing behind: then the days to come stand in both places. */
export default function Stats({ app, bar, ground, active = true }: StatsProps) {
  const { state, viewer } = app;
  const { decks, cards, today, learned, coming } = useMemo(
    () => progressOf(state, viewer),
    [state, viewer],
  );
  const queue = useMemo(() => studyQueue(state, viewer).length, [state, viewer]);
  const layouts = useLayouts();
  const historyUser = layouts?.sample ? undefined : viewer?.id;
  const kept = useStudyDays(historyUser);
  const past = useMemo(() => pastDays(kept, WEEKS), [kept]);
  const begun = past.answered > 0;
  const [side, setSide] = useState(begun ? "past" : "next");
  // the day whose cards are shown
  const [opened, setOpened] = useState<{ of: "past" | "next"; at: number } | null>(null);
  const answers = useStudyAnswers(historyUser);
  const line = opened?.of === "past" ? past.days : coming;
  const day = opened && line[opened.at];
  const content = useMemo(() => {
    if (!opened || !day) return null;
    return opened.of === "past"
      ? pastDay(state, answers, day.date, day.cards)
      : comingDay(state, viewer, opened.at);
  }, [opened, day, state, answers, viewer]);
  const isToday = opened?.of === "past" ? opened.at === past.days.length - 1 : opened?.at === 0;
  const planned = coming.reduce((sum, day) => sum + day.cards, 0);
  const [sideNote, setSideNote] = useState("");
  const seenSide = useRef(side);
  // A prepared page starts each visit in the same state as a fresh mount.
  useEffect(() => {
    if (active) return;
    setOpened(null);
    seenSide.current = begun ? "past" : "next";
    setSide(seenSide.current);
    setSideNote("");
  }, [active, begun]);
  const pastSummary = `${howMany(past.answered, "card")} answered in the past 12 weeks, ${past.remembered}% of them remembered.`;
  const nextSummary = `${howMany(planned, "card")} ${planned === 1 ? "comes" : "come"} back in the next 12 weeks, ${today} of them today.`;
  useEffect(() => {
    if (!active || seenSide.current === side) return;
    seenSide.current = side;
    setSideNote(
      side === "past" ? `Past 12 weeks: ${pastSummary}` : `Next 12 weeks: ${nextSummary}`,
    );
  }, [active, side, pastSummary, nextSummary]);
  const layout = layouts?.layout?.id;
  const Surface =
    layout === "bookcloth" ? CharcoalSurface : layout === "cotton" ? OliveSurface : null;
  const dashboard =
    cards === 0 ? (
      <EmptyState
        level={1}
        title="No cards yet"
        actions={
          <Button variant="strong" href={href("library")}>
            Open your courses
          </Button>
        }
      >
        Write a few cards and your progress shows here.
      </EmptyState>
    ) : (
      <>
        <header className={styles.head}>
          <h1 className={styles.title}>Your progress</h1>
          <FigureRow
            figures={[
              { value: today, label: "due today" },
              ...(begun
                ? [
                    { value: `${past.remembered}%`, label: "remembered" },
                    {
                      value: past.row,
                      label: past.row === 1 ? "day in a row" : "days in a row",
                    },
                  ]
                : [
                    { value: `${learned}%`, label: "learned" },
                    { value: decks.length, label: decks.length === 1 ? "deck" : "decks" },
                  ]),
              { value: cards, label: cards === 1 ? "card" : "cards" },
            ]}
          />
        </header>
        <div className={styles.days}>
          <Panel
            title="Coming 7 days"
            action={
              queue > 0 && (
                <Button variant="strong" icon={<IconStudy />} href={href("study")}>
                  Study {queue} {queue === 1 ? "card" : "cards"}
                </Button>
              )
            }
          >
            <DueBars days={coming.slice(0, 7)} onOpen={(at) => setOpened({ of: "next", at })} />
          </Panel>
          <Panel
            title={side === "past" ? "Past 12 weeks" : "Next 12 weeks"}
            action={
              <Segmented
                label="Weeks shown"
                size="sm"
                options={SIDES}
                value={side}
                onChange={setSide}
              />
            }
          >
            {side === "past" ? (
              <DayGrid
                key="past"
                days={past.days}
                start={past.days.length - 1}
                onOpen={(at) => setOpened({ of: "past", at })}
                label={pastSummary}
              />
            ) : (
              <DayGrid
                key="next"
                days={coming}
                onOpen={(at) => setOpened({ of: "next", at })}
                label={nextSummary}
              />
            )}
            <Spoken words={sideNote} />
          </Panel>
        </div>
        <Panel title="Your decks">
          <DeckProgressList decks={decks} active={active} />
        </Panel>
      </>
    );
  const page = (
    <>
      {dashboard}
      <div className={styles.foot}>
        <SiteFooter compact signedIn links={{ today: href("today"), study: href("study") }} />
      </div>
    </>
  );
  // Keep the selected weeks and open day above the frame that changes.
  return (
    <>
      {Surface ? (
        <Surface narrow bar={bar()}>
          <div className={`${styles.page} ${styles.narrow}`}>{page}</div>
        </Surface>
      ) : layout === "books" ? (
        <>
          {bar()}
          <div className={books.sceneRegion}>
            <main className={books.main}>
              <ScrollArea restore="stats" reset={active} contentClassName={styles.page}>
                {page}
              </ScrollArea>
            </main>
          </div>
        </>
      ) : (
        <>
          {bar()}
          <div data-swipe-window="">
            <main className={ground}>
              <ScrollArea restore="stats" reset={active} contentClassName={styles.page}>
                {page}
              </ScrollArea>
            </main>
          </div>
        </>
      )}
      {active && content && opened && day && (
        <DayDetails
          date={day.date}
          name={isToday ? "Today" : undefined}
          summary={
            opened.of === "past"
              ? `${count(day.cards)} answered`
              : `${count(day.cards)} ${isToday ? "to study" : day.cards === 1 ? "comes back" : "come back"}`
          }
          content={content}
          before={line[opened.at - 1]?.date}
          after={line[opened.at + 1]?.date}
          onAllDevices={opened.of === "next" && isToday ? factsOf(app).today : undefined}
          onStep={(by) => setOpened({ of: opened.of, at: opened.at + by })}
          onClose={() => setOpened(null)}
        />
      )}
    </>
  );
}
