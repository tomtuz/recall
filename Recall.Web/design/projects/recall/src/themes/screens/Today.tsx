import type { ComponentProps } from "react";
import type { Viewer } from "../../cardProtocol.ts";
import BookShelf from "../../components/BookShelf.tsx";
import Button from "../../components/Button.tsx";
import Colonnade from "../../components/Colonnade.tsx";
import CourseRow from "../../components/CourseRow.tsx";
import { IconPlus } from "../../components/Icons.tsx";
import NoDecks from "../../components/NoDecks.tsx";
import OliveBranch from "../../components/OliveBranch.tsx";
import PictureDeck from "../../components/PictureDeck.tsx";
import ReadyNote from "../../components/ReadyNote.tsx";
import ReadyPanel from "../../components/ReadyPanel.tsx";
import SampleCard from "../../components/SampleCard.tsx";
import Scene from "../../components/Scene.tsx";
import ScrollArea from "../../components/ScrollArea.tsx";
import { howMany } from "../../howMany.ts";
import { onCard } from "../../readyCards.ts";
import { href } from "../../route.ts";
import { studyQueue } from "../../store.ts";
import type useRecallApp from "../../useRecallApp.ts";
import { ownDecks, toStudy, totals } from "../decks.ts";
import ArchivalToday from "./ArchivalToday.tsx";
import styles from "./Today.module.css";

// the panel's picture and the rows in a theme that has its own; the page is the same one
type Art = ComponentProps<typeof ReadyPanel>["art"];
const PANEL: Record<string, Art> = { olive: "terrace", charcoal: "stairs", books: "land" };
const ROWS: Record<string, ComponentProps<typeof CourseRow>["look"]> = { charcoal: "edged" };

const MOST = 5; // courses on the front page; the library has them all

export function Harbour({
  intro,
  heading,
  decks,
  guest = false,
  front,
  screens,
}: {
  intro: React.ReactNode;
  heading: React.ReactNode;
  decks: ReturnType<typeof ownDecks>;
  guest?: boolean;
  front?: {
    className: string;
    "data-front-illustration"?: string;
    "data-front-background"?: string;
    "data-front-layout"?: string;
  };
  screens?: boolean;
}) {
  return (
    <main className={styles.fill} data-guest={guest || undefined} data-screens={screens} {...front}>
      {!front?.["data-front-background"] && <Scene art="harbour" />}
      {(front ? front["data-front-illustration"] === "on" : true) && (
        <OliveBranch className={styles.corner} />
      )}
      <ScrollArea contentClassName={styles.harbour}>
        <div className={styles.first}>
          {intro}
          {screens && (
            <div className={styles.try}>
              <SampleCard look="bare" />
            </div>
          )}
        </div>
        <section className={styles.collection}>
          {heading}
          <div className={styles.wall}>
            {decks.map((deck) => (
              <PictureDeck
                key={deck.course.id}
                {...deck}
                foot={guest ? howMany(deck.stats.cardCount, "card") : undefined}
              />
            ))}
          </div>
        </section>
      </ScrollArea>
    </main>
  );
}

function hello(user: Pick<Viewer, "name">) {
  const hour = new Date().getHours();
  const part = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  return `Good ${part}, ${user.name.split(" ")[0]}`;
}

/** The name of the list, and the button for a new course. */
export function Heading({
  title = "Your courses",
  onNew,
  children,
}: {
  title?: string;
  onNew: () => void;
  children?: React.ReactNode;
}) {
  return (
    <header className={styles.head}>
      <h2 className={styles.title}>{title}</h2>
      <Button variant="ghost" size="sm" icon={<IconPlus />} aria-haspopup="dialog" onClick={onNew}>
        New course
      </Button>
      {children}
    </header>
  );
}

type TodayProps = {
  app: ReturnType<typeof useRecallApp>["app"];
  look?: string;
  design?: string;
  bar: (extra?: Record<string, unknown>) => React.ReactNode;
};

/** The front page: how much is ready, the button that starts it, and the courses with the most to
 *  study. look: arcade · bay · panel (a painted panel and rows) · harbour (decks on a balustrade) ·
 *  arches (a colonnade, a course in each bay) · shelf (books). */
export default function Today({ app, look, design = "", bar }: TodayProps) {
  const all = ownDecks(app.state, app.viewer);
  const heading = (
    <Heading onNew={app.newCourse}>
      {look !== "slipcases" && all.length > MOST && (
        <a href={href("library")}>All {all.length} courses</a>
      )}
    </Heading>
  );
  if (look === "slipcases") {
    return <ArchivalToday app={app} bar={bar} decks={all} heading={heading} />;
  }
  const decks = all.slice(0, MOST);
  const sums = totals(all);
  const ready = {
    due: sums.due,
    fresh: sums.fresh,
    queue: studyQueue(app.state, app.viewer).length,
  };
  if (look === "arcade" || look === "panel" || look === "bay")
    return (
      <>
        {bar({ split: look === "panel" })}
        <main className={styles.fill}>
          <ScrollArea fit="wide" contentClassName={styles.halves}>
            <ReadyPanel
              art={PANEL[design] ?? (look === "panel" ? "ruin" : look)}
              card={look === "bay" && onCard()}
            >
              <ReadyNote {...ready} look="panel" none={!all.length} />
            </ReadyPanel>
            <ScrollArea label="Courses" className={styles.side} contentClassName={styles.courses}>
              {heading}
              {decks.map((deck) => (
                <CourseRow
                  key={deck.course.id}
                  {...deck}
                  look={ROWS[design] ?? (look === "panel" ? "flush" : "framed")}
                />
              ))}
              {!all.length && <NoDecks mine />}
            </ScrollArea>
          </ScrollArea>
        </main>
      </>
    );
  if (look === "harbour")
    return (
      <>
        {bar()}
        <Harbour intro={<ReadyNote {...ready} />} heading={heading} decks={decks} />
      </>
    );
  const start = (
    <Button variant="quiet" icon={<IconPlus />} aria-haspopup="dialog" onClick={app.newCourse}>
      New course
    </Button>
  );
  if (look === "arches")
    return (
      <>
        {bar()}
        <main className={styles.fill}>
          <ScrollArea contentClassName={styles.arches}>
            <ReadyNote {...ready} look="line" hello="Today" end={start} />
            <Colonnade decks={decks} />
          </ScrollArea>
        </main>
      </>
    );
  return (
    <>
      {bar()}
      <main className={styles.fill}>
        {design === "books" ? (
          <Scene art="land" />
        ) : (
          <OliveBranch from="side" className={styles.branch} />
        )}
        <ScrollArea contentClassName={styles.shelf}>
          <ReadyNote
            {...ready}
            look="line"
            hello={app.viewer ? hello(app.viewer) : undefined}
            end={start}
          />
          <BookShelf decks={decks} foot={({ stats }) => `${howMany(toStudy(stats), "card")} due`} />
        </ScrollArea>
      </main>
    </>
  );
}
