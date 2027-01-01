import type { CSSProperties } from "react";
import { href } from "../route.ts";
import BookCover from "./BookCover.tsx";
import styles from "./BookShelf.module.css";

type BookShelfDeck = {
  course: { id: number | string; title: string; icon?: string | null; cover?: string | null };
};
type BookShelfProps<T extends BookShelfDeck> = {
  decks: T[];
  foot: (deck: T) => React.ReactNode;
};

/** Courses as books standing in one row; pointing at one lifts it. `foot` says the short line at
 *  the bottom of a cover. */
export default function BookShelf<T extends BookShelfDeck>({ decks, foot }: BookShelfProps<T>) {
  return (
    <div className={styles.books} style={{ "--courses": decks.length } as CSSProperties}>
      {decks.map((deck) => (
        <a
          key={deck.course.id}
          className={styles.book}
          href={href("course", { course: deck.course.id })}
        >
          <BookCover course={deck.course} size="lg" foot={foot(deck)} />
        </a>
      ))}
    </div>
  );
}
