import Button from "../../components/Button.tsx";
import CharcoalSlipcase from "../../components/CharcoalSlipcase.tsx";
import { href } from "../../route.ts";
import { studyQueue } from "../../store.ts";
import type useRecallApp from "../../useRecallApp.ts";
import { type ownDecks, totals } from "../decks.ts";
import styles from "./ArchivalToday.module.css";

type ArchivalTodayProps = {
  app: ReturnType<typeof useRecallApp>["app"];
  bar: (extra?: Record<string, unknown>) => React.ReactNode;
  decks: ReturnType<typeof ownDecks>;
  heading: React.ReactNode;
};

/** Front page with a shelf of slipcases under the day's cards, in the theme's own colours. */
export default function ArchivalToday({ app, bar, decks, heading }: ArchivalTodayProps) {
  const sum = totals(decks);
  const ready = studyQueue(app.state, app.viewer).length;

  return (
    <>
      {bar()}
      <main className={styles.charcoalMain}>
        <section className={styles.heroBanner} aria-label="Today's review">
          <div>
            <h1 className={styles.heroTitle}>
              {ready} {ready === 1 ? "card" : "cards"} ready for review
            </h1>
            <p className={styles.heroSub}>
              {sum.due} review · {sum.fresh} new · {sum.cards} total cards
            </p>
          </div>
          {ready > 0 ? (
            <Button variant="strong" href={href("study")}>
              Start Today&apos;s Session
            </Button>
          ) : (
            <Button variant="quiet" href={href("library")}>
              Browse Library
            </Button>
          )}
        </section>

        <section className={styles.shelfSection} aria-label="Your courses">
          {heading}
          <div className={styles.shelfGrid}>
            {decks.map(({ course, stats }, i) => (
              <CharcoalSlipcase key={course.id} course={course} stats={stats} index={i} />
            ))}
          </div>
        </section>
      </main>
    </>
  );
}
