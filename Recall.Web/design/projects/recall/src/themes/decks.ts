// What the theme pages count and list for the signed-in learner.
import type { Card, Course, State, Topic, Viewer } from "../cardProtocol.ts";
import { sceneFor } from "../covers.ts";
import {
  cardsOf,
  courseSearch,
  courseStats,
  isAdmin,
  isOwner,
  topicsOf,
  visibleCourses,
} from "../store.ts";

export type DeckStats = ReturnType<typeof courseStats>;
export type DeckEntry = { course: Course; stats: DeckStats };

export const toStudy = (stats: { due?: number | null; newCount?: number | null }): number =>
  (stats.due ?? 0) + (stats.newCount ?? 0);

export function matching(state: State, decks: DeckEntry[], search: string): DeckEntry[] {
  const matches = courseSearch(state, search);
  return decks.filter(({ course }) => matches(course));
}

/** The learner's own courses with their counts, the ones with the most to study first. */
export function ownDecks(state: State, viewer: Viewer | null): DeckEntry[] {
  return state.courses
    .filter((course) => isOwner(viewer, course))
    .map((course) => ({ course, stats: courseStats(state, course.id, viewer) }))
    .sort((a, b) => toStudy(b.stats) - toStudy(a.stats));
}

/** Public courses of other people, to copy; one without cards is not shared yet. An administrator
 *  looks after all of them: private and empty ones too. */
export const otherDecks = (state: State, viewer: Viewer | null): DeckEntry[] =>
  visibleCourses(state, viewer, "others", "")
    .map((course) => ({ course, stats: courseStats(state, course.id, viewer) }))
    .filter(({ stats }) => stats.cardCount > 0 || isAdmin(viewer));

/** The ones a front page shows: at most five, each with a painting of its own. */
export function shown(decks: DeckEntry[]): DeckEntry[] {
  const byScene = new Map<string, DeckEntry>();
  for (const deck of decks) {
    const scene = sceneFor(deck.course);
    if (!byScene.has(scene)) byScene.set(scene, deck);
  }
  return [...byScene.values()].slice(0, 5);
}

export const totals = (decks: DeckEntry[]): { due: number; fresh: number; cards: number } =>
  decks.reduce(
    (sum, { stats }) => ({
      due: sum.due + (stats.due ?? 0),
      fresh: sum.fresh + (stats.newCount ?? 0),
      cards: sum.cards + stats.cardCount,
    }),
    { due: 0, fresh: 0, cards: 0 },
  );

/** Every card of a course in its topics' order, each with its topic. */
export const courseCards = (state: State, courseId: number): { card: Card; topic: Topic }[] =>
  topicsOf(state, courseId).flatMap((topic) =>
    cardsOf(state, topic.id).map((card) => ({ card, topic })),
  );

/** How many cards of a course have been answered at least once. */
export const answeredCards = (state: State, courseId: number): number =>
  courseCards(state, courseId).filter(({ card }) => card.state !== "New").length;

export type DueCard = { state?: string; dueInDays?: number | null };

export function whenDue(card: DueCard): string {
  if (card.state === "New" || card.dueInDays == null) return "New";
  if (card.dueInDays <= 0) return "Today";
  return card.dueInDays === 1 ? "Tomorrow" : `In ${card.dueInDays} days`;
}

/** The ways to order an opened deck's cards; `owned`: only with progress of one's own. */
export const DECK_ORDERS = [
  { id: "due", label: "Next due", owned: true },
  { id: "deck", label: "Deck order" },
  { id: "name", label: "A to Z" },
];

// due now, then the new ones, then by the day they come back
const turn = ({ card }: { card: DueCard }) => {
  const when = whenDue(card);
  return when === "Today" ? 0 : when === "New" ? 0.5 : (card.dueInDays ?? 0);
};

/** `rows`: { card, topic, text } in the deck's own order. */
export function inOrder<T extends { card: DueCard; text: string }>(rows: T[], order: string): T[] {
  if (order === "due") return rows.toSorted((a, b) => turn(a) - turn(b));
  if (order === "name") return rows.toSorted((a, b) => a.text.localeCompare(b.text));
  return rows;
}
