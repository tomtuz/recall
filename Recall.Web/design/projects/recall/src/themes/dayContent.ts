// What one day of the stats page is made of: the cards that come back on it, or the ones answered.
import type { Card, State, Viewer } from "../cardProtocol.ts";
import { shortText } from "../cardText.ts";
import { RATINGS } from "../ratings.ts";
import type { StudyAnswer } from "../studyAnswers.ts";
import { dayKey } from "../studyDays.ts";
import { courseCards, ownDecks } from "./decks.ts";
import { dueDay } from "./progress.ts";

export type DayMark = { tone: string; label: string };
export type DayRow = { id: number; text: string; marks: DayMark[]; time?: string };
export type DayDeck = { id: number; title: string; rows: DayRow[] };
export type DayContent = {
  decks: DayDeck[];
  /** the same cards or answers by kind, largest group last to first as RATINGS */
  parts: (DayMark & { count: number })[];
  /** answers counted that day before the app kept which cards they were */
  unnamed: number;
};

const NEW = { tone: "new", label: "New" };
const REVIEW = { tone: "review", label: "Review" };
const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const words = (card: Card) => shortText(card.question).trim() || "A picture";

/** The cards that come back `day` days from today; today with what is new or late. */
export function comingDay(state: State, viewer: Viewer | null, day: number): DayContent {
  const decks = ownDecks(state, viewer)
    .map(({ course }) => ({
      id: course.id,
      title: course.title,
      rows: courseCards(state, course.id)
        .filter(({ card }) => dueDay(card) === day)
        .map(({ card }) => ({
          id: card.id,
          text: words(card),
          marks: [card.state === "New" ? NEW : REVIEW],
        })),
    }))
    .filter(({ rows }) => rows.length > 0);
  const marks = decks.flatMap(({ rows }) => rows.flatMap((row) => row.marks));
  return { decks, parts: partsOf([REVIEW, NEW], marks), unnamed: 0 };
}

/** The cards answered on `date`, each with every answer it got; `answered`: how many the day counted. */
export function pastDay(
  state: State,
  answers: StudyAnswer[],
  date: Date,
  answered: number,
): DayContent {
  const day = dayKey(date);
  const mine = answers.filter(([, , at]) => dayKey(new Date(at)) === day);
  const cards = new Map(state.cards.map((card) => [card.id, card]));
  const topics = new Map(state.topics.map((topic) => [topic.id, topic.courseId]));
  const courses = new Map(state.courses.map((course) => [course.id, course.title]));
  const decks = new Map<number, DayDeck>();
  const rows = new Map<number, DayRow>();
  for (const [id, rating, at] of mine) {
    const { id: tone, label } = RATINGS[rating];
    let row = rows.get(id);
    if (!row) {
      const card = cards.get(id);
      const course = (card && topics.get(card.topicId)) ?? 0;
      row = { id, text: card ? words(card) : "A card deleted since", marks: [] };
      rows.set(id, row);
      const deck = decks.get(course) ?? {
        id: course,
        title: courses.get(course) ?? "Deleted cards",
        rows: [],
      };
      decks.set(course, deck);
      deck.rows.push(row);
    }
    row.marks.push({ tone, label });
    row.time = clock.format(at);
  }
  const kinds = RATINGS.map(({ id, label }) => ({ tone: id, label }));
  const marks = [...rows.values()].flatMap((row) => row.marks);
  return {
    decks: [...decks.values()],
    parts: partsOf(kinds, marks),
    unnamed: Math.max(0, answered - mine.length),
  };
}

const partsOf = (kinds: DayMark[], marks: DayMark[]) =>
  kinds
    .map((kind) => ({ ...kind, count: marks.filter(({ tone }) => tone === kind.tone).length }))
    .filter(({ count }) => count > 0);
