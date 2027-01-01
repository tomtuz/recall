import { href } from "../route.ts";
import Button from "./Button.tsx";
import { IconStudy } from "./Icons.tsx";
import styles from "./StudyGate.module.css";

/** Stands before the cards when Study is reached by a swipe: nothing starts until it is asked for,
 *  so a reader on the way to the next page just swipes on. */
export default function StudyGate({ due }: { due: number }) {
  const cards = due === 1 ? "1 card is" : `${due} cards are`;
  return (
    <section className={styles.gate} aria-labelledby="study-gate">
      <span className={styles.mark}>
        <IconStudy size={26} />
      </span>
      <h1 id="study-gate" className={styles.title}>
        {due ? "Start studying?" : "Nothing to study right now"}
      </h1>
      <p className={styles.text}>
        {due ? `${cards} waiting for you.` : "Every card is learned for today."}
      </p>
      {due > 0 && (
        <Button variant="strong" href={href("study")}>
          Start studying
        </Button>
      )}
    </section>
  );
}
