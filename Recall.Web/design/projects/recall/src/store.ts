// In-memory stand-in for the Recall API: same entities and rules (ownership, 409 on
// non-empty parents, owner-only progress), no network. Pure functions over plain state;
// what changes it is in storeActions.ts.
import type { Card, Course, State, Topic, Viewer } from "./cardProtocol.ts";
import { withCovers } from "./covers.ts";
import fixture from "./fixture.json" with { type: "json" };
import { nextIds } from "./nextIds.ts";
import { RICH_SAMPLE_CARDS } from "./richSamples.ts";
import { cardsByTopic, topicsByCourse } from "./storeIndex.ts";
import { studyDecks } from "./studyDecks.ts";

export { nextIds };

export type StoreCourse = Course & { cardStyle?: string };
export type StoreState = Omit<State, "courses"> & { courses: StoreCourse[] };

export type DocTopic = {
  title: string;
  summary?: string;
  cards: (Partial<Card> & { question: string; answer: string })[];
};

export const VIEWERS = [
  { key: "guest", label: "Guest" },
  { key: "author", label: "User" },
  { key: "learner", label: "User, new" },
  { key: "moderator", label: "Moderator" },
  { key: "admin", label: "Administrator" },
];

// looks after the public courses of others. Added to every state rather than to the samples: a
// change of those drops what somebody has kept in this browser.
const MODERATOR: Viewer = {
  id: 7,
  key: "moderator",
  name: "Milda Moderator",
  email: "moderator@recall.local",
  role: "Moderator",
  icon: null,
};
const THEIR_COURSES = [11, 12];
const moderated = (state: StoreState): StoreState =>
  userByKey(state, MODERATOR.key)
    ? state
    : {
        ...state,
        users: [...state.users, MODERATOR],
        courses: state.courses.map((c) =>
          THEIR_COURSES.includes(c.id) ? { ...c, ownerId: MODERATOR.id } : c,
        ),
      };

export function samples(): StoreState {
  const admin = fixture.users.find((u) => u.role === "Administrator");
  const decks = studyDecks(admin?.id ?? 0);
  return {
    users: fixture.users,
    courses: [...decks.courses, ...fixture.courses.map((c) => ({ ...c }))],
    topics: [...fixture.topics.map((t) => ({ ...t })), ...decks.topics],
    cards: [...RICH_SAMPLE_CARDS, ...fixture.cards].map((c) => ({ ...c })).concat(decks.cards),
    nextId: { course: 1000, topic: 1000, card: 1000 },
  };
}

/** A state with the moderator, whose courses all have a painting (saved data can be older). */
export const painted = (from: StoreState): StoreState => {
  const state = moderated(from);
  return { ...state, courses: withCovers(state.courses) };
};
export const initialState = (): StoreState => painted(samples());

export const userByKey = (state: StoreState, key: string): Viewer | null =>
  state.users.find((u) => u.key === key) ?? null;
export const userById = (state: StoreState, id: number): Viewer | null =>
  state.users.find((u) => u.id === id) ?? null;
export const courseById = (
  state: StoreState,
  id: number | string | null | undefined,
): StoreCourse | null => state.courses.find((c) => c.id === id) ?? null;
export const topicById = (
  state: StoreState,
  id: number | string | null | undefined,
): Topic | null => state.topics.find((t) => t.id === id) ?? null;
/** Whether somebody is logged in; tells the type checker too. */
export const signedIn = <App extends { viewer: Viewer | null }>(
  app: App,
): app is App & { viewer: Viewer } => app.viewer != null;
export const isOwner = (
  viewer: Viewer | null | undefined,
  course: StoreCourse | null | undefined,
) => !!viewer && !!course && viewer.id === course.ownerId;
export const canManage = (
  viewer: Viewer | null | undefined,
  course: StoreCourse | null | undefined,
) =>
  !!viewer &&
  !!course &&
  (viewer.role === "Administrator" ||
    (viewer.role === "Moderator" && course.visibility === "Public") ||
    isOwner(viewer, course));
export const isAdmin = (viewer: Viewer | null | undefined) => viewer?.role === "Administrator";
export const isDue = (card: Card) =>
  card.state !== "New" && card.dueInDays !== null && card.dueInDays <= 0;

// latest change first: a course edited here (updatedAt, ms) before the samples, newest made first
const changedAt = (c: StoreCourse) => c.updatedAt ?? -c.createdDaysAgo;

/** Whether a card's tags (comma separated) hold one that starts so. */
export const hasTag = (tags: string | undefined, start: string): boolean =>
  (tags ?? "").split(",").some((tag) => tag.trim().toLocaleLowerCase().startsWith(start));

/** Which courses a search finds: by their words, topics and owner's name, or with "#tag" by their cards' tags. */
export function courseSearch(state: StoreState, search: string): (c: StoreCourse) => boolean {
  const q = search.trim().toLocaleLowerCase();
  if (!q) return () => true;
  if (q.startsWith("#")) {
    const tagged = new Set(
      state.cards.filter((card) => hasTag(card.tags, q.slice(1))).map((card) => card.topicId),
    );
    const courses = new Set(state.topics.filter((t) => tagged.has(t.id)).map((t) => t.courseId));
    return (c) => courses.has(c.id);
  }
  const byTopic = new Set(
    state.topics.filter((t) => t.title.toLocaleLowerCase().includes(q)).map((t) => t.courseId),
  );
  const byOwner = new Set(
    state.users.filter((u) => u.name.toLocaleLowerCase().includes(q)).map((u) => u.id),
  );
  return (c) =>
    byTopic.has(c.id) ||
    byOwner.has(c.ownerId) ||
    `${c.title} ${c.code} ${c.description}`.toLocaleLowerCase().includes(q);
}

export const promotedFirst = (a: Pick<Course, "promoted">, b: Pick<Course, "promoted">) =>
  Number(b.promoted ?? false) - Number(a.promoted ?? false);

export function visibleCourses(
  state: StoreState,
  viewer: Viewer | null,
  scope: string,
  search: string,
): StoreCourse[] {
  const matches = courseSearch(state, search);
  return state.courses
    .filter((c) => {
      const readable =
        c.visibility === "Public" || isOwner(viewer, c) || viewer?.role === "Administrator";
      if (!readable) return false;
      if (scope === "mine" && !isOwner(viewer, c)) return false;
      if (scope === "others" && isOwner(viewer, c)) return false;
      return matches(c);
    })
    .sort((a, b) => promotedFirst(a, b) || changedAt(b) - changedAt(a));
}

export const topicsOf = (
  state: StoreState,
  courseId: number | string | null | undefined,
): Topic[] => topicsByCourse(state.topics, courseId).toSorted((a, b) => a.position - b.position);
export const cardsOf = (state: StoreState, topicId: number | string | null | undefined): Card[] => [
  ...cardsByTopic(state.cards, topicId),
];

/** Counts for a course; progress fields are null unless the viewer owns it (like the API). */
export function courseStats(
  state: StoreState,
  courseId: number | string | null | undefined,
  viewer: Viewer | null,
): {
  topicCount: number;
  cardCount: number;
  due: number | null;
  newCount: number | null;
  learning: number | null;
  review: number | null;
} {
  const topicIds = new Set(topicsByCourse(state.topics, courseId).map((t) => t.id));
  const cards = [...topicIds].flatMap((id) => cardsByTopic(state.cards, id));
  const owner = isOwner(viewer, courseById(state, courseId));
  const count = (pred: (c: Card) => boolean) => (owner ? cards.filter(pred).length : null);
  return {
    topicCount: topicIds.size,
    cardCount: cards.length,
    due: count(isDue),
    newCount: count((c) => c.state === "New"),
    learning: count((c) => c.state === "Learning" || c.state === "Relearning"),
    review: count((c) => c.state === "Review"),
  };
}

/** Whose progress a course shows: a learner studies their own, a guest any public one. */
export const mayStudy = (viewer: Viewer | null, course: StoreCourse | null | undefined) =>
  viewer ? isOwner(viewer, course) : course?.visibility === "Public";

/** Anybody may look through a deck they may read. */
export const mayLook = (viewer: Viewer | null, course: StoreCourse | null | undefined) =>
  course?.visibility === "Public" || canManage(viewer, course);

/** An address names a course that is deleted, or private to somebody else. */
export const isLost = (
  state: StoreState,
  viewer: Viewer | null,
  courseId: number | null | undefined,
) => courseId != null && !mayLook(viewer, courseById(state, courseId));

/** An administrator reads every private course, but copies only public ones. */
export const mayCopy = (viewer: Viewer | null, course: StoreCourse) =>
  !!viewer && !isOwner(viewer, course) && course.visibility === "Public";

/** Study queue: due cards first, then new ones, capped like the API (20). A guest has one for
 *  each public course, never one for all of them. */
export function studyQueue(
  state: StoreState,
  viewer: Viewer | null,
  courseId?: number | null,
): number[] {
  if (!viewer && !courseId) return [];
  const owned = new Set(
    state.courses
      .filter((c) => mayStudy(viewer, c) && (!courseId || c.id === courseId))
      .map((c) => c.id),
  );
  const topicIds = new Set(state.topics.filter((t) => owned.has(t.courseId)).map((t) => t.id));
  const mine = state.cards.filter((c) => topicIds.has(c.topicId));
  return [...mine.filter(isDue), ...mine.filter((c) => c.state === "New")]
    .slice(0, 20)
    .map((c) => c.id);
}

// SM-2-lite stand-in, only to give the recreation believable next intervals.
export function schedule(card: Card, rating: string): Card {
  const i = Math.max(card.intervalDays, 0);
  const days =
    {
      again: 0,
      hard: Math.max(1, Math.round(i * 1.2)),
      good: i === 0 ? 1 : Math.round(i * 2.5),
      easy: Math.max(4, Math.round(i * 3.25)),
    }[rating] ?? 1;
  const state = rating === "again" ? (card.state === "New" ? "Learning" : "Relearning") : "Review";
  return { ...card, state, intervalDays: days, dueInDays: days, reps: card.reps + 1 };
}

export const intervalLabel = (days: number): string =>
  days <= 0
    ? "<10 min"
    : days === 1
      ? "1 day"
      : days < 31
        ? `${days} days`
        : `${Math.round(days / 30)} mo`;

export const codeFromTitle = (title: string): string =>
  title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30)
    .replace(/-+$/, "");
