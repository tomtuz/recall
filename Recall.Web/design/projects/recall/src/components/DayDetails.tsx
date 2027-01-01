import { useEffect, useRef, useState } from "react";
import type { TodayFacts } from "../liveFacts.ts";
import type { DayContent } from "../themes/dayContent.ts";
import Button from "./Button.tsx";
import styles from "./DayDetails.module.css";
import DevicesLine from "./DevicesLine.tsx";
import Dialog from "./Dialog.tsx";
import { IconChevronLeft, IconChevronRight } from "./Icons.tsx";
import Spoken from "./Spoken.tsx";
import useMore from "./useMore.ts";

const ROW_REM = 2.6; // rem, the height of a DayDetails row

const whole = new Intl.DateTimeFormat("en", { weekday: "long", day: "numeric", month: "long" });
const short = new Intl.DateTimeFormat("en", { weekday: "short", day: "numeric", month: "short" });

type DayDetailsProps = {
  date: Date;
  /** in place of the date: Today */
  name?: string;
  summary: string;
  content: DayContent;
  before?: Date;
  after?: Date;
  /** today only: what all of the learner's devices together leave to study */
  onAllDevices?: () => Promise<TodayFacts>;
  onStep: (by: 1 | -1) => void;
  onClose: () => void;
};

/** What one day on the stats page is made of: the day's cards deck by deck, each new, to review or
 *  with the ratings it got and when. Its foot (or the arrow keys) goes to the day before and after. */
export default function DayDetails({
  date,
  name = undefined,
  summary,
  content: { decks, parts, unnamed },
  before = undefined,
  after = undefined,
  onAllDevices = undefined,
  onStep,
  onClose,
}: DayDetailsProps) {
  const total = decks.reduce((sum, deck) => sum + deck.rows.length, 0);
  const [drawn, rest] = useMore(total);
  const inPart = (tone: string) => parts.find((part) => part.tone === tone)?.count ?? 0;
  let left = drawn;
  const shown = decks.flatMap((deck) => {
    if (left <= 0) return [];
    const rows = deck.rows.slice(0, left);
    left -= rows.length;
    return [{ ...deck, rows, allCount: deck.rows.length }];
  });
  const titleText = name ?? whole.format(date);
  const dateMs = date.getTime();
  const [dayNote, setDayNote] = useState("");
  const seenDay = useRef(dateMs);
  useEffect(() => {
    if (seenDay.current === dateMs) return;
    seenDay.current = dateMs;
    setDayNote(`${titleText}: ${summary}.`);
  }, [dateMs, titleText, summary]);
  return (
    <Dialog
      title={titleText}
      description={summary}
      fill="scroll"
      onRequestClose={onClose}
      onKeyDown={({ key, altKey, ctrlKey, metaKey }) => {
        if (altKey || ctrlKey || metaKey) return; // the browser's own Back and Forward
        if (key === "ArrowLeft" && before) onStep(-1);
        if (key === "ArrowRight" && after) onStep(1);
      }}
      footer={
        <div className={styles.steps}>
          <Button
            variant="quiet"
            icon={<IconChevronLeft />}
            disabled={!before}
            aria-label={before ? `Previous day: ${short.format(before)}` : "No earlier day"}
            onClick={() => onStep(-1)}
          >
            {before ? short.format(before) : "Earlier"}
          </Button>
          <Button
            variant="quiet"
            className={styles.after}
            icon={<IconChevronRight />}
            disabled={!after}
            aria-label={after ? `Next day: ${short.format(after)}` : "No later day"}
            onClick={() => onStep(1)}
          >
            {after ? short.format(after) : "Later"}
          </Button>
        </div>
      }
    >
      <div className={styles.day}>
        <Spoken words={dayNote} />
        {parts.length > 0 && (
          <div className={styles.parts}>
            <span className={styles.bar} aria-hidden="true">
              {parts.map(({ tone, count }) => (
                <span key={tone} data-tone={tone} style={{ flexGrow: count }} />
              ))}
            </span>
            <ul className={styles.legend}>
              {parts.map(({ tone, label, count }) => (
                <li key={tone} data-tone={tone}>
                  {label} <b>{count}</b>
                </li>
              ))}
            </ul>
            {onAllDevices && (
              <DevicesLine
                here={{ review: inPart("review"), fresh: inPart("new") }}
                onAsk={onAllDevices}
              />
            )}
          </div>
        )}
        {shown.map((deck) => (
          <section key={deck.id} className={styles.deck}>
            <h3 className={styles.name}>
              <span>{deck.title}</span>
              <span className={styles.count}>
                {deck.allCount} {deck.allCount === 1 ? "card" : "cards"}
              </span>
            </h3>
            <ul className={styles.rows}>
              {deck.rows.map(({ id, text, marks, time }) => (
                <li key={id} className={styles.row}>
                  <span className={styles.text}>{text}</span>
                  <span className={styles.marks}>
                    {marks.map(({ tone, label }, i) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: answers in the order they came
                      <span key={i} className={styles.mark} data-tone={tone}>
                        {label}
                      </span>
                    ))}
                    {time && <span className={styles.time}>{time}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {drawn < total && <div ref={rest} style={{ height: `${(total - drawn) * ROW_REM}rem` }} />}
        {unnamed > 0 && (
          <p className={styles.note}>
            {unnamed} {unnamed === 1 ? "answer is" : "answers are"} only counted: Recall did not
            keep which cards they were yet.
          </p>
        )}
        {decks.length === 0 && unnamed === 0 && (
          <p className={styles.note}>No cards on this day.</p>
        )}
      </div>
    </Dialog>
  );
}
