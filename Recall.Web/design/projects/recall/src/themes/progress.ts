// What the stats page says, nothing of it guessed: the days to come are read from the learner's
// own cards, the days behind from the count kept of each day (studyDays.ts).
import type { State, Viewer } from "../cardProtocol.ts";
import { dayKey, type StudyDays } from "../studyDays.ts";
import { courseCards, ownDecks, totals } from "./decks.ts";

export type DayCount = { date: Date; cards: number };

const DAY = 864e5;

/** In how many days a card comes back; today when it is new or late. */
export const dueDay = ({ state, dueInDays }: { state?: string; dueInDays?: number | null }) =>
  state === "New" ? 0 : Math.max(0, dueInDays ?? 0);

/** `days`: how many cards come back on each day from today on, today with what is new or late. */
export function comingDays(
  cards: { state?: string; dueInDays?: number | null }[],
  days: number,
  now = new Date(),
): DayCount[] {
  const noon = new Date(now).setHours(12, 0, 0, 0); // a day longer or shorter by an hour stays one
  const counts = Array.from({ length: days }, (_, i) => ({
    date: new Date(noon + i * DAY),
    cards: 0,
  }));
  for (const card of cards) {
    const day = counts[dueDay(card)];
    if (day) day.cards++;
  }
  return counts;
}

/** The last `weeks` weeks up to today, whole ones: how many cards were answered on each day, how
 *  many of them were remembered (percent), and for how many days in a row something was. Today
 *  counts once a card is answered; until then the row still stands. */
export function pastDays(kept: StudyDays, weeks: number, now = new Date()) {
  const noon = new Date(now).setHours(12, 0, 0, 0);
  const at = (back: number) => new Date(noon - back * DAY);
  const answers = (back: number) => kept[dayKey(at(back))] ?? [0, 0];
  const length = (weeks - 1) * 7 + ((at(0).getDay() + 6) % 7) + 1; // from a Monday
  const days = Array.from({ length }, (_, i): DayCount => {
    const back = length - 1 - i;
    return { date: at(back), cards: answers(back)[0] };
  });
  let answered = 0;
  let remembered = 0;
  for (let back = 0; back < length; back++) {
    answered += answers(back)[0];
    remembered += answers(back)[1];
  }
  const today = answers(0)[0] ? 0 : 1;
  let row = 0;
  while (answers(today + row)[0]) row++;
  return { days, answered, row, remembered: percent(remembered, answered) };
}

const percent = (part: number, whole: number) => (whole ? Math.round((100 * part) / whole) : 0);

/** Of these cards, the share that has moved on to the long gaps between reviews. */
export const learnedShare = (stats: { review?: number | null; cardCount: number }): number =>
  percent(stats.review ?? 0, stats.cardCount);

export function progressOf(state: State, viewer: Viewer | null) {
  const decks = ownDecks(state, viewer);
  const { due, fresh, cards } = totals(decks);
  const review = decks.reduce((sum, { stats }) => sum + (stats.review ?? 0), 0);
  const all = decks.flatMap(({ course }) => courseCards(state, course.id).map(({ card }) => card));
  return {
    decks,
    cards,
    today: due + fresh,
    learned: learnedShare({ review, cardCount: cards }),
    coming: comingDays(all, 7 * 12),
  };
}
