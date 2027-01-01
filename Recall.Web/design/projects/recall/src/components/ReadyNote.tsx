import { href } from "../route.ts";
import Button from "./Button.tsx";
import { IconArrowRight, IconCards } from "./Icons.tsx";
import styles from "./ReadyNote.module.css";

type ReadyNoteProps = {
  due: number;
  fresh: number;
  queue: number;
  look?: "hero" | "line" | "panel";
  hello?: string;
  end?: React.ReactNode;
  /** the button where nothing is ready */
  idle?: React.ReactNode;
  /** there are no courses yet, so nothing can be done or due */
  none?: boolean;
  as?: "h1" | "h2";
};

/** How much is ready today, with the button that starts it.
 *  look: hero (centred over a painting) · line (one row above the page's own content) ·
 *  panel (in a ReadyPanel). `hello` is said instead of the number's own line. */
export default function ReadyNote({
  due,
  fresh,
  queue,
  look = "hero",
  hello,
  end = null,
  idle,
  none = false,
  as: Heading = "h1",
}: ReadyNoteProps) {
  const ready = due + fresh;
  const title = none
    ? "Nothing to study yet"
    : ready
      ? `${ready} ${ready === 1 ? "card" : "cards"} ready`
      : "All done for today";
  return (
    <div className={styles.note} data-look={look}>
      <Heading className={styles.title}>{hello ?? title}</Heading>
      <div className={styles.counts}>
        {hello && <p className={styles.ready}>{title}</p>}
        <p className={styles.split}>
          {none
            ? "Your cards show up here."
            : ready
              ? `${due} to review · ${fresh} new`
              : "Nothing is due until tomorrow."}
        </p>
      </div>
      <div className={styles.go}>
        {queue > 0 ? (
          <Button
            variant="strong"
            href={href("study")}
            icon={look === "panel" ? <IconCards /> : null}
            iconEnd={look === "panel" ? null : <IconArrowRight />}
          >
            Study {queue < ready ? "the next " : ""}
            {queue} {queue === 1 ? "card" : "cards"}
          </Button>
        ) : (
          (idle ?? (
            <Button variant="quiet" href={href("library")}>
              Open your courses
            </Button>
          ))
        )}
      </div>
      {end && <div className={styles.end}>{end}</div>}
    </div>
  );
}
