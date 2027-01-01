// What the mentor says on a page: first what is true of this learner's cards now, then how to use
// that page, and clues for the card being studied. Lines of ours, never a quote of the person
// painted. A tip: { text, href | onSelect, action, next: the words that ask for the next one }.

import type { Card, Course, State, Topic, Viewer } from "./cardProtocol.ts";
import { shortText } from "./cardText.ts";
import { cluesFor } from "./clues.ts";
import { howMany } from "./howMany.ts";
import { href } from "./route.ts";
import { cardsOf, courseById, courseStats, isOwner, studyQueue, topicsOf } from "./store.ts";

interface Tip {
  text: string;
  href?: string;
  onSelect?: () => void;
  action?: string;
  next?: string;
}
/** What the tips read of the app (useRecallApp.js). */
interface App {
  state: State;
  viewer: Viewer | null;
  openAi: (course: Course) => void;
}
/** The card being studied (onStage.js), or null between sessions. */
type Stage = { id: number; revealed: boolean } | null;

const SHORT = 64;
const short = (card: Card) => shortText(card.question);

const GUEST: (Omit<Tip, "href"> & { href?: () => string })[] = [
  { text: "Will I still know this in a month? That is the only question Recall asks." },
  { text: "Try the card on this page: say your answer aloud before you look." },
  {
    text: "You can look through every public course without an account.",
    href: () => href("library"),
    action: "Browse courses",
  },
];
const STUDY: Tip[] = [
  { text: "Say the answer before you look. The effort is what makes it stay." },
  { text: "Space shows the answer. The keys 1 to 4 rate it, so the mouse can rest." },
  { text: "Unsure between two ratings? Take the lower one. The card just comes back sooner." },
  { text: "Again is no failure. It is how a card asks for one more look." },
];
const WRITE: Tip[] = [
  { text: "One question, one answer. If the answer needs an “and”, it may be two cards." },
  { text: "Drop or paste a picture into the card: a diagram is often the shortest answer." },
  { text: "Ctrl+Enter saves the card, so you can go straight on to the next one." },
  { text: "Ask it as you would be asked: “Why does…?” stays longer than “What is…?”" },
];
const LIBRARY: Tip[] = [
  { text: "The search finds a course by its title, its code or a topic inside it." },
  { text: "A public course can be copied: then its cards follow your own progress." },
];
const ACCOUNT: Tip[] = [{ text: "Two-factor login takes a minute, and it guards all your cards." }];

/** The learner's own cards: what waits, what keeps slipping, what comes tomorrow. */
function insights({ state, viewer }: App): Tip[] {
  const own = state.courses
    .filter((course) => isOwner(viewer, course))
    .map((course) => ({ course, ...courseStats(state, course.id, viewer) }));
  if (!own.length)
    return [
      {
        text: "Begin small: one course, three cards. Tomorrow you will see what stayed.",
        href: href("library"),
        action: "Open your courses",
      },
    ];
  const cards: { card: Card; course: Course; topic: Topic }[] = own.flatMap(({ course }) =>
    topicsOf(state, course.id).flatMap((topic: Topic) =>
      cardsOf(state, topic.id).map((card: Card) => ({ card, course, topic })),
    ),
  );
  const tips: Tip[] = [];
  const queue: number[] = studyQueue(state, viewer);
  // only the card that Study opens with: a later one would not be the one that is asked
  const first = cards.find(({ card }) => card.id === queue[0]);
  const next = first ? short(first.card) : "";
  if (next && next.length <= SHORT)
    tips.push({ text: next, href: href("study"), action: "Answer it" });
  else if (queue.length)
    tips.push({
      text: `${howMany(queue.length, "card")} to answer now.`,
      href: href("study"),
      action: "Study",
    });
  else tips.push({ text: "Nothing is due. A good day to write a card." });
  const [most] = own.toSorted((a, b) => (b.due ?? 0) - (a.due ?? 0));
  if (most.due && most.due > 1)
    tips.push({
      text: `${most.course.title} waits the most: ${howMany(most.due, "card")} to review.`,
      href: href("study", { course: most.course.id }),
      action: "Study it",
    });
  const slipping = cards.find(({ card }) => card.state === "Relearning" && card.reps > 1);
  if (slipping && short(slipping.card).length <= SHORT * 1.4)
    tips.push({
      text: `“${short(slipping.card)}” keeps slipping. Splitting it in two often helps.`,
      href: href("topic", { course: slipping.course.id, topic: slipping.topic.id }),
      action: "Open its deck",
    });
  const soon = cards.filter(
    ({ card }) => card.dueInDays !== null && card.dueInDays > 0 && card.dueInDays <= 3,
  ).length;
  if (soon) tips.push({ text: `${howMany(soon, "card")} will come back within three days.` });
  return tips;
}

/** The way to a model: the Ask AI window of a course of one's own. */
const askAi = (app: App, course: Course, text: string): Tip => ({
  text,
  onSelect: () => app.openAi(course),
  action: "Ask AI",
});

/** A course that is open: its own cards, and the Ask AI window for whoever owns it. */
function aboutCourse(app: App, id: number): Tip[] {
  const course: Course | null = courseById(app.state, id);
  if (!course) return LIBRARY;
  if (!isOwner(app.viewer, course)) return [LIBRARY[1], LIBRARY[0]];
  const { due, cardCount } = courseStats(app.state, id, app.viewer);
  return [
    askAi(
      app,
      course,
      "Shall we write some cards together? Tell me the topic, and you choose which to keep.",
    ),
    due
      ? {
          text: `${howMany(due, "card")} of ${cardCount} here ${due === 1 ? "is" : "are"} due.`,
          href: href("study", { course: id }),
          action: "Study them",
        }
      : { text: "Nothing is due in this course today." },
    ...WRITE.slice(0, 1),
  ];
}

/** While a card is asked: clues, one press at a time. Once it is turned: how to rate it. */
function studying(app: App, stage: Stage): Tip[] {
  if (!stage) return STUDY.slice(0, 2);
  if (stage.revealed) return STUDY.slice(1);
  const clues = cluesFor(app.state, stage.id);
  if (!clues.length) return STUDY.slice(0, 2);
  return [
    { text: "Try it aloud first. If you are stuck, I have a clue, never the answer." },
    ...clues.map((text) => ({ text })),
  ].map((tip, i) => ({
    ...tip,
    next: i === 0 ? "Give me a clue" : i < clues.length ? "Another clue" : "From the start",
  }));
}

/** stage: the card being studied (onStage.js). */
export function tipsFor(
  app: App,
  { view, course }: { view: string; course?: number | null },
  stage: Stage,
): Tip[] {
  if (view === "study" && app.viewer) return studying(app, stage);
  const own = (id?: number | null) =>
    app.state.courses.find((c) => (!id || c.id === id) && isOwner(app.viewer, c));
  if (view === "add") {
    const deck = own(course);
    return deck
      ? [
          WRITE[0],
          askAi(app, deck, "Stuck? Name the topic and I draft cards for you."),
          ...WRITE.slice(1),
        ]
      : WRITE;
  }
  if (course) return aboutCourse(app, course);
  if (view === "profile" || view === "security") return ACCOUNT;
  if (view === "library") {
    const deck = own();
    return deck
      ? [LIBRARY[0], askAi(app, deck, `Shall I draft new cards for ${deck.title}?`), LIBRARY[1]]
      : LIBRARY;
  }
  if (!app.viewer) return GUEST.map(({ href: to, ...tip }) => (to ? { ...tip, href: to() } : tip));
  return insights(app);
}
