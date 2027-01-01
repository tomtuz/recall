import Button from "./Button.tsx";
import IconButton from "./IconButton.tsx";
import { IconArrowRight, IconChevronLeft } from "./Icons.tsx";
import styles from "./LookNote.module.css";

type LookNoteProps = {
  position: number;
  total: number;
  onNext?: () => void;
  onBack?: (() => void) | null;
  hidden?: boolean;
};

/** In the place of the four ratings while a deck is only looked through: nothing is rated and
 *  nothing is kept, so there is only the way on and the way back. hidden: a phone has "Show answer"
 *  in this place until the answer shows. */
export default function LookNote({ position, total, onNext, onBack, hidden }: LookNoteProps) {
  return (
    <div className={styles.note} data-hidden={hidden || undefined}>
      <IconButton
        label="The card before"
        variant="quiet"
        icon={<IconChevronLeft />}
        disabled={!onBack}
        onClick={onBack ?? undefined}
      />
      <span className={styles.place}>
        {position} of {total}
        <span className={styles.what}>Nothing is rated</span>
      </span>
      <Button variant="strong" size="lg" iconEnd={<IconArrowRight />} onClick={onNext}>
        {position === total ? "Finish" : "Next"}
      </Button>
    </div>
  );
}
