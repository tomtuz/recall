import { RATINGS } from "../ratings.ts";
import Button from "./Button.tsx";
import styles from "./RatedNote.module.css";

type RatedNoteProps = { rating: string; onNext?: () => void; hidden?: boolean };

/** In the place of the four ratings on a card gone back to: it was rated in this session and is
 *  not rated twice. hidden: its room is kept until the answer shows. */
export default function RatedNote({ rating, onNext, hidden }: RatedNoteProps) {
  const label = RATINGS.find((r) => r.id === rating)?.label ?? rating;
  return (
    <div className={styles.note} data-hidden={hidden || undefined}>
      <span>You rated it {label}</span>
      <Button variant="strong" size="lg" onClick={onNext}>
        Next card
      </Button>
    </div>
  );
}
