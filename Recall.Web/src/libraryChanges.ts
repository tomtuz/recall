// The server's answer to an edit, put into the library without reading all of it again. Null: the
// answer does not say enough, so the library is read. That is so for a course of somebody else (an
// administrator's change is dated), and for a card that another device has rated meanwhile.
import type { CardDto, CourseDto, LibraryCard, LibraryDto, TopicDto } from "./apiTypes.ts";

export type Change = (library: LibraryDto) => LibraryDto | null;

/** The list with this one in it, in the server's order: by number. */
const withOne = <Item extends { id: number }>(list: Item[], one: Item) =>
  [...list.filter((other) => other.id !== one.id), one].sort((a, b) => a.id - b.id);

const ownsCourse = ({ me, courses }: LibraryDto, id: number | undefined) =>
  me !== null && courses.some((course) => course.id === id && course.ownerId === me.id);
const ownsTopic = (library: LibraryDto, id: number | undefined) =>
  ownsCourse(library, library.topics.find((topic) => topic.id === id)?.courseId);
const ownsCard = (library: LibraryDto, id: number) =>
  ownsTopic(library, library.cards.find((card) => card.id === id)?.topicId);

const textOf = ({ topicId, question, answer, hint, difficulty, tags }: CardDto) => ({
  ...{ topicId, question, answer, hint: hint ?? "", difficulty, tags },
});

export const courseSaved =
  ({ id, code, title, description, visibility, ownerId, ...rest }: CourseDto): Change =>
  (library) => {
    if (ownerId !== library.me?.id) return null;
    const course = {
      ...{ id, code, title, description, visibility, ownerId },
      copiedFromId: rest.copiedFromId,
      icon: rest.icon,
      promoted: rest.promoted,
      updatedAt: Date.parse(rest.updatedAt),
      adminChangedAt: library.courses.find((old) => old.id === id)?.adminChangedAt ?? null,
    };
    return { ...library, courses: withOne(library.courses, course) };
  };

/** The server deletes only a course without topics; a copy of it stays and has no source any more. */
export const courseDeleted =
  (id: number): Change =>
  (library) =>
    ownsCourse(library, id)
      ? {
          ...library,
          courses: library.courses
            .filter((course) => course.id !== id)
            .map((course) =>
              course.copiedFromId === id ? { ...course, copiedFromId: null } : course,
            ),
        }
      : null;

export const topicSaved =
  ({ id, courseId, title, summary, position }: TopicDto): Change =>
  (library) =>
    ownsCourse(library, courseId)
      ? {
          ...library,
          topics: withOne(library.topics, { id, courseId, title, summary, position }),
        }
      : null;

export const topicDeleted =
  (id: number): Change =>
  (library) =>
    ownsTopic(library, id)
      ? { ...library, topics: library.topics.filter((topic) => topic.id !== id) }
      : null;

/** New cards, newest first. What each answer would give them is known from another unstudied card. */
export const cardsAdded =
  (answers: CardDto[]): Change =>
  (library) => {
    const own = answers.every((card) => card.reps === 0 && ownsTopic(library, card.topicId));
    const like = library.cards.find(
      (card) => card.state === "New" && !card.reps && card.nextIntervals,
    );
    if (!own || !like) return null;
    const added = answers.map(
      (card): LibraryCard => ({
        ...{ id: card.id, ...textOf(card), state: card.state, reps: card.reps },
        ...{ dueInDays: null, intervalDays: card.intervalDays, nextIntervals: like.nextIntervals },
      }),
    );
    const ids = new Set(added.map((card) => card.id));
    const others = library.cards.filter((card) => !ids.has(card.id));
    return { ...library, cards: [...added.sort((a, b) => b.id - a.id), ...others] };
  };

export const cardSaved =
  (answer: CardDto): Change =>
  (library) => {
    const old = library.cards.find((card) => card.id === answer.id);
    const rated = (answer.reps ?? 0) > (old?.reps ?? 0);
    if (!old || rated || !ownsTopic(library, old.topicId) || !ownsTopic(library, answer.topicId))
      return null;
    const saved = { ...old, ...textOf(answer) };
    return { ...library, cards: library.cards.map((card) => (card === old ? saved : card)) };
  };

export const cardDeleted =
  (id: number): Change =>
  (library) =>
    ownsCard(library, id)
      ? { ...library, cards: library.cards.filter((card) => card.id !== id) }
      : null;

/** The courses, topics and texts of two libraries are the same; progress is not compared. */
export function sameTexts(a: LibraryDto, b: LibraryDto) {
  const texts = ({ courses, topics, cards }: LibraryDto) =>
    JSON.stringify([
      courses,
      topics,
      cards.map((c) => [c.id, c.topicId, c.question, c.answer, c.hint, c.difficulty, c.tags]),
    ]);
  return a === b || texts(a) === texts(b);
}
