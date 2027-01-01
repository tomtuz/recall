import { useEffect, useId, useRef, useState } from "react";
import { type CardFacts, FACT_WORDS, useFact } from "../liveFacts.ts";
import { intervalLabel } from "../store.ts";
import { dueText } from "./CardRow.tsx";
import { IconChevronDown } from "./Icons.tsx";
import styles from "./ReviewFacts.module.css";

type ReviewFactsProps = {
  card: {
    id: number | string;
    state?: string;
    dueInDays?: number | null;
    intervalDays?: number;
    reps?: number;
  };
  /** asked when "Next review" is opened; without it the four facts are all there is */
  onDetails?: () => Promise<CardFacts>;
};

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

/** A date in the learner's own time; with the clock when it is today. */
function dateText(iso: string | null) {
  if (!iso) return "never";
  const date = new Date(iso);
  return date.toDateString() === new Date().toDateString()
    ? `today, ${clock.format(date)}`
    : day.format(date);
}
const timesText = (times: number) =>
  times === 0 ? "never" : times === 1 ? "once" : `${times} times`;

function Details({
  id,
  cardId,
  load,
}: {
  id: string;
  cardId: string;
  load: () => Promise<CardFacts>;
}) {
  const { state, value } = useFact(load, cardId);
  const list = useRef<HTMLDivElement | null>(null);
  // opened at the foot of a window that scrolls, it comes into view; in braces, as newer Chrome
  // answers with a promise, which React would call as the clean-up
  useEffect(() => {
    list.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const text = (write: (facts: CardFacts) => string) =>
    value ? write(value) : state === "loading" ? FACT_WORDS.loading : "—";
  return (
    <div ref={list} id={id} className={styles.facts} aria-busy={state === "loading"}>
      <dl className={styles.list}>
        <div>
          <dt>Exact date</dt>
          <dd>{text((facts) => dateText(facts.dueAt))}</dd>
        </div>
        <div>
          <dt>Last review</dt>
          <dd>{text((facts) => dateText(facts.lastReviewedAt))}</dd>
        </div>
        <div>
          <dt>Forgotten</dt>
          <dd>{text((facts) => timesText(facts.lapses))}</dd>
        </div>
      </dl>
      {(state === "offline" || state === "failed") && (
        <p className={styles.why} role="status">
          {FACT_WORDS[state]}
        </p>
      )}
    </div>
  );
}

/** How the learner stands with one card. "Next review" opens to the exact date, the last review
 *  and how often the card was forgotten; the places are there before the answer is. */
export default function ReviewFacts({ card, onDetails }: ReviewFactsProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const due = dueText(card);
  return (
    <div className={styles.progress}>
      <dl className={styles.facts}>
        <div>
          <dt>State</dt>
          <dd>{card.state}</dd>
        </div>
        <div>
          <dt>Next review</dt>
          <dd>
            {due && onDetails ? (
              <button
                type="button"
                className={styles.more}
                aria-expanded={open}
                aria-controls={open ? id : undefined}
                onClick={() => setOpen(!open)}
              >
                {due}
                <IconChevronDown size={14} />
              </button>
            ) : (
              (due ?? "not yet studied")
            )}
          </dd>
        </div>
        <div>
          <dt>Interval</dt>
          <dd>{card.state === "New" ? "—" : intervalLabel(card.intervalDays ?? 0)}</dd>
        </div>
        <div>
          <dt>Reviews</dt>
          <dd>{card.reps}</dd>
        </div>
      </dl>
      {open && onDetails && <Details id={id} cardId={String(card.id)} load={onDetails} />}
    </div>
  );
}
