import { lazy, Suspense } from "react";
import BookShelf from "../../components/BookShelf.tsx";
import CourseFan from "../../components/CourseFan.tsx";
import CourseLinks from "../../components/CourseLinks.tsx";
import CourseRow from "../../components/CourseRow.tsx";
import DamaskBand from "../../components/DamaskBand.tsx";
import GuestWelcome from "../../components/GuestWelcome.tsx";
import OliveBranch from "../../components/OliveBranch.tsx";
import OliveCottonCard from "../../components/OliveCottonCard.tsx";
import PictureDeck from "../../components/PictureDeck.tsx";
import ReadyPanel from "../../components/ReadyPanel.tsx";
import SampleCard from "../../components/SampleCard.tsx";
import Scene from "../../components/Scene.tsx";
import ScrollArea from "../../components/ScrollArea.tsx";
import WelcomeBay from "../../components/WelcomeBay.tsx";
import WelcomeColonnade from "../../components/WelcomeColonnade.tsx";
import { howMany } from "../../howMany.ts";
import { href } from "../../route.ts";
import type useRecallApp from "../../useRecallApp.ts";
import { otherDecks, shown } from "../decks.ts";
import { useFrontAppearance } from "../frontAppearance.ts";
import { useLayouts } from "../layouts.ts";
import page from "./Front.module.css";
import styles from "./Today.module.css";
import { Harbour } from "./Today.tsx";

const CuriosityDeck = lazy(() => import("../../components/CuriosityDeck.tsx"));

type FrontProps = {
  app: Pick<ReturnType<typeof useRecallApp>["app"], "state" | "openAuth">;
  bar: (extra?: Record<string, unknown>) => React.ReactNode;
  welcome?: string;
  design?: string;
};

/** The front page of someone who is not logged in: what Recall is, and public courses.
 *  welcome: bay (beside a painted arch, with a card to try) · colonnade (words and the card in
 *  front of the painting, decks below) · pair (words beside the card, courses under both, each
 *  theme on its own ground) · coast (words between two painted shores, the card on a band
 *  of damask, a fan of courses) · ruin (words in the evening sky above it, a card to try
 *  beside it) · curiosity (words and five cards on the page itself, made for a room); without one,
 *  books.
 *  On phones, the first four layouts split into two screens (`data-screens`): intro + card and
 *  courses. Child styles size themselves to fit. */
export default function Front({ app, bar, welcome: fallback, design }: FrontProps) {
  const decks = otherDecks(app.state, null);
  const auth = { onSignUp: () => app.openAuth("register"), onLogin: () => app.openAuth("login") };
  const layouts = useLayouts();
  const front = useFrontAppearance();
  const welcome = front?.layout ?? fallback;
  const screens =
    (front ? front.phone !== "long" : layouts && layouts.choices.front !== "long") || undefined;
  const art = front?.illustration;
  const showArt = art !== "off";
  const attrs = (className: string) => ({
    className: `${page.ground} ${className}`,
    "data-front-layout": welcome,
    "data-front-background": front?.background || undefined,
    "data-front-illustration": art || undefined,
  });
  if (welcome === "harbour")
    return (
      <>
        {bar()}
        <Harbour
          guest
          front={attrs(styles.fill)}
          screens={screens}
          decks={shown(decks)}
          intro={<GuestWelcome {...auth} />}
          heading={
            <header className={styles.head}>
              <h2 className={styles.title}>Public courses</h2>
              <a href={href("library")}>Browse library</a>
            </header>
          }
        />
      </>
    );
  if (welcome === "curiosity")
    return (
      <>
        {bar()}
        <main {...attrs(styles.fill)}>
          <ScrollArea contentClassName={page.curiosity}>
            <GuestWelcome align="scene" {...auth} />
            <Suspense fallback={<div className={page.waiting} aria-busy="true" />}>
              <CuriosityDeck />
            </Suspense>
          </ScrollArea>
        </main>
      </>
    );
  if (welcome === "bay")
    return (
      <>
        {bar(showArt ? { split: "end" } : undefined)}
        <main {...attrs(page.beside)}>
          <ScrollArea contentClassName={page.column}>
            <GuestWelcome align="start" {...auth} />
            <CourseLinks
              label="Public courses"
              decks={shown(decks).slice(0, 3)}
              total={decks.length}
            />
            <SampleCard />
          </ScrollArea>
          {showArt && <WelcomeBay />}
        </main>
      </>
    );
  if (welcome === "colonnade")
    return (
      <>
        {bar()}
        <main {...attrs(styles.fill)} data-screens={screens}>
          {art === "on" && front?.background && <OliveBranch className={page.branch} />}
          <ScrollArea contentClassName={page.scene}>
            <WelcomeColonnade>
              <GuestWelcome align="scene" {...auth} />
              <SampleCard look="bare" />
            </WelcomeColonnade>
            <section className={page.public}>
              <header className={styles.head}>
                <h2 className={styles.title}>Public courses</h2>
                <a href={href("library")}>All {decks.length}</a>
              </header>
              <div className={page.decks}>
                {shown(decks).map((deck) => (
                  <PictureDeck
                    key={deck.course.id}
                    {...deck}
                    look="open"
                    foot={howMany(deck.stats.cardCount, "card")}
                  />
                ))}
              </div>
            </section>
          </ScrollArea>
        </main>
      </>
    );
  if (welcome === "pair") {
    const words = <GuestWelcome align="start" {...auth} />;
    const courses = shown(decks);
    return (
      <>
        {bar()}
        <main {...attrs(styles.fill)} data-screens={screens}>
          {showArt && design === "books" && !front?.background && <Scene art="land" />}
          {art === "on" && (design !== "books" || front?.background) && (
            <OliveBranch className={page.branch} />
          )}
          <ScrollArea contentClassName={page.pair}>
            <div className={page.opening}>
              {design === "olive" ? (
                <OliveCottonCard innerClassName={page.sheet}>{words}</OliveCottonCard>
              ) : (
                words
              )}
              <SampleCard look="bare" />
            </div>
            <section className={styles.shared}>
              <header className={styles.head}>
                <h2 className={styles.title}>Public courses</h2>
                <a href={href("library")}>All {decks.length}</a>
              </header>
              {design === "charcoal" ? (
                <div className={page.rows}>
                  {courses.map((deck) => (
                    <CourseRow key={deck.course.id} {...deck} look="edged" />
                  ))}
                </div>
              ) : (
                <BookShelf decks={courses} foot={({ stats }) => howMany(stats.cardCount, "card")} />
              )}
            </section>
          </ScrollArea>
        </main>
      </>
    );
  }
  if (welcome === "coast")
    return (
      <>
        {bar(design === "wine" && !front?.room && !front?.ground ? { split: "middle" } : undefined)}
        <main {...attrs(page.coast)} data-screens={screens}>
          <ScrollArea contentClassName={page.bands}>
            <GuestWelcome align="coast" {...auth}>
              <DamaskBand>
                <SampleCard look="index" />
              </DamaskBand>
            </GuestWelcome>
            <CourseFan label="Public courses" decks={shown(decks)} total={decks.length} />
          </ScrollArea>
        </main>
      </>
    );
  if (welcome === "ruin")
    return (
      <>
        {bar({ split: true })}
        <main {...attrs(styles.fill)}>
          <ScrollArea fit="wide" contentClassName={styles.halves}>
            <ReadyPanel art="ruin">
              <GuestWelcome align="panel" {...auth} />
            </ReadyPanel>
            <ScrollArea contentClassName={page.try}>
              <SampleCard />
              <CourseLinks
                label="Public courses"
                decks={shown(decks).slice(0, 2)}
                total={decks.length}
              />
            </ScrollArea>
          </ScrollArea>
        </main>
      </>
    );
  return (
    <>
      {bar()}
      <main {...attrs(styles.fill)}>
        <ScrollArea contentClassName={styles.shelf}>
          <GuestWelcome {...auth} />
          <section className={styles.shared}>
            <header className={styles.head}>
              <h2 className={styles.title}>Public courses</h2>
              <a href={href("library")}>All {decks.length}</a>
            </header>
            <BookShelf
              decks={shown(decks)}
              foot={({ stats }) => howMany(stats.cardCount, "card")}
            />
          </section>
        </ScrollArea>
      </main>
    </>
  );
}
